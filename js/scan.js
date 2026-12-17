// Сканирование чека: кнопка камеры слева над своей клавиатурой (на компьютере — в поле суммы).
// Экран сканера — камера на весь экран: QR сербского фискального чека или QR оплаты счёта ловится сам, без нажатия; нет QR —
// большая кнопка снимает чек, и текст с фото распознаётся прямо на телефоне (Tesseract): фото никуда не уходит.
// Можно выбрать готовое фото.
// Что нашлось — заполняет обычную форму: сумма, магазин (строка под суммой), категория по магазину, дата покупки.
// Валюты в чеке не нашлось и угадать не по чему — поле валюты пустое («Валюта»), «Сохранить» ждёт выбора.
// Разбор найденного — receipt.js.

var SCAN_QR_EVERY_MS = 250;   // как часто ищем QR в кадре камеры
var SCAN_QR_SIDE = 960;       // кадр для поиска QR уменьшаем до стольких точек по длинной стороне — быстрее
                              // (QR оплаты счёта плотнее фискального — меньше нельзя)
var SCAN_QR_SIZES = [960, 1280, 720]; // размеры для поиска QR на снимке (готовое фото, кнопка съёмки)
var OCR_NAME_CONF = 75;       // название магазина берём только из строк, распознанных с такой уверенностью (0–100)
var SCAN_PHOTO_SIDE = 1600;   // фото для распознавания текста: длинная сторона (больше — дольше, точнее не станет)
// open — экран сканера открыт; cam — на нём своя камера (на компьютере и без getUserMedia — только выбор фото)
var scan = { open: false, cam: false, stream: null, timer: 0, busy: false, seq: 0, jsqr: null, torch: false };

function scanSupported() { return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia); }
function isDesk() { return document.documentElement.classList.contains("desk"); }

// jsQR (130 КБ) подгружаем только при первом открытии сканера
function loadJsQr(cb) {
  if (window.jsQR) { cb(); return; }
  if (scan.jsqr) { scan.jsqr.push(cb); return; }
  scan.jsqr = [cb];
  var s = document.createElement("script");
  s.src = "js/vendor/jsqr.js?v=" + PAGE_VERSION;
  s.onload = function () { var l = scan.jsqr; scan.jsqr = null; l.forEach(function (f) { f(); }); };
  // не загрузился — QR не ищем, но текст фото по-прежнему распознаётся (qrIn без jsQR ничего не находит)
  s.onerror = function () { var l = scan.jsqr; scan.jsqr = null; s.remove(); l.forEach(function (f) { f(); }); };
  document.head.appendChild(s);
}

