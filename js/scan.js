// Сканирование чека: кнопка камеры слева над своей клавиатурой (на компьютере — в поле суммы).
// Экран сканера — камера на весь экран: QR сербского фискального чека или QR оплаты счёта ловится сам, без нажатия; нет QR —
// большая кнопка снимает чек, и текст с фото распознаётся прямо на телефоне (Tesseract): фото никуда не уходит.
// Можно выбрать готовое фото.
// Что нашлось — заполняет обычную форму: сумма, магазин (строка под суммой), категория по магазину, дата покупки.
// Валюты в чеке не нашлось и угадать не по чему — поле валюты пустое («Валюта»), «Сохранить» ждёт выбора.
// Разбор найденного — receipt.js.

var SCAN_QR_EVERY_MS = 120;   // пауза между попытками найти QR в кадре камеры
// QR на чеке мелкий и плотный (около 100×100 клеток), поэтому кадр не уменьшаем: берём середину кадра (рамку)
// в полном разрешении камеры — так на клетку QR приходится больше точек
var SCAN_QR_CROP = 0.8;       // доля короткой стороны кадра вокруг рамки
var SCAN_QR_CROP_MAX = 1600;  // и не больше стольких точек по стороне (больше — медленнее, не точнее)
var SCAN_QR_SIZES = [0, 1600, 960]; // размеры для поиска QR на снимке: 0 — как есть (готовое фото, кнопка съёмки)
var SCAN_QR_HELP_MS = 6000;   // QR не находится столько — подсказка про расстояние и свет
var SCAN_LOOKUP_MS = 8000;    // сколько ждём название магазина с сайта Налоговой (потом — без него)
var OCR_NAME_CONF = 75;       // название магазина берём только из строк, распознанных с такой уверенностью (0–100)
var SCAN_PHOTO_SIDE = 1600;   // фото для распознавания текста: длинная сторона (больше — дольше, точнее не станет)
// open — экран сканера открыт; cam — на нём своя камера (на компьютере и без getUserMedia — только выбор фото)
var scan = { open: false, cam: false, stream: null, timer: 0, busy: false, seq: 0, torch: false, since: 0 };

function scanSupported() { return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia); }
function isDesk() { return document.documentElement.classList.contains("desk"); }

// ---------- поиск QR ----------
// ZXing (WebAssembly, ≈1 МБ; js/vendor/zxing) находит мелкий и чуть размытый QR намного лучше jsQR. Загружается
// при первом открытии сканера; не загрузился — запасной jsQR. qrDecoder() → Promise функции (ImageData → Promise текста).
var qrdec = { ready: null };
function loadScriptOnce(src, test) {
  return new Promise(function (resolve, reject) {
    if (test()) { resolve(); return; }
    var s = document.createElement("script");
    s.src = src;
    s.onload = function () { test() ? resolve() : reject(new Error(src)); };
    s.onerror = function () { s.remove(); reject(new Error(src)); };
    document.head.appendChild(s);
  });
}
function qrDecoder() {
  if (qrdec.ready) return qrdec.ready;
  var zx = new URL("js/vendor/zxing/", location.href).href;
  qrdec.ready = loadScriptOnce(zx + "reader.js?v=" + PAGE_VERSION, function () { return !!window.ZXingWASM; }).then(function () {
    return window.ZXingWASM.prepareZXingModule({
      overrides: { locateFile: function (path, prefix) { return /\.wasm$/.test(path) ? zx + path + "?v=" + PAGE_VERSION : prefix + path; } },
      fireImmediately: true
    });
  }).then(function () {
    return function (img) {
      // до 4 QR: на картинке чека из приложения магазина их несколько (карта лояльности, сайт) — нужный выберет qrInCanvas
      return window.ZXingWASM.readBarcodes(img, { formats: ["QRCode"], tryHarder: true, maxNumberOfSymbols: 4 }).then(function (r) {
        return (r || []).filter(function (x) { return x.isValid; }).map(function (x) { return x.text; });
      });
    };
  }).catch(function () {
    return loadScriptOnce("js/vendor/jsqr.js?v=" + PAGE_VERSION, function () { return !!window.jsQR; }).then(function () {
      return function (img) {
        var c = window.jsQR(img.data, img.width, img.height, { inversionAttempts: "dontInvert" });
        return Promise.resolve(c ? [c.data] : []);
      };
    });
  }).catch(function () {
    qrdec.ready = null; // ничего не загрузилось — QR не ищем, текст фото по-прежнему распознаётся; в следующий раз попробуем снова
    return function () { return Promise.resolve([]); };
  });
  return qrdec.ready;
}
// фискальный чек или QR оплаты счёта, из которого можно заполнить форму; чужие QR (реклама, сайт магазина) — ""
function qrOf(text) { return text && (isSufUrl(text) || isIpsQr(text)) && qrUsable(text) ? text : ""; }
// годится ли найденный QR, чтобы заполнить форму (в QR счёта сумма может быть не указана)
function qrUsable(url) { return isIpsQr(url) ? !!decodeIpsQr(url) : !!decodeSufUrl(url); }
function qrInCanvas(canvas) {
  return qrDecoder().then(function (decode) {
    return decode(canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height));
  }).then(function (texts) { return (texts || []).map(qrOf).filter(Boolean)[0] || ""; }, function () { return ""; });
}

