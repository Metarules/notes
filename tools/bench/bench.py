#!/usr/bin/env python3
"""Корпус чеков: проверка, что правки распознавания (QR, текст фото, позиции) ничего не сломали.

Корпус лежит ВНЕ этого репозитория (он публичный, а на чеках адреса, карты, покупки): закрытый репозиторий
Metarules/receipts-bench рядом с notes (или папка BENCH_DIR),
в ней по папке на чек:
  image.png|jpg  — снимок или скриншот;
  expect.json    — как должно быть: {"kind": "ocr"|"qr", "now": "2026-12-27T15:30:00+01:00",
                   "amount": -4398, "currency": "RSD", "merchant": "…", "date": "2026-12-27 15:19",
                   "items": [[3, 1290, "Samyang Buldak"], …]}. Что не указано — не проверяется;
                   у позиции проверяются кол-во, сумма и начало названия (без учёта регистра).
  ocr.txt, sure.txt, last.json — пишет сам прогон (текст распознавания и результат).
baseline.json в BENCH_DIR — какие проверки проходили в принятом прогоне. Падение там, где раньше проходило, — регрессия.

  bench.py           — полный прогон: картинки через страницу в браузере (QR, Tesseract), ~10–40 с на чек
  bench.py --text    — быстрый: только разбор сохранённого текста (Node), доли секунды
  bench.py --accept  — после прогона принять результат как новый baseline
  bench.py CASE…     — только эти чеки
Выход: 0 — регрессий нет, 1 — есть.
"""
import json, os, subprocess, sys, time, base64, datetime, glob

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
# корпус — закрытый репозиторий Metarules/receipts-bench, склонированный рядом с notes (или BENCH_DIR)
BENCH = os.environ.get("BENCH_DIR") or os.path.join(os.path.dirname(ROOT), "receipts-bench")
TZ = "Europe/Belgrade"
CHROME = os.environ.get("CHROME", "/opt/pw-browsers/chromium-1243/chrome-linux64/chrome")
PORT = 8766

def cases(only):
    out = []
    for d in sorted(glob.glob(os.path.join(BENCH, "*", "expect.json"))):
        name = os.path.basename(os.path.dirname(d))
        if not only or name in only:
            out.append(name)
    return out

def load(name, f):
    p = os.path.join(BENCH, name, f)
    return json.load(open(p)) if os.path.exists(p) else None

# ---------- полный прогон: настоящий путь страницы (processImage → QR или ocrRead → разбор) ----------
PAGE_JS = """async function(a){
  var bin = atob(a.b64), u = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  state.merchants = a.merchants || {};
  return await new Promise(function (done) {
    var res = { kind: "", ocrText: "", sure: "" };
    var ocrReal = ocrRead;
    window.ocrRead = function (c, p) { return ocrReal(c, p).then(function (r) { res.ocrText = r.text; res.sure = r.sure; return r; }); };
    window.onQr = function (url) { res.kind = "qr"; res.url = url;
      var r = decodeSufUrl(url) || (isIpsQr(url) && decodeIpsQr(url)) || {};
      res.amount = r.amount; res.currency = r.currencyId; res.merchant = r.merchant || ""; res.at = r.at || ""; done(res); };
    window.photoScan = function (r) { res.kind = "ocr"; res.amount = r.amount; res.currency = r.currencyId; res.merchant = r.merchant;
      res.at = r.at; res.items = (r.items || []).map(function (x) { return [x.q, x.s, x.n]; }); done(res); };
    window.toast = function (msg) { res.toast = String(msg); };
    window.scanRetry = function () { res.kind = res.kind || "none"; done(res); };
    scanBlob(new Blob([u], { type: a.type }));
  });
}"""

def run_images(names):
    from playwright.sync_api import sync_playwright
    srv = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT), "-d", ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1)
    out = {}
    try:
        with sync_playwright() as p:
            b = p.chromium.launch(executable_path=CHROME if os.path.exists(CHROME) else None)
            for name in names:
                exp = load(name, "expect.json")
                imgs = glob.glob(os.path.join(BENCH, name, "image.*"))
                if not imgs:
                    print("  %s: нет image.*" % name); continue
                ctx = b.new_context(viewport={"width": 390, "height": 844}, locale="ru-RU", timezone_id=TZ)
                pg = ctx.new_page()
                if exp.get("now"):
                    pg.clock.set_fixed_time(exp["now"])
                # сервер не нужен: страница без ключа открывается, а функции разбора — свои
                pg.route("https://script.google.com/**", lambda r: r.fulfill(status=200, content_type="application/json", body='{"ok":true,"result":{}}'))
                pg.goto("http://localhost:%d/index.html" % PORT); pg.wait_for_timeout(800)
                t0 = time.time()
                data = open(imgs[0], "rb").read()
                typ = "image/png" if imgs[0].endswith(".png") else "image/jpeg"
                r = pg.evaluate(PAGE_JS, {"b64": base64.b64encode(data).decode(), "type": typ, "merchants": exp.get("merchants") or {}})
                r["sec"] = round(time.time() - t0, 1)
                d = os.path.join(BENCH, name)
                if r.get("ocrText"):
                    open(os.path.join(d, "ocr.txt"), "w").write(r["ocrText"])
                    open(os.path.join(d, "sure.txt"), "w").write(r.get("sure") or "")
                r.pop("ocrText", None); r.pop("sure", None)
                out[name] = r
                ctx.close()
            b.close()
    finally:
        srv.terminate()
    return out

