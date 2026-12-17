// Сканирование чека: кнопка камеры слева над своей клавиатурой (на компьютере — в поле суммы).
// Экран сканера — камера на весь экран: QR сербского фискального чека ловится сам, без нажатия; нет QR —
// большая кнопка снимает чек, и текст с фото распознаёт сервер (OCR Google Drive). Можно выбрать готовое фото.
// Что нашлось — заполняет обычную форму: сумма, магазин (строка под суммой), категория по магазину, дата покупки.
// Валюты в чеке не нашлось и угадать не по чему — поле валюты пустое («Валюта»), «Сохранить» ждёт выбора.
// Разбор найденного — receipt.js.

var SCAN_QR_EVERY_MS = 250;   // как часто ищем QR в кадре камеры
var SCAN_QR_SIDE = 720;       // кадр для поиска QR уменьшаем до стольких точек по длинной стороне — быстрее
var SCAN_PHOTO_SIDE = 1600;   // фото для распознавания текста: длинная сторона (больше — дольше отправка, точнее не станет)
var SCAN_JPEG_Q = 0.82;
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
  // не загрузился — QR не ищем, но фото по-прежнему распознаётся на сервере (qrIn без jsQR ничего не находит)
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
  return code && isSufUrl(code.data) ? code.data : ""; // чужие QR (реклама, сайт магазина) не трогаем
}
function findQrInVideo() {
  var v = el("scanVideo");
  if (scan.busy || !v.videoWidth || v.readyState < 2) return;
  var url = qrIn(toCanvas(v, v.videoWidth, v.videoHeight, SCAN_QR_SIDE));
  if (url) onQr(url);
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
// снимок: сначала QR (точнее и мгновенно), иначе — текст фото на сервер
function processImage(src, w, h) {
  var done = function () { readPhoto(toCanvas(src, w, h, SCAN_PHOTO_SIDE)); };
  loadJsQr(function () {
    var url = qrIn(toCanvas(src, w, h, SCAN_PHOTO_SIDE));
    if (url) onQr(url); else done();
  });
}
function readPhoto(canvas) {
  if (navigator.onLine === false) { toast(t("scan.needNet"), "net", TOAST_LONG_MS); scanRetry(); return; }
  var b64 = canvas.toDataURL("image/jpeg", SCAN_JPEG_Q).replace(/^data:image\/jpeg;base64,/, "");
  var seq = scan.seq;
  setScanBusy(true);
  stopCamera(); // пока сервер читает — камера не нужна (и не греет телефон)
  call("apiOcr", [b64], function (res) {
    if (seq !== scan.seq) return;
    setScanBusy(false);
    var r = parseReceiptText(res && res.text);
    if (!r.amount) {
      // суммы не нашли — остаёмся на сканере, можно переснять
      toast(t("scan.noAmount"), true, TOAST_LONG_MS);
      scanRetry();
      return;
    }
    closeScan();
    applyScan(r);
  }, function (msg, kind) {
    if (seq !== scan.seq) return;
    setScanBusy(false);
    toast(kind === "network" ? t("scan.needNet") : msg, kind === "network" ? "net" : true, TOAST_LONG_MS);
    scanRetry();
  });
}
// QR фискального чека: сумма, валюта и дата — сразу из самого QR; магазин — с сайта Налоговой, когда ответит сервер
function onQr(url) {
  var r = decodeSufUrl(url);
  if (!r) return;
  haptic(2);
  closeScan();
  r.merchant = "";
  var id = applyScan(r);
  call("apiScanQr", [url], function (res) {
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
