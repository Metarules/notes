// Выгрузка статистики за выбранный промежуток: значок «поделиться» справа в строке периода
// (в «Датах» — в конце строки полей). Шторка: промежуток и число операций, форматы PDF (отчёт) и CSV (операции).
// Операции промежутка сервер отдаёт одним запросом (periodOps); CSV и страницу отчёта (HTML на языке формы)
// собираем здесь, а в PDF страницу превращает сервер (pdf).
// Оба файла готовим сразу при открытии шторки: iOS разрешает системное «Поделиться» только прямо после касания,
// а не после ответа сервера, — поэтому строка формата нажимается, когда её файл уже готов.
// Готовый файл — в системное окно «Поделиться» (Сохранить в Файлы, почта, мессенджеры); на компьютере и там,
// где «Поделиться» с файлами нет, — скачиванием.
var EXP_PDF_OPS_MAX = 3000; // больше операций — в PDF только итоги, категории и метки; полный список — в CSV
// exp.st — состояние каждого формата: "loading", "ready", "net" (нет связи), "err" (ошибка сервера, exp.err), "empty"
var exp = { open: false, seq: 0, r: null, ops: null, files: {}, st: {}, err: "" };

function expRangeText(r) {
  return stats.kind === "c" ? fmtDayMonth(r.from, r.from.getFullYear() !== r.to.getFullYear()) + " – " + fmtDayMonth(r.to, true)
    : rangeLabel(stats.kind, r);
}
function expBaseName() { return "Budget " + exp.r.from + "_" + exp.r.to; }

function openExport() {
  var r = stats.range;
  if (!r) return;
  exp.open = true;
  exp.r = { from: dkey(r.from), to: dkey(r.to), text: expRangeText(r) };
  var p = el("expPanel");
  p.style.transform = "";
  el("expSheet").classList.remove("hidden");
  el("expSheet").setAttribute("aria-hidden", "false");
  expLoad();
}
function closeExport() {
  if (!exp.open) return;
  exp.open = false;
  exp.seq++; // ответы, которые ещё придут, уже никому не нужны
  el("expSheet").classList.add("hidden");
  el("expSheet").setAttribute("aria-hidden", "true");
}

// операции промежутка → CSV сразу, PDF — запросом к серверу
function expLoad() {
  var seq = ++exp.seq;
  exp.ops = null; exp.files = {}; exp.err = "";
  exp.st = { pdf: "loading", csv: "loading" };
  renderExport();
  function fail(msg, kind) {
    if (seq !== exp.seq) return;
    exp.st.pdf = exp.st.csv = kind === "network" ? "net" : "err";
    exp.err = msg || "";
    renderExport();
  }
  call("apiPeriodOps", [exp.r.from, exp.r.to], function (list) {
    if (seq !== exp.seq) return;
    exp.ops = Array.isArray(list) ? list : [];
    if (!exp.ops.length) { exp.st.pdf = exp.st.csv = "empty"; renderExport(); return; }
    exp.files.csv = { blob: new Blob([expCsv(exp.ops)], { type: "text/csv;charset=utf-8" }), name: expBaseName() + ".csv", type: "text/csv" };
    exp.st.csv = "ready";
    renderExport();
    call("apiPdf", [expReportHtml(exp.ops)], function (res) {
      if (seq !== exp.seq) return;
      if (!res || !res.data) { fail(t("err.bad_request")); return; }
      exp.files.pdf = { blob: b64Blob(res.data, "application/pdf"), name: expBaseName() + ".pdf", type: "application/pdf" };
      exp.st.pdf = "ready";
      renderExport();
    }, function (msg, kind) {
      if (seq !== exp.seq) return;
      exp.st.pdf = kind === "network" ? "net" : "err";
      exp.err = msg || "";
      renderExport();
    });
  }, fail);
}