// ---------- экран сканера ----------
// itv.scanTarget (items.js) — сканер открыт с экрана позиций: нужны позиции (QR фискального чека или текст фото)
function openScan() {
  if (state.editing && !itv.scanTarget) return;
  closeKbd();
  closeCurPanel();
  // на компьютере камера для чека неудобна — сразу выбор файла; без камеры на странице — системная камера
  if (isDesk()) { el("scanFile").click(); return; }
  if (!scanSupported()) { el("scanCam").click(); return; }
  showScan(true);
  qrDecoder(); // ZXing грузится, пока включается камера
  startCamera();
}
// cam — с камерой на экране; без неё экран сканера только показывает «Читаю чек…»
function showScan(cam) {
  scan.open = true;
  scan.cam = !!cam;
  scan.seq++;
  setScanBusy(false);
  el("scanHint").textContent = cam ? t("scan.hint") : "";
  el("scan").classList.toggle("nocam", !cam);
  el("scan").classList.remove("hidden");
  el("scanVideo").classList.toggle("hidden", !cam);
}
// не получилось — на экране с камерой снимаем дальше, без камеры — назад к форме
function scanRetry() { if (scan.cam && scan.open) startCamera(); else closeScan(); }
function closeScan() {
  scan.open = false;
  itv.scanTarget = false;
  scan.seq++;
  stopCamera();
  setScanBusy(false);
  el("scan").classList.add("hidden");
}
function startCamera() {
  var seq = scan.seq;
  // разрешение — как можно выше: мелкому QR чека нужны точки
  navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 3840 }, height: { ideal: 2160 } }, audio: false })
    .then(function (stream) {
      if (!scan.open || seq !== scan.seq) { stream.getTracks().forEach(function (tr) { tr.stop(); }); return; }
      scan.stream = stream;
      var v = el("scanVideo");
      v.srcObject = stream;
      var p = v.play(); if (p && p.catch) p.catch(function () {});
      var track = stream.getVideoTracks()[0], caps = track && track.getCapabilities ? track.getCapabilities() : {};
      el("scanTorch").classList.toggle("hidden", !caps.torch);
      // автофокус — непрерывный, если камера даёт выбрать (иначе iPhone может держать фокус «вдаль»)
      if (caps.focusMode && caps.focusMode.indexOf("continuous") > -1) track.applyConstraints({ advanced: [{ focusMode: "continuous" }] }).catch(function () {});
      scan.since = Date.now();
      el("scanHint").textContent = t("scan.hint");
      lookForQr(seq);
    })
    .catch(function () {
      // камеры нет или её не разрешили (например, во встроенном окне шортката) — снимок системной камерой
      if (!scan.open || seq !== scan.seq) return;
      el("scanVideo").classList.add("hidden");
      el("scanHint").textContent = t("scan.noCamera");
    });
}
function stopCamera() {
  clearTimeout(scan.timer);
  scan.timer = 0;
  scan.torch = false;
  if (scan.stream) scan.stream.getTracks().forEach(function (tr) { tr.stop(); });
  scan.stream = null;
  var v = el("scanVideo");
  if (v) v.srcObject = null;
  el("scanTorch").classList.add("hidden");
  el("scanTorch").classList.remove("on");
}
function scanTorch() {
  var tr = scan.stream && scan.stream.getVideoTracks()[0];
  if (!tr) return;
  scan.torch = !scan.torch;
  tr.applyConstraints({ advanced: [{ torch: scan.torch }] }).catch(function () {});
  el("scanTorch").classList.toggle("on", scan.torch);
}
function setScanBusy(on) {
  scan.busy = !!on;
  if (on) el("scanBusyText").textContent = t("scan.reading");
  el("scanBusy").classList.toggle("hidden", !on);
  el("scanShot").disabled = !!on;
}
// кадр (видео или картинка) → canvas не больше side по длинной стороне (side 0 — как есть)
function toCanvas(src, w, h, side) {
  var k = side ? Math.min(1, side / Math.max(w, h)) : 1, c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w * k));
  c.height = Math.max(1, Math.round(h * k));
  c.getContext("2d").drawImage(src, 0, 0, c.width, c.height);
  return c;
}
// кнопка «из буфера» на экране сканера: картинка чека (поделились из приложения Lidl → Copy) или ссылка на чек.
// Читаем буфер прямо в нажатии — iOS разрешает только так (и покажет свой пузырь «Вставить»)
function scanPaste() {
  var forItems = itv.scanTarget;
  function text(s) {
    s = String(s || "").trim();
    var suf = s.split(/\s+/).filter(isSufUrl)[0], link = receiptLinkOf(s);
    if (!(suf && decodeSufUrl(suf)) && !link) { toast(t("scan.pasteNone"), false, TOAST_LONG_MS); return; }
    closeScan();
    if (forItems) { itemsPasted(s); return; }
    if (suf) onQr(sufUrl(suf)); else resolveReceiptLink(link, onQr);
  }
  function fail(err) { toast(t("scan.pasteNone") + (err && err.name === "NotAllowedError" ? " (" + err.name + ")" : ""), false, TOAST_LONG_MS); }
  try {
    if (navigator.clipboard && navigator.clipboard.read) {
      navigator.clipboard.read().then(function (items) {
        var img = null, txt = null;
        (items || []).forEach(function (it) {
          (it.types || []).forEach(function (tp) {
            if (!img && /^image\//.test(tp)) img = it.getType(tp);
            else if (!txt && tp === "text/plain") txt = it.getType(tp);
          });
        });
        if (img) return img.then(function (b) { itv.scanTarget = forItems; scanBlob(b); });
        if (txt) return txt.then(function (b) { return b.text(); }).then(text);
        fail();
      }).catch(fail);
      return;
    }
    if (navigator.clipboard && navigator.clipboard.readText) { navigator.clipboard.readText().then(text, fail); return; }
  } catch (e) {}
  fail();
}
// кусок картинки (sx, sy, sw × sh) → canvas не больше side по длинной стороне
function cropCanvas(src, sx, sy, sw, sh, side) {
  var k = Math.min(1, side / Math.max(sw, sh)), c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(sw * k));
  c.height = Math.max(1, Math.round(sh * k));
  c.getContext("2d").drawImage(src, sx, sy, sw, sh, 0, 0, c.width, c.height);
  return c;
}
// картинка из буфера обмена (поделились чеком из приложения магазина и скопировали) — как выбранное фото
function scanBlob(blob) {
  if (!window.createImageBitmap) { toast(t("scan.photoFailed"), true); return; }
  closeKbd();
  if (!scan.open) showScan(false);
  var seq = scan.seq;
  setScanBusy(true);
  createImageBitmap(blob).then(function (bmp) {
    if (seq !== scan.seq) return;
    setScanBusy(false);
    processImage(bmp, bmp.width, bmp.height);
  }, function () {
    if (seq !== scan.seq) return;
    setScanBusy(false);
    toast(t("scan.photoFailed"), true);
    scanRetry();
  });
}
// середина кадра (там рамка) в полном разрешении — квадрат SCAN_QR_CROP от короткой стороны, не больше SCAN_QR_CROP_MAX
function centerCrop(v) {
  var vw = v.videoWidth, vh = v.videoHeight, side = Math.round(Math.min(vw, vh) * SCAN_QR_CROP);
  var out = Math.min(side, SCAN_QR_CROP_MAX), c = document.createElement("canvas");
  c.width = c.height = out;
  // рамка на экране чуть выше середины (top: 44%) — кадр берём оттуда же
  var sx = Math.round((vw - side) / 2), sy = Math.max(0, Math.min(vh - side, Math.round(vh * 0.44 - side / 2)));
  c.getContext("2d").drawImage(v, sx, sy, side, side, 0, 0, out, out);
  return c;
}
// ищем QR в кадре камеры: попытка за попыткой, следующая — после окончания предыдущей
function lookForQr(seq) {
  if (!scan.open || seq !== scan.seq || !scan.stream) return;
  var v = el("scanVideo"), next = function () { scan.timer = setTimeout(function () { lookForQr(seq); }, SCAN_QR_EVERY_MS); };
  if (scan.busy || !v.videoWidth || v.readyState < 2) { next(); return; }
  if (Date.now() - scan.since > SCAN_QR_HELP_MS) el("scanHint").textContent = t("scan.qrHelp");
  qrInCanvas(centerCrop(v)).then(function (url) {
    if (!scan.open || seq !== scan.seq) return;
    if (url) onQr(url); else next();
  });
}

