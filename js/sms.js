// Очередь операций от шортката и разбор СМС и уведомлений банка: сумма, валюта, магазин.

// ---------- очередь операций от шортката ----------
// Каждая операция — текст сообщения банка. Пока телефон заблокирован, шорткат копит их у себя и потом передаёт
// все сразу: #op=…&op=… (старые первыми; прежнее имя параметра sms= тоже принимаем).
// Страница держит их на телефоне ("opQueue"), пока каждую не сохранят или не пропустят; разбирают их по нажатию
// на значок очереди (см. toggleOps ниже). Закрыли страницу на середине — операции дождутся в очереди.
var OP_QUEUE_MAX = 50, OP_TEXT_MAX = 1000;
function opQueue(list) {
  if (list === undefined) {
    // очередь, оставшаяся от страниц 81–82, хранилась под прежними именами — переносим
    if (store("smsQueue") && !store("opQueue")) store("opQueue", store("smsQueue"));
    store("smsQueue", null); store("smsDone", null); store("opDone", null); // счётчик «2 из 3» до страницы 103 — больше не нужен
    try { var l = JSON.parse(store("opQueue") || "[]"); return Array.isArray(l) ? l.filter(function (s) { return typeof s === "string" && s; }) : []; }
    catch (e) { return []; }
  }
  list = list.slice(0, OP_QUEUE_MAX);
  store("opQueue", list.length ? JSON.stringify(list) : null);
  opLater(opLater().filter(function (s) { return list.indexOf(s) > -1; })); // разобранные — уже не отложенные
}
// Отложенные «Позже» операции (тексты сообщений): ушли в конец очереди и, вернувшись, предлагают «Удалить».
// Только на время разбора: вышли из очереди (или открыли страницу заново) — у каждой снова сначала «Позже».
// Порядок очереди при этом остаётся: отложенные так и стоят в конце.
var opLaterNow = [];
function opLater(list) {
  if (list === undefined) return opLaterNow.slice();
  opLaterNow = list.slice();
}
function isLater(s) { return !!s && opLater().indexOf(s) > -1; }
// одинаковый текст дважды не добавляем: у банка в каждом сообщении свой остаток, так что это повтор того же сообщения
function addOps(texts) {
  var q = opQueue();
  texts.forEach(function (s) {
    s = String(s || "").trim().slice(0, OP_TEXT_MAX);
    if (s && q.indexOf(s) < 0) q.push(s);
  });
  opQueue(q);
}
// Текст из буфера обмена (src=clip) берём в очередь, только если он похож на сообщение банка: слова из сообщений банка
// или сумма с кодом валюты («RSD 500», «12.00 EUR»). Иначе чужой текст из буфера (пароль, адрес…) надолго
// остался бы в очереди на телефоне. Раньше такой текст всё равно не заполнял форму — для неё ничего не меняется.
function clipLooksLikeBank(s) {
  s = String(s || "");
  return looksLikeBankText(s) || /\d\s?[A-Z]{3}\b|\b[A-Z]{3}\s?\d/.test(s);
}
// Разбор очереди — второстепенный: форма всегда открывается пустой, чтобы новую трату можно было ввести сразу,
// а очередь видна значком в нижней строке (opBadge). Нажали значок — разбор (state.opMode): форма заполняется
// операциями из очереди по одной. Нажали ещё раз — снова пустая форма, а операции остаются в очереди.
function toggleOps() {
  if (state.editing) return;
  if (state.opMode) stopOps();
  else if (opQueue().length) startOps();
}
function startOps() {
  state.opMode = true;
  resetForm(); // то, что успели набрать вручную, заменяется первой операцией из очереди
  clearUrl();
  state.opText = opQueue()[0] || "";
  state.opFailShown = false;
  renderOpUi();
  applyPrefill();
}
function stopOps() {
  state.opMode = false;
  opLater([]); // следующий разбор — снова сначала «Позже»
  state.opText = "";
  resetForm();
}
// после сохранения: если разбираем очередь — текущая операция разобрана, берём следующую.
// Трата, введённая вручную, очередь не трогает
function nextOp() {
  if (!state.opMode) { renderOpUi(); return; }
  var q = opQueue();
  if (q.length) { q.shift(); opQueue(q); }
  if (!q.length) state.opMode = false; // очередь разобрана — дальше обычная пустая форма
  state.opText = state.opMode ? q[0] : "";
  state.opFailShown = false;
  renderOpUi();
  if (state.opText) applyPrefill();
}
// «Позже» — как «Skip» в приложениях разбора операций: сообщение уходит в конец очереди и вернётся, когда остальные
// разобраны (число на значке не меняется). Вернувшееся отложенное на той же кнопке предлагает «Удалить»:
// на него уже было время, пора решить — внести или выбросить (дубль, пополнение, уже внесено вручную).
// В очереди одно сообщение (было или осталось) — откладывать некуда: сразу «Удалить».
function dropNow(cur) { return isLater(cur) || opQueue().length === 1; }
function skipOp() {
  if (state.editing || !state.opMode) return;
  var q = opQueue(), cur = q[0];
  if (!cur) return;
  if (dropNow(cur)) { dropOp(cur); return; }
  q.push(q.shift());
  opQueue(q);
  opLater(opLater().concat([cur]));
  showOp(q[0]);
  toast(t("op.postponed"), false, TOAST_SHORT_MS);
}
// «Удалить» — сообщение убирается из очереди, ничего не записывается; 5 секунд его можно вернуть («Отменить»)
function dropOp(cur) {
  var name = state.prefill && state.prefill.merchant || "";
  resetForm();
  clearUrl();
  nextOp();
  toast(name ? t("op.dropped", { name: name }) : t("op.droppedNone"), false, UNDO_MS, { label: t("undo"), fn: function () {
    if (state.editing) return;
    var q = opQueue();
    if (q.indexOf(cur) < 0) q.unshift(cur); else { q.splice(q.indexOf(cur), 1); q.unshift(cur); }
    opQueue(q);
    opLater(opLater().concat([cur]));
    state.opMode = true;
    showOp(cur);
  } });
}
// показать в форме операцию из очереди (то, что успели выбрать для прежней, сбрасывается)
function showOp(text) {
  resetForm();
  clearUrl();
  state.opText = text || "";
  state.opFailShown = false;
  renderOpUi();
  if (state.opText) applyPrefill();
}
// Что видно об очереди и об источнике операции — без отдельной строки над формой, чтобы форма не сдвигалась:
// магазин — мелко под суммой; во время разбора — «Позже» (у отложенной — «Удалить») рядом с «Сохранить»; сколько осталось — число на значке
// (уменьшилось — цифра въезжает снизу, значок слегка подпрыгивает: видно, что шаг сделан).
function renderOpUi() {
  var m = !state.editing && state.prefill && state.prefill.merchant || "";
  el("opSource").textContent = m;
  el("amountField").classList.toggle("has-src", !!m);
  var skip = el("skipBtn"), drop = state.opMode && dropNow(state.opText);
  skip.classList.toggle("hidden", !state.opMode || !!state.editing);
  skip.classList.toggle("drop", drop); // «Удалить» — красным, как на экране изменения
  el("skipLbl").textContent = t(drop ? "delete" : "op.later");
  el("delBtn").classList.toggle("hidden", !state.editing); // «Удалить» — только на экране «Изменение» (form.js)
  var n = opQueue().length, badge = el("opBadge"), cnt = el("opCount"), was = Number(cnt.textContent) || 0;
  cnt.textContent = n ? String(n) : "";
  if (n && n < was) { // перезапуск анимации: снять класс, дать браузеру перерисовать, поставить снова
    badge.classList.remove("tick");
    void badge.offsetWidth;
    badge.classList.add("tick");
  }
  badge.classList.toggle("hidden", !n && !state.opMode);
  badge.classList.toggle("on", state.opMode);
  badge.setAttribute("aria-pressed", state.opMode ? "true" : "false");
  badge.setAttribute("aria-label", state.opMode ? t("op.badgeStop") : t("op.badge", { n: n }));
  if (!saving) setSaving(false); // перерисовать подпись «Сохранить»
}