function renderExport() {
  var n = exp.ops ? exp.ops.length : -1;
  el("expSub").textContent = exp.r.text + (n > 0 ? " · " + tn("exp.count", n) : "");
  function row(kind, ic, title, sub) {
    var st = exp.st[kind], ready = st === "ready", bad = st === "net" || st === "err";
    var s = st === "loading" ? t("exp.preparing") : st === "empty" ? t("exp.empty") : st === "net" ? t("exp.net")
      : st === "err" ? t("exp.failed", { msg: exp.err }) : sub;
    var end = st === "loading" ? '<span class="q-spin"></span>' : ready || bad ? (bad ? "↻" : "›") : "";
    return '<button class="exp-row' + (bad ? " err" : "") + '" data-act="expPick" data-arg="' + kind + '"' + (ready || bad ? "" : " disabled") + '>' +
      '<span class="exp-ic ' + kind + '">' + ic + '</span>' +
      '<span class="exp-txt"><span class="exp-t">' + esc(title) + '</span><span class="exp-s">' + esc(s) + '</span></span>' +
      '<span class="exp-end">' + end + '</span></button>';
  }
  el("expList").innerHTML = row("pdf", "PDF", t("exp.pdf"), t("exp.pdfSub")) + row("csv", "CSV", "CSV", t("exp.csvSub"));
}

// касание строки: файл готов — поделиться; не получилось — попробовать ещё раз
function expPick(kind) {
  var st = exp.st[kind];
  if (st === "net" || st === "err") { expLoad(); return; }
  var f = exp.files[kind];
  if (!f) return;
  var file = null;
  try { file = new File([f.blob], f.name, { type: f.type }); } catch (e) {}
  // на компьютере (html.desk) — просто скачать: окно «Поделиться» там непривычно; на телефоне и планшете — «Поделиться»
  if (!isDesk() && file && navigator.canShare && navigator.canShare({ files: [file] })) {
    navigator.share({ files: [file] }).catch(function () {}); // отмена в окне «Поделиться» — не ошибка
    return;
  }
  var a = document.createElement("a"), url = URL.createObjectURL(f.blob);
  a.href = url; a.download = f.name;
  document.body.appendChild(a);
  a.click();
  setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 30000);
}

function b64Blob(b64, type) {
  var bin = atob(b64), bytes = new Uint8Array(bin.length);
  for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: type });
}

// ---------- содержимое ----------
// название категории без значка-эмодзи: в таблицах и PDF значки только мешают
function expCatName(x) { return splitName(categoryName(x.categoryId) || x.categoryName || String(x.categoryId || "")).label; }
function expDate(key) { var d = fromKey(key); return d ? fmtParts(d, { day: "2-digit", month: "2-digit", year: "numeric" }) : ""; }
function expComma() { try { return (1.5).toLocaleString(locale()).indexOf(",") > -1; } catch (e) { return false; } }