// большая кнопка: есть камера на странице — снимок кадра; нет — системная камера (поле выбора файла с capture)
function scanShot() {
  if (scan.busy) return;
  var v = el("scanVideo");
  if (!scan.stream || !v.videoWidth) { el("scanCam").click(); return; }
  haptic(1);
  processImage(v, v.videoWidth, v.videoHeight);
}
// готовое фото (или снимок системной камерой)
function scanFilePicked(input) {
  var f = input.files && input.files[0];
  input.value = ""; // то же фото можно выбрать ещё раз
  if (!f) return;
  if (!window.createImageBitmap) { toast(t("scan.photoFailed"), true); return; }
  if (!scan.open) showScan(false); // выбрали фото без экрана сканера (компьютер, системная камера)
  var seq = scan.seq;
  setScanBusy(true);
  createImageBitmap(f).then(function (bmp) {
    if (seq !== scan.seq) return;
    setScanBusy(false);
    processImage(bmp, bmp.width, bmp.height);
  }, function () {
    if (seq !== scan.seq) return;
    setScanBusy(false);
    toast(t("scan.photoFailed"), true);
    scanRetry();
  });
}
// снимок: сначала QR (точнее и мгновенно), иначе — распознавание текста фото.
// QR ищем в нескольких размерах: плотный QR на большом снимке иногда находится только после уменьшения, и наоборот.
// Длинная картинка чека (из приложения магазина: Lidl, Maxi) — QR на ней мелкий: кроме целой картинки ищем ещё
// по квадратам во всю ширину сверху вниз, с перекрытием, в полном разрешении
function processImage(src, w, h) {
  var seq = scan.seq, sizes = SCAN_QR_SIZES.slice();
  if (h > w * 1.6) for (var y = 0; y < h; y += Math.round(w * 0.6)) sizes.push({ y: Math.min(y, h - w) });
  setScanBusy(true);
  (function tryNext() {
    if (seq !== scan.seq) return;
    if (!sizes.length) {
      setScanBusy(false);
      readPhoto(toCanvas(src, w, h, SCAN_PHOTO_SIDE)); // QR нет — текст фото
      return;
    }
    var sz = sizes.shift();
    qrInCanvas(typeof sz === "object" ? cropCanvas(src, 0, sz.y, w, w, SCAN_QR_CROP_MAX) : toCanvas(src, w, h, sz)).then(function (url) {
      if (seq !== scan.seq) return;
      // чужой QR на чеке (чаевые, отзыв: «hvala.tips») — не наш: ищем дальше, а нет — читаем текст фото
      if (url && usableQr(url)) { setScanBusy(false); onQr(url); } else tryNext();
    });
  })();
}
function usableQr(url) {
  if (isSufUrl(url) && decodeSufUrl(url)) return true;
  return !itv.scanTarget && isIpsQr(url) && !!decodeIpsQr(url);
}
function readPhoto(canvas) {
  var seq = scan.seq, forItems = itv.scanTarget; // сканер открыт с экрана позиций — нужны позиции, сумма у операции уже есть
  setScanBusy(true);
  stopCamera(); // пока читаем — камера не нужна (и не греет телефон)
  ocrRead(prepareForOcr(canvas), function (m) { if (seq === scan.seq) showOcrProgress(m); }).then(function (res) {
    if (seq !== scan.seq) return;
    setScanBusy(false);
    var r = parseReceiptText(res.text, res.sure);
    if (forItems) {
      var items = parseReceiptItems(res.text);
      if (!items.length) { toast(t("items.photoNone"), true, TOAST_LONG_MS); scanRetry(); return; }
      closeScan();
      itemsFromPhoto(items, r);
      return;
    }
    if (!r.amount) {
      // суммы не нашли — остаёмся на сканере, можно переснять
      toast(t("scan.noAmount"), true, TOAST_LONG_MS);
      scanRetry();
      return;
    }
    r.items = parseReceiptItems(res.text); // позиции со скриншота заказа или чека без QR (receipt.js)
    closeScan();
    photoScan(r);
  }, function () {
    if (seq !== scan.seq) return;
    setScanBusy(false);
    // не скачались файлы распознавания (первый раз без связи) — или распознавание сломалось
    var net = !ocr.ready && navigator.onLine === false;
    toast(t(net ? "scan.needNet" : "scan.ocrFailed"), net ? "net" : true, TOAST_LONG_MS);
    scanRetry();
  });
}