// ---------- экран сканера ----------
function openScan() {
  if (state.editing) return;
  closeKbd();
  closeCurPanel();
  // на компьютере камера для чека неудобна — сразу выбор файла; без камеры на странице — системная камера
  if (isDesk()) { el("scanFile").click(); return; }
  if (!scanSupported()) { el("scanCam").click(); return; }
  showScan(true);
  loadJsQr(function () {});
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
  scan.seq++;
  stopCamera();
  setScanBusy(false);
  el("scan").classList.add("hidden");
}
function startCamera() {
  var seq = scan.seq;
  navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false })
    .then(function (stream) {
      if (!scan.open || seq !== scan.seq) { stream.getTracks().forEach(function (tr) { tr.stop(); }); return; }
      scan.stream = stream;
      var v = el("scanVideo");
      v.srcObject = stream;
      var p = v.play(); if (p && p.catch) p.catch(function () {});
      var track = stream.getVideoTracks()[0], caps = track && track.getCapabilities ? track.getCapabilities() : {};
      el("scanTorch").classList.toggle("hidden", !caps.torch);
      scan.timer = setInterval(findQrInVideo, SCAN_QR_EVERY_MS);
    })
    .catch(function () {
      // камеры нет или её не разрешили (например, во встроенном окне шортката) — снимок системной камерой
      if (!scan.open || seq !== scan.seq) return;
      el("scanVideo").classList.add("hidden");
      el("scanHint").textContent = t("scan.noCamera");
    });
}
function stopCamera() {
  clearInterval(scan.timer);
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
// кадр (видео или картинка) → canvas не больше side по длинной стороне
function toCanvas(src, w, h, side) {
  var k = Math.min(1, side / Math.max(w, h)), c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w * k));
  c.height = Math.max(1, Math.round(h * k));
  c.getContext("2d").drawImage(src, 0, 0, c.width, c.height);
  return c;
}
function qrIn(canvas) {
  if (!window.jsQR) return "";
  var img = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
  var code = window.jsQR(img.data, img.width, img.height, { inversionAttempts: "dontInvert" });
  // фискальный чек или QR оплаты счёта; чужие QR (реклама, сайт магазина) не трогаем
  return code && (isSufUrl(code.data) || isIpsQr(code.data)) ? code.data : "";
}
// годится ли найденный QR, чтобы заполнить форму (в QR счёта сумма может быть не указана)
function qrUsable(url) { return isIpsQr(url) ? !!decodeIpsQr(url) : !!decodeSufUrl(url); }
function findQrInVideo() {
  var v = el("scanVideo");
  if (scan.busy || !v.videoWidth || v.readyState < 2) return;
  var url = qrIn(toCanvas(v, v.videoWidth, v.videoHeight, SCAN_QR_SIDE));
  if (url && qrUsable(url)) onQr(url);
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
// снимок: сначала QR (точнее и мгновенно), иначе — распознавание текста фото
function processImage(src, w, h) {
  var done = function () { readPhoto(toCanvas(src, w, h, SCAN_PHOTO_SIDE)); };
  loadJsQr(function () {
    // QR ищем в нескольких размерах: плотный QR на большом снимке jsQR иногда не находит, а на уменьшенном — находит
    var url = "";
    SCAN_QR_SIZES.some(function (side) { url = qrIn(toCanvas(src, w, h, side)); return url && qrUsable(url); });
    if (url && qrUsable(url)) onQr(url); else done(); // QR счёта без суммы — читаем текст фото
  });
}
function readPhoto(canvas) {
  var seq = scan.seq;
  setScanBusy(true);
  stopCamera(); // пока читаем — камера не нужна (и не греет телефон)
  ocrRead(prepareForOcr(canvas), function (m) { if (seq === scan.seq) showOcrProgress(m); }).then(function (res) {
    if (seq !== scan.seq) return;
    setScanBusy(false);
    var r = parseReceiptText(res.text, res.sure);
    if (!r.amount) {
      // суммы не нашли — остаёмся на сканере, можно переснять
      toast(t("scan.noAmount"), true, TOAST_LONG_MS);
      scanRetry();
      return;
    }
    closeScan();
    applyScan(r);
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
function ocrRead(canvas, onProgress) {
  clearTimeout(ocr.idle);
  ocr.onProgress = onProgress;
  return ocrWorker().then(function (w) { return w.recognize(canvas, {}, { text: true, tsv: true }); }).then(function (res) {
    ocr.onProgress = null;
    ocrIdleLater();
    var d = (res && res.data) || {};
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
  r.merchant = "";
  var id = applyScan(r);
  call("apiScanQr", [sufUrl(url)], function (res) {
    var p = state.prefill;
    if (!p || p.scan !== id || !res || !res.merchant) return; // форму уже сохранили или заменили
    p.merchant = res.merchant;
    if (!state.categoryId) { var c = merchantCategory(res.merchant); if (c) pickCategory(c); }
    renderOpUi();
  }, function () {}); // магазин не узнали (нет связи, сайт Налоговой не ответил) — сумма и дата уже в форме
}

// ---------- в форму ----------
var scanSeqForm = 0;
// r: { amount, currencyId, merchant, at } → форма; возвращает номер скана (ответ сервера с магазином сверяет его)
function applyScan(r) {
  if (state.opMode) stopOps(); // разбор очереди уступает место чеку; сообщения остаются в очереди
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