def run_text(names):
    raw = subprocess.check_output(["node", os.path.join(ROOT, "tools/bench/text.js"), BENCH], env=dict(os.environ, TZ=TZ))
    res = json.loads(raw)
    return {k: v for k, v in res.items() if k in names}

# ---------- сравнение с ожидаемым ----------
def local(at):
    if not at:
        return ""
    t = datetime.datetime.fromisoformat(at.replace("Z", "+00:00"))
    # Белград: +1 зимой, +2 летом (последние воскресенья марта и октября) — хватает для дат чеков
    y = t.year
    start = max(datetime.datetime(y, 3, d, 1, tzinfo=datetime.timezone.utc) for d in range(25, 32) if datetime.date(y, 3, d).weekday() == 6)
    end = max(datetime.datetime(y, 10, d, 1, tzinfo=datetime.timezone.utc) for d in range(25, 32) if datetime.date(y, 10, d).weekday() == 6)
    off = 2 if start <= t < end else 1
    return (t + datetime.timedelta(hours=off)).strftime("%Y-%m-%d %H:%M")

def norm(s):
    return " ".join(str(s or "").lower().split())

def checks(exp, got):
    """[(проверка, ок, ожидали, получили)]"""
    out = []
    def add(k, ok, e, g): out.append((k, bool(ok), e, g))
    if "kind" in exp and exp["kind"] == "qr":
        add("kind", got.get("kind") == "qr", "qr", got.get("kind"))
    if "amount" in exp:
        add("amount", abs((got.get("amount") or 0) - exp["amount"]) < 0.005, exp["amount"], got.get("amount"))
    if "currency" in exp:
        add("currency", (got.get("currency") or "") == exp["currency"], exp["currency"], got.get("currency"))
    if "merchant" in exp:
        add("merchant", norm(got.get("merchant")) == norm(exp["merchant"]), exp["merchant"], got.get("merchant"))
    if "date" in exp:
        g = local(got.get("at"))
        add("date", g[:len(exp["date"])] == exp["date"], exp["date"], g)
    if "items" in exp:
        gi = got.get("items") or []
        add("items.count", len(gi) == len(exp["items"]), len(exp["items"]), len(gi))
        for i, e in enumerate(exp["items"]):
            g = gi[i] if i < len(gi) else [None, None, ""]
            add("item%d.sum" % (i + 1), g[1] is not None and abs(g[1] - e[1]) < 0.005, e[1], g[1])
            add("item%d.qty" % (i + 1), g[0] == e[0], e[0], g[0])
            if len(e) > 2:
                add("item%d.name" % (i + 1), norm(g[2]).startswith(norm(e[2])), e[2], g[2])
    return out

def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    text, accept = "--text" in sys.argv, "--accept" in sys.argv
    if not os.path.isdir(BENCH):
        print("Нет корпуса: %s (задайте BENCH_DIR)" % BENCH); return 2
    names = cases(args)
    print("Корпус %s, чеков: %d, режим: %s" % (BENCH, len(names), "текст" if text else "картинки"))
    got = run_text(names) if text else run_images(names)
    base = load("", "baseline.json") or {}
    total = passed = 0; regress, better, report = [], [], {}
    for name in names:
        exp = load(name, "expect.json")
        if text and exp.get("kind") == "qr":
            continue
        if name not in got:
            print("  %-14s нет результата (%s)" % (name, "нет ocr.txt — сначала полный прогон" if text else "ошибка"))
            continue
        res = checks(exp, got[name]); report[name] = {k: ok for k, ok, _, _ in res}
        if not text:
            json.dump(got[name], open(os.path.join(BENCH, name, "last.json"), "w"), ensure_ascii=False, indent=1)
        ok_n = sum(1 for r in res if r[1]); total += len(res); passed += ok_n
        was = base.get(name, {})
        bad = [r for r in res if not r[1]]
        print("  %-14s %2d/%-2d %s" % (name, ok_n, len(res), ("%.1fs" % got[name]["sec"]) if "sec" in got[name] else ""))
        for k, ok, e, g in res:
            if was.get(k) is True and not ok:
                regress.append((name, k, e, g))
            elif was.get(k) is False and ok:
                better.append((name, k))
        for k, ok, e, g in bad:
            print("      ✗ %-12s ожидали %r, получили %r%s" % (k, e, g, "   ← РЕГРЕССИЯ" if was.get(k) is True else ""))
    print("Итого: %d/%d проверок (%.0f%%)" % (passed, total, 100.0 * passed / max(total, 1)))
    if better:
        print("Стало лучше: " + ", ".join("%s.%s" % x for x in better))
    if regress:
        print("РЕГРЕССИИ: %d" % len(regress))
    if accept:
        base.update(report)
        json.dump(base, open(os.path.join(BENCH, "baseline.json"), "w"), ensure_ascii=False, indent=1, sort_keys=True)
        print("baseline обновлён")
    return 1 if regress and not accept else 0

if __name__ == "__main__":
    sys.exit(main())