// ---------- распознавание текста на телефоне (Tesseract, js/vendor/tesseract) ----------
// Файлы (≈7 МБ: программа и данные сербского — латиница и кириллица) скачиваются при первом распознавании,
// потом берутся из памяти телефона. Распознаёт отдельный поток (worker), страница при этом не замирает;
// без дела дольше OCR_IDLE_MS — поток закрываем, чтобы не держать память.
var OCR_LANGS = ["srp_latn", "srp"];
var OCR_IDLE_MS = 60000;
var ocr = { worker: null, starting: null, idle: 0, ready: false, onProgress: null };
function vendorUrl(p) { return new URL("js/vendor/tesseract/" + p, location.href).href; }
function ocrWorker() {
  if (ocr.worker) return Promise.resolve(ocr.worker);
  if (ocr.starting) return ocr.starting;
  ocr.starting = new Promise(function (resolve, reject) {
    if (window.Tesseract) { resolve(); return; }
    var s = document.createElement("script");
    s.src = vendorUrl("tesseract.min.js?v=" + PAGE_VERSION);
    s.onload = resolve;
    s.onerror = function () { s.remove(); reject(new Error("tesseract.min.js")); };
    document.head.appendChild(s);
  }).then(function () {
    return window.Tesseract.createWorker(OCR_LANGS, 1, {
      workerPath: vendorUrl("worker.min.js?v=" + PAGE_VERSION),
      corePath: vendorUrl("").replace(/\/$/, ""),
      langPath: vendorUrl("lang").replace(/\/$/, ""),
      workerBlobURL: false, // защита страницы (CSP) не пускает поток из blob:
      logger: function (m) { if (ocr.onProgress) ocr.onProgress(m); }
    });
  }).then(function (w) {
    ocr.worker = w;
    ocr.ready = true;
    ocr.starting = null;
    return w;
  }, function (err) {
    ocr.starting = null;
    throw err;
  });
  return ocr.starting;
}
// Текст с картинки: { text, sure } — sure: только строки, распознанные уверенно (OCR_NAME_CONF), для названия магазина.
// onProgress({ status, progress }) — для «Читаю чек… 40%»
// Латинский чек, прочитанный с двумя алфавитами, путает похожие буквы: «Basque cheesecake» → «Вазаце спеезесаке».
// Если латиницы больше, а кириллица всё же набежала — читаем ещё раз только латиницей
var OCR_MIXED_SHARE = 0.08;
function ocrScripts(text) {
  var lat = (String(text).match(/[A-Za-zČĆŠŽĐčćšžđ]/g) || []).length, cyr = (String(text).match(/[\u0400-\u04FF]/g) || []).length;
  return { lat: lat, cyr: cyr, mixed: lat > cyr && cyr >= (lat + cyr) * OCR_MIXED_SHARE };
}
function ocrLangs(w, langs) {
  var key = langs.join("+");
  if (ocr.langs === key || (!ocr.langs && key === OCR_LANGS.join("+"))) return Promise.resolve(w);
  return w.reinitialize(langs, 1).then(function () { ocr.langs = key; return w; });
}
function ocrRead(canvas, onProgress) {
  clearTimeout(ocr.idle);
  ocr.onProgress = onProgress;
  var worker;
  function read(langs) {
    return ocrLangs(worker, langs).then(function (w) { return w.recognize(canvas, {}, { text: true, tsv: true }); })
      .then(function (res) { return (res && res.data) || {}; });
  }
  return ocrWorker().then(function (w) { worker = w; return read(OCR_LANGS); }).then(function (d) {
    if (!ocrScripts(d.text || "").mixed) return d;
    return read(["srp_latn"]).then(function (d2) { return d2.text ? d2 : d; }, function () { return d; });
  }).then(function (d) {
    ocr.onProgress = null;
    ocrIdleLater();
    return { text: d.text || "", sure: sureLines(d.tsv || "") };
  }, function (err) {
    ocr.onProgress = null;
    ocrIdleLater();
    throw err;
  });
}
// TSV Tesseract: слово на строку (level 5), с номером блока/абзаца/строки и уверенностью → строки со средней уверенностью
function sureLines(tsv) {
  var lines = {}, order = [];
  String(tsv).split("\n").forEach(function (row) {
    var c = row.split("\t");
    if (c.length < 12 || c[0] !== "5" || !c[11].trim()) return;
    var key = c[2] + "." + c[3] + "." + c[4], conf = Number(c[10]);
    if (!lines[key]) { lines[key] = { words: [], conf: 0 }; order.push(key); }
    lines[key].words.push(c[11]);
    lines[key].conf += isFinite(conf) ? conf : 0;
  });
  return order.filter(function (k) { return lines[k].conf / lines[k].words.length >= OCR_NAME_CONF; })
    .map(function (k) { return lines[k].words.join(" "); }).join("\n");
}
// Перед распознаванием: оттенки серого и растянутая контрастность (тень, желтоватая бумага, тусклый свет) —
// так одно и то же фото читается заметно стабильнее
function prepareForOcr(canvas) {
  var ctx = canvas.getContext("2d"), img = ctx.getImageData(0, 0, canvas.width, canvas.height), d = img.data, n = d.length / 4;
  var hist = new Array(256).fill(0), gray = new Uint8ClampedArray(n);
  for (var i = 0; i < n; i++) { var g = (d[i * 4] * 299 + d[i * 4 + 1] * 587 + d[i * 4 + 2] * 114) / 1000 | 0; gray[i] = g; hist[g]++; }
  // границы — 2% самых тёмных и 2% самых светлых точек
  var lo = 0, hi = 255, acc = 0, cut = n * 0.02;
  while (lo < 255 && (acc += hist[lo]) < cut) lo++;
  acc = 0;
  while (hi > 0 && (acc += hist[hi]) < cut) hi--;
  var k = hi > lo ? 255 / (hi - lo) : 1;
  for (var j = 0; j < n; j++) {
    var v = (gray[j] - lo) * k;
    d[j * 4] = d[j * 4 + 1] = d[j * 4 + 2] = v < 0 ? 0 : v > 255 ? 255 : v;
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}
function ocrIdleLater() {
  clearTimeout(ocr.idle);
  ocr.idle = setTimeout(function () {
    var w = ocr.worker;
    ocr.worker = null;
    ocr.langs = null;
    if (w) w.terminate();
  }, OCR_IDLE_MS);
}
// подпись под крутилкой: сначала «Готовлю распознавание…» (скачивание и запуск), потом «Читаю чек… N%»
function showOcrProgress(m) {
  var reading = m && m.status === "recognizing text", pct = m && m.progress > 0 && m.progress < 1 ? " " + Math.round(m.progress * 100) + "%" : "";
  el("scanBusyText").textContent = t(reading ? "scan.reading" : "scan.preparing") + pct;
}

// QR оплаты счёта (Инфостан, EPS…): получатель, сумма и валюта — прямо из кода, без сервера
// QR фискального чека: сумма, валюта и дата — сразу из самого QR; магазин — с сайта Налоговой, когда ответит сервер
function onQr(url) {
  if (itv.scanTarget) { // экран позиций: только фискальный чек
    if (!isSufUrl(url) || !decodeSufUrl(url)) { toast(t("items.needQr"), true); return; }
    haptic(2);
    closeScan();
    itemsLoadReceipt(sufUrl(url));
    return;
  }
  if (isIpsQr(url)) {
    var b = decodeIpsQr(url);
    if (!b) return; // в QR счёта нет суммы — ищем дальше (можно снять фото)
    haptic(2);
    closeScan();
    applyScan(b);
    return;
  }
  var r = decodeSufUrl(url);
  if (!r) return;
  haptic(2);
  closeScan();
  // в истории уже есть операция с той же суммой — спросить, не к ней ли этот чек (items.js)
  r.url = sufUrl(url); // по нему видно, что этот же чек уже добавляли
  var same = receiptMatches(r);
  if (same.length) { openMatchSheet(url, r, same); return; }
  sufNewOp(url, r);
  serverMatch(url, r);
}
// в загруженной истории не нашлось — спрашиваем сервер про всю таблицу (чек мог быть и двухнедельной давности);
// форма уже заполнена, найдётся операция — та же шторка поверх формы. Валюты не знаем — не спрашиваем
function serverMatch(url, r) {
  var scanId = state.prefill && state.prefill.scan;
  if (!r.currencyId || !r.at) return;
  call("apiMatchOps", [r.amount, r.currencyId, r.at], function (list) {
    var p = state.prefill;
    if (!p || p.scan !== scanId || state.editing || itv.sheet || !(list && list.length)) return;
    list = list.filter(function (x) { return x.id; }).sort(function (a, b) { return sameReceipt(b.receipt, r.url) - sameReceipt(a.receipt, r.url); }).slice(0, MATCH_MAX);
    if (list.length) openMatchSheet(url, r, list, true);
  }, function () {});
}
// фото чека или скриншот заказа (без QR): та же проверка «нет ли уже такой операции», позиции — из текста фото
function photoScan(r) {
  r.url = "";
  var same = receiptMatches(r);
  if (same.length) { openMatchSheet("", r, same); return; }
  photoNewOp(r);
  serverMatch("", r);
}
function photoNewOp(r) {
  applyScan(r);
  var list = (r.items || []).map(function (x) { return { n: x.n, q: x.q, u: x.u, s: x.s, c: productCategory(x.n) }; });
  if (!list.length) return;
  state.items = { list: list, receipt: "", status: "", total: Math.abs(Number(r.amount)) || 0, fromReceipt: true, deleted: false, changed: true };
  renderItemsBtn();
  renderCategories();
}
// новая операция по фискальному чеку: сумма и дата — из QR, магазин и позиции — с сайта Налоговой
function sufNewOp(url, r) {
  r.merchant = "";
  var id = applyScan(r);
  itemsStartScan(sufUrl(url)); // позиции чека придут вместе с магазином (items.js)
  // пока сервер узнаёт магазин — под суммой «Узнаю магазин…»; «Сохранить» в это время подождёт ответа (form.js)
  state.prefill.lookup = true;
  renderOpUi();
  var finish = function (merchant, journal, ok) {
    var p = state.prefill;
    if (!p || p.scan !== id || !p.lookup) return; // форму уже сохранили или заменили, или уже не ждём
    itemsGotJournal(journal, ok);
    p.lookup = false;
    clearTimeout(timer);
    if (merchant) {
      p.merchant = merchant;
      if (!state.categoryId) { var c = merchantCategory(merchant); if (c) pickCategory(c); }
    }
    renderOpUi();
    if (p.afterLookup) { var f = p.afterLookup; p.afterLookup = null; f(); }
  };
  // не ждём дольше SCAN_LOOKUP_MS: сумма и дата уже в форме, без магазина операция тоже сохранится
  var timer = setTimeout(function () { finish(""); }, SCAN_LOOKUP_MS);
  call("apiScanQr", [sufUrl(url)], function (res) { finish(res && res.merchant || "", res && res.journal, true); },
    function () { finish("", "", false); }); // магазин не узнали (нет связи, сайт Налоговой не ответил)
}

// ---------- в форму ----------
var scanSeqForm = 0;
// r: { amount, currencyId, merchant, at } → форма; возвращает номер скана (ответ сервера с магазином сверяет его)
function applyScan(r) {
  // разбор очереди уступает место чеку (сообщения остаются в очереди) — кроме случая, когда сама операция очереди — ссылка на чек
  if (state.opMode && !isReceiptOp(state.opText)) stopOps();
  var label = state.label;
  resetForm();
  setLabel(label); // метку, выбранную до скана, оставляем
  var cur = r.currencyId && state.currencies.indexOf(r.currencyId) > -1 ? r.currencyId : "";
  closeCurPanel();
  fillForm({ amount: r.amount, currencyId: cur, categoryId: merchantCategory(r.merchant) });
  // копейки чека — как напечатано: «3,50», а не «3,5»
  var abs = Math.abs(Number(r.amount));
  if (abs % 1) { el("amount").value = abs.toFixed(2); updateClear(); }
  setNoCurrency(!cur && state.currencies.length > 0);
  state.prefill = { merchant: r.merchant || "", at: r.at || "", scan: ++scanSeqForm };
  state.touched = true; // фоновая загрузка не перезапишет найденное
  renderOpUi();
  return scanSeqForm;
}

// ---------- обработчики ----------
el("scanFile").addEventListener("change", function () { scanFilePicked(el("scanFile")); });
el("scanCam").addEventListener("change", function () { scanFilePicked(el("scanCam")); });
document.addEventListener("keydown", function (e) { if (e.key === "Escape" && scan.open) closeScan(); });
// ушли со страницы — камеру выключаем (iOS всё равно её остановит, а вернувшись, увидим чёрный кадр)
document.addEventListener("visibilitychange", function () { if (document.hidden && scan.stream) closeScan(); });
