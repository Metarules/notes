// Очередь операций от шортката (сообщения банка) и её разбор в форме по одной.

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
// или сумма с валютой («RSD 500», «12.00 EUR», «500 ₽»). Иначе чужой текст из буфера (пароль, адрес…) надолго
// остался бы в очереди на телефоне. Раньше такой текст всё равно не заполнял форму — для неё ничего не меняется.
function clipLooksLikeBank(s) {
  s = withoutLinks(s); // ссылка из буфера (например, на PDF с «uplat…» в имени) — не сообщение банка
  return looksLikeBankText(s) || /\d\s?[A-Z]{3}\b|\b[A-Z]{3}\s?\d/.test(s) || !!parseBankText(s);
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
  state.opLinkDone = ""; // ссылка на чек из очереди откроется заново (items.js)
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
  if (q.length) { markReceiptDone(q[0]); q.shift(); opQueue(q); }
  if (!q.length) state.opMode = false; // очередь разобрана — дальше обычная пустая форма
  state.opText = state.opMode ? q[0] : "";
  state.opFailShown = false;
  state.opLinkDone = "";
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
  markReceiptDone(cur); // ссылка на чек из буфера не вернётся в очередь при следующем открытии (items.js)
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
  state.opLinkDone = "";
  renderOpUi();
  if (state.opText) applyPrefill();
}
// Что видно об очереди и об источнике операции — без отдельной строки над формой, чтобы форма не сдвигалась:
// магазин — мелко под суммой; во время разбора — «Позже» (у отложенной — «Удалить») рядом с «Сохранить»; сколько осталось — число на значке
// (уменьшилось — цифра въезжает снизу, значок слегка подпрыгивает: видно, что шаг сделан).
function renderOpUi() {
  // магазин в поле суммы: у новой — из SMS; при изменении — из самой операции (если он известен)
  var m = state.editing ? (state.editing.op && state.editing.op.merchant || "") : (state.prefill && state.prefill.merchant || "");
  // QR чека: источник ещё узнаётся на сайте Налоговой (scan.js) — на его месте маленькая крутилка (текст — только для
  // экранного диктора), чтобы было видно, что надо подождать
  var look = !m && !state.editing && !!(state.prefill && state.prefill.lookup);
  if (look) el("opSource").innerHTML = '<span class="src-spin" aria-hidden="true"></span><span class="sr">' + esc(t("scan.lookup")) + "</span>";
  else el("opSource").textContent = m;
  el("amountField").classList.toggle("has-src", !!m || look);
  var skip = el("skipBtn"), drop = state.opMode && dropNow(state.opText);
  skip.classList.toggle("hidden", !state.opMode || !!state.editing);
  skip.classList.toggle("drop", drop); // «Удалить» — красным, как на экране изменения
  el("skipLbl").textContent = t(drop ? "delete" : "op.later");
  el("delBtn").classList.toggle("hidden", !state.editing); // «Удалить» — только на экране «Изменение» (form.js)
  renderItemsBtn(); // кнопка чека слева от «Сохранить» (items.js)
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

// Разбор самого сообщения — сумма, валюта, магазин — в parse.js.