// ---------- разбор СМС / уведомления банка ----------
// Разбор только здесь, на странице: сервер получает готовые сумму, валюту и магазин.

// число из строки: "1 234,50", "1.234,50", "1,234.50", "-350" и т.п.
function parseNumber(raw) {
  var s = String(raw).replace(/[\s  ']/g, "");
  var lastDot = s.lastIndexOf("."), lastComma = s.lastIndexOf(",");
  if (lastDot > -1 && lastComma > -1) {
    if (lastComma > lastDot) s = s.replace(/\./g, "").replace(",", ".");
    else s = s.replace(/,/g, "");
  } else if (lastComma > -1) {
    var commas = (s.match(/,/g) || []).length;
    if (commas > 1 || s.length - lastComma - 1 === 3) s = s.replace(/,/g, "");
    else s = s.replace(",", ".");
  } else if (lastDot > -1) {
    var dots = (s.match(/\./g) || []).length;
    if (dots > 1 || s.length - lastDot - 1 === 3) s = s.replace(/\./g, "");
  }
  return Number(s);
}

// Те же правила, что normalizeMerchant_ на сервере: по этим ключам сервер присылает категории магазинов.
var MERCHANT_MAX = 100; // длина названия; сервер присылает своё значение в init (limits)
function normalizeMerchant(name) {
  return String(name || "").replace(/\s+/g, " ").trim().replace(/^[=+\-@'\s]+/, "").slice(0, MERCHANT_MAX).toUpperCase();
}

// категория, которую магазин получил в прошлый раз (только подсказка)
function merchantCategory(merchant) {
  var key = normalizeMerchant(merchant);
  return key && Object.prototype.hasOwnProperty.call(state.merchants, key) ? String(state.merchants[key]) : "";
}

function extractMerchant(t, amountText) {
  var patterns = [
    /(?:trgovac|prodajno mesto|mesto|kod|merchant|магазин|место)\s*[:\-]?\s*([^\n,;]{2,60})/i,
    /\b(?:at|u|в)\s+([A-ZА-ЯЁ0-9][^\n,;]{1,60})/
  ];
  for (var i = 0; i < patterns.length; i++) {
    var m = t.match(patterns[i]);
    if (m && m[1] && m[1].indexOf(amountText) === -1) return normalizeMerchant(m[1]);
  }
  return "";
}

// похоже ли на сообщение банка — по словам из его СМС (Placeno kart.br. … / Raspolozivo: …)
function looksLikeBankText(text) {
  return /\bpla[cć]eno\b|kart\.?\s*br|raspolo/i.test(String(text || ""));
}

// { amount, currencyId, merchant } или null. Формат банка разбирается сразу,
// общий формат («500 RSD …») — только когда известен список валют.
function parseBankText(text) {
  var t = String(text || "").replace(/ /g, " ");

  // пример (выдуманный): Placeno kart.br. 123456_0000 / MP001 PRODAVNICA BG / Beograd RS / RSD 1,234.56 / Raspolozivo: RSD 10,000.00
  var parts = t.split("/").map(function (s) { return s.trim(); }).filter(Boolean);
  if (/^plac[ae]no\b/i.test(parts[0] || "") && parts.length >= 4) {
    for (var i = 2; i < parts.length; i++) {
      if (/^raspolo/i.test(parts[i])) break;
      var am = parts[i].match(/^([A-Za-z]{3})\s*([\d.,\s]+)$/) || parts[i].match(/^([\d.,\s]+)\s*([A-Za-z]{3})$/);
      if (!am) continue;
      var codeFirst = /^[A-Za-z]/.test(am[1]);
      var value = parseNumber(codeFirst ? am[2] : am[1]);
      if (isFinite(value) && value !== 0)
        return { amount: -Math.abs(value), currencyId: (codeFirst ? am[1] : am[2]).toUpperCase(), merchant: normalizeMerchant(parts[1]) };
    }
  }
  var codes = state.currencies.map(function (c) { return String(c).replace(/[^A-Za-z]/g, ""); }).filter(Boolean);
  if (!codes.length) return null;
  var codeRe = codes.join("|");
  var num = "(\\d{1,3}(?:[ .,']\\d{3})+(?:[.,]\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?)";

  // остаток на счёте («Raspoloživo: RSD …») — никогда не сумма траты: дальше его не смотрим
  t = t.replace(/raspolo[žz]ivo[\s\S]*$/i, "");
  var amountStr = "", currencyId = "", matched = "";
  // перед суммой — начало строки или не цифра (вместо lookbehind, которого нет в старом Safari)
  var m = t.match(new RegExp("(?:^|[^\\d.,])" + num + "\\s*(" + codeRe + ")\\b", "i"));
  if (m) { amountStr = m[1]; currencyId = m[2]; matched = m[0]; }
  else {
    m = t.match(new RegExp("\\b(" + codeRe + ")\\s*" + num, "i"));
    if (m) { currencyId = m[1]; amountStr = m[2]; matched = m[0]; }
  }
  if (!m) return null;

  var amount = Math.abs(parseNumber(amountStr));
  if (!isFinite(amount) || amount === 0) return null;
  // поступления — со знаком плюс, всё остальное — расход
  if (!/(uplat|priliv|odobren|povra[ćt]|refund|\bcredited\b|зачисл|пополн|возврат|поступ)/i.test(t)) amount = -amount;
  return { amount: amount, currencyId: currencyId.toUpperCase(), merchant: extractMerchant(t, matched.trim()) };
}