// CSV: одна операция на строку. Разделитель — «;», если в языке формы дробная часть пишется через запятую
// (так Excel с этими настройками сам разбирает колонки), иначе «,». UTF-8 с BOM — чтобы Excel не ломал кириллицу.
// Текст, начинающийся с = + - @, таблица приняла бы за формулу — ставим перед ним апостроф.
function expCsv(ops) {
  var comma = expComma(), sep = comma ? ";" : ",";
  function num(v) { if (v === "" || v == null || !isFinite(v)) return ""; var s = String(Math.round(Number(v) * 100) / 100); return comma ? s.replace(".", ",") : s; }
  function txt(v) {
    var s = String(v == null ? "" : v);
    if (/^[=+\-@]/.test(s)) s = "'" + s;
    return /[";,\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  var head = ["exp.colDate", "exp.colTime", "exp.colCat", "exp.colAmount", "exp.colCur", "exp.colEur", "exp.colMerchant", "exp.colLabel"].map(function (k) { return txt(t(k)); });
  var lines = [head.join(sep)];
  ops.forEach(function (x) {
    lines.push([x.dayKey, x.time || "", txt(expCatName(x)), num(x.amount), txt(x.currencyId), num(x.amountEUR), txt(x.merchant), txt(x.label)].join(sep));
  });
  return "﻿" + lines.join("\r\n") + "\r\n";
}

// итоги как в «Статистике»: суммы в евро, траты — отрицательные, доходы — положительные
function expTotals(ops) {
  var tot = { spent: 0, income: 0, cats: {}, labels: {} };
  ops.forEach(function (x) {
    var e = Number(x.amountEUR);
    if (x.amountEUR === "" || !isFinite(e) || e === 0) return;
    var id = String(x.categoryId || x.categoryName || "");
    var c = tot.cats[id] || (tot.cats[id] = { name: expCatName(x), spent: 0, income: 0, ns: 0, ni: 0 });
    if (e < 0) { c.spent -= e; tot.spent -= e; c.ns++; } else { c.income += e; tot.income += e; c.ni++; }
    var l = cleanLabel(x.label || "");
    if (l) {
      var k = l.toLowerCase(), o = tot.labels[k] || (tot.labels[k] = { name: l, spent: 0, income: 0, n: 0 });
      if (e < 0) o.spent -= e; else o.income += e;
      o.n++;
    }
  });
  return tot;
}

// страница отчёта для PDF. Сервер превращает её в PDF средствами Google: простая вёрстка таблицами,
// стили — в <style>, без flex/grid (их конвертер не понимает)
function expReportHtml(ops) {
  var tot = expTotals(ops), bal = tot.income - tot.spent;
  function eur(x) { return (Math.round(x * 100) / 100).toLocaleString(locale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €"; }
  function signed(n) { return (n > 0 ? "+" : "") + fmtNum(n); }
  function catTable(key, nkey, title) {
    var list = Object.keys(tot.cats).map(function (k) { return tot.cats[k]; }).filter(function (c) { return c[key] > 0; })
      .sort(function (a, b) { return b[key] - a[key]; });
    if (!list.length) return "";
    var total = tot[key], max = list[0][key];
    return '<div class="sec"><h2>' + esc(title) + '</h2><table><thead><tr><th>' + esc(t("exp.colCat")) + '</th><th class="bar"></th><th class="n">' + esc(t("exp.colSum")) +
      '</th><th class="n">' + esc(t("exp.colShare")) + '</th><th class="n">' + esc(t("exp.colCount")) + '</th></tr></thead><tbody>' +
      list.map(function (c) {
        var pct = total > 0 ? c[key] / total * 100 : 0, w = Math.max(1, Math.round(c[key] / max * 100));
        return '<tr><td>' + esc(c.name) + '</td><td class="bar"><div class="track"><div class="fill' + (key === "income" ? " inc" : "") + '" style="width:' + w + '%"></div></div></td>' +
          '<td class="n">' + esc(eur(c[key])) + '</td><td class="n">' + (pct > 0 && pct < 1 ? "&lt;1" : Math.round(pct)) + '%</td><td class="n">' + c[nkey] + '</td></tr>';
      }).join("") + '</tbody></table></div>';
  }
  var labels = Object.keys(tot.labels).map(function (k) { return tot.labels[k]; }).sort(function (a, b) { return (b.spent + b.income) - (a.spent + a.income); });
  var lblTable = labels.length ? '<div class="sec"><h2>' + esc(t("stats.labels")) + '</h2><table><thead><tr><th>' + esc(t("exp.colLabel")) + '</th><th class="n">' + esc(t("stats.spent")) +
    '</th><th class="n">' + esc(t("stats.income")) + '</th><th class="n">' + esc(t("exp.colCount")) + '</th></tr></thead><tbody>' +
    labels.map(function (l) {
      return '<tr><td>' + esc(l.name) + '</td><td class="n">' + (l.spent > 0 ? esc(eur(l.spent)) : "") + '</td><td class="n">' + (l.income > 0 ? "+" + esc(eur(l.income)) : "") +
        '</td><td class="n">' + l.n + '</td></tr>';
    }).join("") + '</tbody></table></div>' : "";
  var list = ops.slice().reverse(); // новые сверху, как в «Операциях»
  // список операций — всегда с новой страницы (заголовок не остаётся один внизу страницы), шапка таблицы повторяется на каждой
  var opsTable = list.length <= EXP_PDF_OPS_MAX ? '<div class="sec newpage"><h2>' + esc(t("exp.ops")) + '</h2><table class="ops"><thead><tr><th>' + esc(t("exp.colDate")) + '</th><th>' + esc(t("exp.colCat")) +
    '</th><th>' + esc(t("exp.colMerchant")) + '</th><th class="n">' + esc(t("exp.colAmount")) + '</th><th class="n">EUR</th></tr></thead><tbody>' +
    list.map(function (x) {
      var who = [x.merchant, x.label].filter(Boolean).join(" · ");
      return '<tr><td class="nw">' + esc(expDate(x.dayKey)) + '</td><td>' + esc(expCatName(x)) + '</td><td>' + esc(who) + '</td>' +
        '<td class="n' + (Number(x.amount) > 0 ? " plus" : "") + '">' + esc(signed(Number(x.amount))) + " " + esc(x.currencyId) + '</td>' +
        '<td class="n">' + (x.amountEUR === "" ? "" : esc(signed(Number(x.amountEUR)))) + '</td></tr>';
    }).join("") + '</tbody></table></div>'
    : '<p class="note">' + esc(t("exp.opsTooMany", { n: EXP_PDF_OPS_MAX })) + '</p>';
  var css = 'body{font-family:Arial,Helvetica,sans-serif;color:#1d1f23;font-size:10pt;margin:0}' +
    'h1{font-size:18pt;margin:0 0 2pt}h2{font-size:12pt;margin:18pt 0 6pt}.sub{color:#6b7280;font-size:10pt}' +
    '.head{border-bottom:2px solid #16a34a;padding-bottom:8pt;margin-bottom:12pt}.meta{color:#6b7280;font-size:8.5pt;margin-top:4pt}' +
    'table{width:100%;border-collapse:collapse}th,td{padding:4pt 5pt;border-bottom:1px solid #e5e7eb;text-align:left;vertical-align:top}' +
    'th{color:#6b7280;font-weight:normal;font-size:8.5pt}.n{text-align:right;white-space:nowrap}.nw{white-space:nowrap}' +
    '.sum td{border:0;background:#f6f7f9;padding:8pt 10pt;width:33%}.sum .c{color:#6b7280;font-size:9pt}.sum .v{font-size:15pt;font-weight:bold}' +
    '.plus{color:#16a34a}.minus{color:#dc2626}.bar{width:28%}.track{background:#e5e7eb;height:5pt}.fill{background:#2563eb;height:5pt}.fill.inc{background:#16a34a}' +
    '.ops td{font-size:9pt}.note{color:#6b7280}' +
    // разрывы страниц: шапка таблицы повторяется, строка не режется, заголовок раздела не отрывается от таблицы
    'thead{display:table-header-group}tr{page-break-inside:avoid}h2{page-break-after:avoid}.newpage{page-break-before:always}';
  return '<!DOCTYPE html><html><head><meta charset="utf-8"><title>' + esc(expBaseName()) + '</title><style>' + css + '</style></head><body>' +
    '<div class="head"><h1>' + esc(t("app.title") + " — " + t("exp.report")) + '</h1><div class="sub">' + esc(exp.r.text + " · " + tn("exp.count", ops.length)) + '</div>' +
    '<div class="meta">' + esc(t("exp.generated", { d: expDate(dkey(todayD())) }) + " · " + t("exp.eurNote")) + '</div></div>' +
    '<table class="sum"><tr><td><div class="c">' + esc(t("stats.spent")) + '</div><div class="v">' + esc(eur(tot.spent)) + '</div></td>' +
    '<td><div class="c">' + esc(t("stats.income")) + '</div><div class="v">' + esc(eur(tot.income)) + '</div></td>' +
    '<td><div class="c">' + esc(t("stats.balance")) + '</div><div class="v ' + (bal > 0 ? "plus" : bal < 0 ? "minus" : "") + '">' + (bal > 0 ? "+" : bal < 0 ? "−" : "") + esc(eur(Math.abs(bal))) + '</div></td></tr></table>' +
    catTable("spent", "ns", t("stats.spentByCat")) + catTable("income", "ni", t("stats.income")) + lblTable + opsTable +
    '</body></html>';
}

el("expShade").addEventListener("click", closeExport);
bindSheetSwipe(el("expPanel"), closeExport);
document.addEventListener("keydown", function (e) { if (e.key === "Escape" && exp.open) closeExport(); });
