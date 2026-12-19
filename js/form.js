// Форма ввода: знак, категории, выбор валюты, сохранение, изменение операции.

// ---------- знак ----------
// знак суммы: меняется клавишей «+/−» над своей клавиатурой (keypad.js); на экране — перед числом
function setSign(s) {
  state.sign = s;
  el("amountField").classList.toggle("pos", s > 0);
  renderAmount();
  renderKbdSign();
}
function toggleSign() { setSign(-state.sign); formChanged(true); }

// ---------- индикаторы загрузки ----------
// пока справочников нет: в сетке категорий — индикатор или ошибка с кнопкой «Повторить»
function pendingBlock(cls) {
  // нет связи — о ней уже говорит значок в нижней строке, здесь только тихая пометка
  if (state.offline) return '<div class="' + cls + '"><span class="net-text">' + esc(t("form.loadWhenOnline")) + '</span></div>';
  if (state.loadError) return '<div class="' + cls + '"><span class="muted">' + esc(state.loadError) + '</span><button class="link inline" data-act="load">' + esc(t("retry")) + '</button></div>';
  return '<div class="' + cls + '"><span class="spinner sm"></span></div>';
}

// ---------- категории ----------
function splitName(name) {
  var m = String(name || "").match(/^(\S+)\s+(.+)$/);
  if (m && !/[A-Za-zА-Яа-яЁё0-9]/.test(m[1])) return { emo: m[1], label: m[2] };
  return { emo: "", label: String(name || "") };
}
function renderCategories() {
  if (!state.loaded) { el("catGrid").innerHTML = pendingBlock("pending"); updateSaveBtn(); return; }
  // пунктирные — категории, куда ушли позиции чека (items.js), с суммой на них
  // у выбранной — остаток суммы операции (syncRestSum): иначе неясно, сколько пришлось на неё
  var parts = itemsCatSums(), split = Object.keys(parts).length > 0;
  el("catGrid").innerHTML = state.categories.map(function (c, i) {
    var n = splitName(categoryLabel(c)), part = parts[c.categoryId];
    return '<button class="chip' + (sameId(c.categoryId, state.categoryId) ? " on" : part ? " part" : "") + '" data-act="userPickCategory" data-arg="' + i + '">' +
      (n.emo ? '<span class="emo">' + esc(n.emo) + '</span>' : '') +
      '<span class="name">' + esc(n.label) + '</span>' + (sameId(c.categoryId, state.categoryId) ? (split ? '<span class="part-sum rest-sum"></span>' : '') :
      part ? '<span class="part-sum">' + esc(fmtMoney(part)) + '</span>' : '') + HZ + '</button>';
  }).join("");
  syncRestSum();
  updateSaveBtn();
  scheduleFit();
}
// сумма на выбранной категории при разбивке по позициям: сумма операции минус ушедшее в другие категории.
// Сумму набирают и после — обновляется вместе с кнопкой «Сохранить» (core.js, updateSaveBtn)
function syncRestSum() {
  var s = document.querySelector("#catGrid .rest-sum");
  if (!s) return;
  var parts = itemsCatSums(), rest = amountValue();
  Object.keys(parts).forEach(function (k) { rest -= parts[k]; });
  rest = Math.round(rest * 100) / 100;
  s.textContent = rest > 0 ? fmtMoney(rest) : "";
}
function pickCategory(id) { state.categoryId = id != null && typeof id === "object" ? "" : id; renderCategories(); } // id — строка или число
function userPickCategory(i) { var c = state.categories[i]; if (!c) return; haptic(1); closeKbd(); pickCategory(c.categoryId); formChanged(true); }
// id категорий сравниваем как текст: из разных мест (таблица, магазины) он может прийти числом или строкой
function sameId(a, b) { return String(a == null ? "" : a) === String(b == null ? "" : b) && a !== "" && a != null; }
// Название категории на языке страницы: перевод из столбца en/de/sr/es листа Categories, а нет его — основное.
// Значок (эмодзи) — из основного названия, в переводе его повторять не нужно.
function categoryLabel(c) {
  var tr = c && c.names && c.names[LANG];
  if (!tr) return c ? c.categoryName : "";
  var emo = splitName(c.categoryName).emo;
  return emo && !splitName(tr).emo ? emo + " " + tr : tr;
}
function categoryName(id) {
  var c = state.categories.filter(function (x) { return sameId(x.categoryId, id); })[0];
  return c ? categoryLabel(c) : "";
}
// список валют; пока его нет — «…» и выбор недоступен
function renderCurrencies(selected) {
  var sel = el("currency");
  if (!state.currencies.length) { sel.innerHTML = '<option value="">…</option>'; sel.disabled = true; sel.classList.add("loading"); syncCurBtn(); return; }
  if (state.currencies.indexOf(selected) < 0) selected = state.currencies.indexOf("RSD") > -1 ? "RSD" : state.currencies[0];
  sel.innerHTML = state.currencies.map(function (c) {
    return '<option value="' + esc(c) + '"' + (c === selected ? " selected" : "") + ">" + esc(c) + "</option>";
  }).join("");
  sel.disabled = false;
  sel.classList.remove("loading");
  if (state.noCur) sel.value = ""; // валюта чека не нашлась — остаётся невыбранной, пока не выберут
  syncCurBtn();
}
// Валюта не выбрана (чек без валюты, scan.js): вместо кода — «Валюта», «Сохранить» ждёт выбора.
// off — снова выбрана: та же, что у последней сохранённой операции (как у новой формы).
function setNoCurrency(on) {
  state.noCur = !!on;
  if (on) el("currency").value = "";
  else if (!el("currency").value) {
    var c = store("currency");
    el("currency").value = state.currencies.indexOf(c) > -1 ? c : state.currencies.indexOf("RSD") > -1 ? "RSD" : (state.currencies[0] || "");
  }
  el("curBtn").classList.toggle("nocur", state.noCur);
  syncCurBtn();
  updateSaveBtn();
}

// ---------- выбор валюты: крупная панель вместо системного списка ----------
// флаг валюты: по ISO 4217 первые две буквы кода — код страны (RSD → RS, EUR → EU).
// Коды на X (металлы, СДР) и криптовалюты из CUR_NO_FLAG — без флага, чтобы не показать чужую страну.
var CUR_NO_FLAG = ["BTC", "ETH", "LTC", "SOL", "TON", "USDT", "USDC"];
function curFlag(c) {
  c = String(c || "").toUpperCase();
  if (!/^[A-Z]{3}$/.test(c) || c.charAt(0) === "X" || CUR_NO_FLAG.indexOf(c) > -1) return "";
  return String.fromCodePoint(0x1F1E6 + c.charCodeAt(0) - 65, 0x1F1E6 + c.charCodeAt(1) - 65);
}
function curFlagHtml(c) {
  var f = curFlag(c);
  return f ? '<span class="flag" aria-hidden="true">' + f + '</span>' : "";
}
// Значение хранится в скрытом <select id="currency"> — остальной код читает его как раньше.
function syncCurBtn() {
  var sel = el("currency"), b = el("curBtn");
  var caret = '<svg class="caret" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
  b.innerHTML = sel.disabled ? "…" : state.noCur ? '<span class="cur-ph">' + esc(t("form.curPick")) + "</span>" + caret
    : !sel.value ? "…" : curFlagHtml(sel.value) + esc(sel.value) + caret;
  b.disabled = sel.disabled;
}
function setCurrency(c) {
  if (state.currencies.indexOf(c) > -1) { el("currency").value = c; if (state.noCur) { setNoCurrency(false); return; } }
  syncCurBtn();
}
// список валют не ниже CUR_PANEL_MIN_ROWS строк, даже на низком экране; CUR_PANEL_PAD — отступы панели сверху и снизу (padding в CSS)
var CUR_PANEL_MIN_ROWS = 4, CUR_PANEL_PAD = 8;
function toggleCurPanel() {
  if (!el("curPanel").classList.contains("hidden")) { closeCurPanel(); return; }
  var f = el("amountField"), p = el("curPanel"), cur = el("currency").value;
  p.style.top = (f.offsetTop + f.offsetHeight + 6) + "px";
  // не длиннее видимой части экрана над панелью браузера: если валют много — список прокручивается
  var room = window.innerHeight - fitReserve() - (f.getBoundingClientRect().bottom + 6) - 8;
  p.style.maxHeight = Math.max(CUR_PANEL_MIN_ROWS * cssNum("--cur-row-h", 52) + CUR_PANEL_PAD, room) + "px";
  p.innerHTML = state.currencies.map(function (c, i) {
    var on = c === cur;
    return '<button role="menuitemradio" aria-checked="' + on + '" class="' + (on ? "on" : "") + '" data-act="pickCurrency" data-arg="' + i + '">' +
      '<span class="check" aria-hidden="true">' + (on ? "✓" : "") + '</span>' +
      curFlagHtml(c) + '<span class="code">' + esc(c) + '</span></button>';
  }).join("");
  p.classList.remove("hidden");
  el("curBtn").setAttribute("aria-expanded", "true");
}
function closeCurPanel() {
  el("curPanel").classList.add("hidden");
  el("curBtn").setAttribute("aria-expanded", "false");
}
function pickCurrency(i) {
  var c = state.currencies[i];
  closeCurPanel();
  if (!c || c === el("currency").value) return;
  setCurrency(c);
  el("currency").dispatchEvent(new Event("change")); // как выбор в системном списке: «пользователь поменял форму»
}
// касание вне панели и кнопки валюты — закрыть
document.addEventListener("pointerdown", function (e) {
  if (el("curPanel").classList.contains("hidden")) return;
  if (e.target.closest("#curPanel") || e.target.closest("#curBtn")) return;
  closeCurPanel();
}, true);
document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeCurPanel(); });

// ---------- форма ----------
function fillForm(d) {
  formChanged();
  setSign(Number(d.amount) > 0 ? 1 : -1);
  el("amount").value = Math.abs(Number(d.amount)) || "";
  updateClear();
  if (d.currencyId) state.wantCurrency = d.currencyId; // если валют ещё нет — выберем, когда загрузятся
  if (state.currencies.indexOf(d.currencyId) > -1) setCurrency(d.currencyId);
  pickCategory(d.categoryId || "");
  setLabel(d.label || "");
}
function resetForm() {
  setSign(-1);
  el("amount").value = "";
  updateClear();
  pickCategory("");
  setLabel("");
  if (state.noCur) setNoCurrency(false);
  itemsReset(); // позиции чека (items.js)
  state.prefill = null;
  state.wantCurrency = "";
  formChanged();
  state.touched = false;
  renderOpUi();
}
// убрать данные траты из адресной строки, чтобы обновление страницы не подставило их снова
// (операцию из очереди убирает nextOp в sms.js)
function clearUrl() {
  try { history.replaceState(history.state, "", location.pathname + location.search); } catch (e) {} // запись экрана (stats.js) сохраняем
  navOwn();
}

// крестик в поле суммы: стирает только сумму и открывает клавиатуру
function updateClear() {
  el("clearAmt").classList.toggle("hidden", !el("amount").value);
  // компьютер: камера чека — в поле суммы, пока сумма пустая (на месте крестика; на телефоне она над своей клавиатурой)
  el("scanDesk").classList.toggle("hidden", !!el("amount").value || !!state.editing);
  renderAmount();
  updateSaveBtn();
}
function clearAmount() {
  el("amount").value = "";
  updateClear();
  formChanged(true);
  openKbd();
}
el("currency").addEventListener("change", function () { state.wantCurrency = ""; formChanged(true); });

// вставка текста банка (долгое нажатие на поле суммы или ⌘V) — keypad.js, pasteAmountText

function readForm() {
  var amount = amountValue();
  // не хватает данных — тройной тик (проверка на телефоне, сразу по нажатию «Сохранить»)
  if (!amount) { toast(t("form.enterAmount"), true); openKbd(); return null; }
  if (!state.loaded) { toast(t("form.dictLoading"), true); return null; }
  if (!state.categoryId && !itemsCoverAll()) { toast(t("form.pickCategory"), true); return null; }
  if (state.noCur || !el("currency").value) { toast(t("form.pickCurrency"), true); toggleCurPanel(); return null; }
  // позиции больше суммы траты — не сохраняем, а показываем, где поправить (экран позиций, items.js)
  if (itemsOver()) { toast(t("items.overSave"), true, TOAST_LONG_MS); openItems(); return null; }
  var f = { amount: state.sign * Math.abs(amount), currencyId: el("currency").value, categoryId: state.categoryId || itemsTopCategory() };
  itemsIntoForm(f); // позиции, чек, запомненные товары
  // метка (labels.js): у новой — только если есть; при изменении — всегда, пустая убирает прежнюю
  if (state.label || state.editing) f.label = state.label;
  return f;
}

// изменить или удалить уже записанную операцию можно только со связью (очередь — только для новых)

// «Сохранено: −13 EUR · 🍽 Кафе»
function savedText(form) {
  return t("form.saved", { amount: fmtNum(form.amount) + " " + form.currencyId, cat: categoryName(form.categoryId) || form.categoryId });
}

function save() {
  var form = readForm();
  if (!form) return;
  // QR чека: магазин ещё узнаётся — сохраняем, как только он придёт (или через SCAN_LOOKUP_MS без него).
  // «Сохранить» пока крутится, повторные нажатия ничего не делают.
  var pl = !state.editing && state.prefill;
  if (pl && pl.lookup) {
    if (!pl.afterLookup) { haptic(1); setSaving(true); pl.afterLookup = function () { setSaving(false); save(); }; }
    return;
  }
  haptic(1); // «Сохранить» нажато, данные в порядке
  if (state.editing && navigator.onLine === false) { toast(t("form.noNetEdit"), "net", TOAST_LONG_MS); return; }
  Snd.save(); // касса — только когда запись правда уходит
  setSaving(true);
  if (state.editing) {
    var ed = state.editing;
    if (ed.when && ed.when !== ed.when0) form.when = ed.when; // дату меняли — сервер поставит строку на новое место
    // Как на главной форме: сразу возвращаемся в историю, операция там уже с новыми данными (приглушённо, пока сервер
    // не ответит), запрос уходит фоном и доходит, даже если форму сразу закрыть. Не получилось — операция
    // возвращается к прежнему виду и показываем причину.
    setSaving(false);
    cancelEdit();
    if (ed.op && ed.op.merchant) rememberMerchant(ed.op.merchant, form.categoryId); // поменяли категорию — магазин её запомнит
    var old = showEditLocally(ed, form);
    pendingEdits++;
    toast(savedText(form), false, TOAST_SHORT_MS);
    call("apiUpdateTransaction", [ed.row, ed.expected, form], function (res, full) {
      pendingEdits--;
      catEditDone(old);
      if (full && full.recent) freshRecent = full.recent;
      var moved = !!(res && res.moved);
      redrawWhenFree(function () {
        // строка переехала по дате: номера подгруженных старых операций сдвинулись — показываем историю заново с начала
        if (moved) { state.recent = []; hist.next = 0; hist.done = false; hist.failed = false; }
        if (freshRecent) renderHistory(withOlder(freshRecent)); else showRecent(null);
      });
    }, function (msg, kind) {
      pendingEdits--;
      if (kind === "timeout") { checkEditLater(old); return; }
      undoEditLocally(old);
      if (kind === "network") toast(t("form.noNetEditLost"), true); else toast(t("form.editFailed", { msg: msg }), true);
    }, { keepalive: true });
    return;
  }
  var p = state.prefill || {};
  form.merchant = p.merchant || "";
  rememberMerchant(form.merchant, form.categoryId);
  var scanned = !!p.scan;
  // операция из сообщения банка: запоминаем, где в нём сумма и магазин, — следующие такие разберутся точно (parse.js)
  var srcText = state.opMode ? state.opText : p.text;
  if (srcText) learnFormat(srcText, form);
  // текст банка был взят из буфера обмена — чистим буфер, чтобы следующий запуск не подставил ту же операцию.
  // Делаем сразу, пока идёт нажатие на кнопку: позже браузер запись в буфер не разрешит.
  if (p.fromClip || state.opMode && isReceiptOp(state.opText)) clearClipboard(); // и ссылку на чек из очереди
  // Мгновенное сохранение: операция сразу ложится в очередь на телефоне, форма очищается,
  // а отправка идёт в фоне. id — защита от дублей (сервер помнит его в столбце «ID»),
  // время — момент нажатия «Сохранить»: так операция из очереди получит время покупки.
  form.id = newId();
  // чек (scan.js) знает время покупки — операция ложится в тот день, а не в день ввода
  form.at = scanned && p.at ? p.at : new Date().toISOString();
  var offline = navigator.onLine === false;
  enqueue(form, offline);
  store("currency", form.currencyId);
  resetForm();
  clearUrl();
  setSaving(false);
  if (offline) { savedFlash(false); toast(t("form.savedOffline"), "net", TOAST_LONG_MS); } // без связи — жёлтое уведомление
  else savedFlash(true); // галочка на кнопке вместо «Сохранить» (core.js)
  nextOp(); // операция разобрана — в форму сразу следующая из очереди, если есть
  flushOutbox(true); // пробуем сразу, даже если значок «Нет связи» ещё виден — связь могла вернуться
}
function clearClipboard() {
  function fallback() {
    try {
      var t = document.createElement("textarea");
      t.value = " "; t.setAttribute("readonly", ""); t.style.cssText = "position:fixed;top:-100px;opacity:0";
      document.body.appendChild(t); t.select(); document.execCommand("copy"); t.remove();
    } catch (e) {}
  }
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText("").catch(fallback); return; }
  } catch (e) {}
  fallback();
}
// сервер присылает свежую историю вместе с ответом; если её нет — запрашиваем отдельно
function showRecent(full) {
  if (full && full.recent) renderHistory(withOlder(full.recent));
  else call("apiGetRecent", [], function (list) { renderHistory(withOlder(list)); });
}

// ---------- изменение ----------
function startEdit(i) { startEditOp(state.recent[i], "history"); }
// r — операция; from — откуда открыли и куда вернуться: "history" (Операции) или "cat" (операции категории, catops.js)
function startEditOp(r, from) {
  if (!r) return;
  closeKbd();
  state.savedNew = { amount: el("amount").value, sign: state.sign, categoryId: state.categoryId, currencyId: el("currency").value, label: state.label, prefill: state.prefill, touched: state.touched,
    items: state.items, prodChanges: state.prodChanges };
  // id — по нему сервер найдёт операцию, даже если строки сдвинулись; категория — для строк без id
  // when — дата и время в виде "yyyy-MM-ddTHH:mm" (белградское время, как в таблице); when0 — как было
  var when0 = r.dayKey ? r.dayKey + "T" + (r.time || "00:00") : "";
  state.editing = { row: r.row, expected: { date: r.date, amount: r.amount, currencyId: r.currencyId, categoryId: r.categoryId, id: r.id || "" },
    when0: when0, when: when0, hasTime: !!r.time, op: r, from: from };
  state.prefill = null;
  state.items = itemsForEdit(r); // позиции операции (items.js); у операций без id их нет
  state.prodChanges = {};
  fillForm({ amount: r.amount, currencyId: r.currencyId, categoryId: r.categoryId, label: r.label || "" });
  renderItemsBtn();
  renderCategories();
  renderEditWhen();
  el("navRow").classList.add("hidden"); // при изменении — только «Сохранить» (и «Удалить»); отмена — системной «назад»
  el("editBar").classList.remove("hidden");
  renderOpUi(); // при изменении операции — её магазин (если известен), без «Пропустить» и номера в очереди
  if (from === "cat") catv.listScroll = el("scroller").scrollTop; // вернёмся на то же место списка
  else state.editing.listScroll = el("scroller").scrollTop; // и в «Операциях» — тоже на то же место
  el("view-history").classList.add("hidden");
  el("view-cat").classList.add("hidden");
  el("view-add").classList.remove("hidden");
  scrollToTop();
  scheduleFit();
  navPush("edit"); // системная «назад» — отмена изменения (stats.js)
}
// Дата и время операции в шапке изменения. Подпись — «25 нояб., 12:00» по правилам языка (год — если не текущий);
// у строк, введённых в таблицу только с датой, время не показываем, пока его не выбрали.
function whenLabel(v, withTime) {
  var p = String(v).split("T"), d = p[0].split("-").map(Number);
  var s = fmtDayMonth(new Date(d[0], d[1] - 1, d[2], 12), d[0] !== new Date().getFullYear());
  return withTime ? s + ", " + p[1] : s;
}
function renderEditWhen() {
  var e = state.editing;
  el("editWhenPill").classList.toggle("hidden", !e || !e.when); // у строки без даты (текст в ячейке) менять нечего
  if (!e || !e.when) return;
  var changed = e.when !== e.when0;
  el("editWhen").textContent = whenLabel(e.when, e.hasTime || changed);
  el("editWhenPill").classList.toggle("changed", changed);
  el("editWhenInput").value = e.when;
}
el("editWhenInput").addEventListener("change", function () {
  var e = state.editing;
  if (!e) return;
  var v = el("editWhenInput").value;
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v)) e.when = v.slice(0, 16); // «Очистить» в системном окне — оставляем прежнее
  renderEditWhen();
  formChanged(true);
});
// на компьютере прозрачное поле само открывает выбор только со значка — открываем сразу; на iPhone окно открывается по нажатию
el("editWhenInput").addEventListener("click", function () {
  try { if (window.matchMedia && matchMedia("(pointer: fine)").matches && this.showPicker) this.showPicker(); } catch (x) {}
});

// операция в истории до ответа сервера: новые сумма, валюта, категория и дата, отметка pending (приглушена)
function sameOp(a, b) { return a.id ? a.id === b.id : a.row === b.row; }
// Операция сразу с новыми данными (приглушённо, «сохраняется…») — в истории и в списке категории, если она там есть.
// Возвращает прежний вид операции — для отката, если сервер не сохранит.
function showEditLocally(ed, form) {
  var key = { id: ed.expected.id, row: ed.row };
  var i = -1;
  state.recent.forEach(function (x, k) { if (i < 0 && sameOp(key, x)) i = k; });
  var old = i > -1 ? state.recent[i] : ed.op; // в истории может не быть: открыли из списка категории далёкого промежутка
  if (!old) return null;
  var r = Object.assign({}, old, { amount: form.amount, currencyId: form.currencyId, categoryId: form.categoryId,
    categoryName: categoryName(form.categoryId) || old.categoryName, label: form.label || "", pending: true });
  if (form.items !== undefined) { r.items = form.items.length ? form.items : undefined; r.receipt = form.receipt || undefined; }
  // сумма в евро: та же валюта — пересчитываем по прежнему курсу, другая — покажет сервер
  r.amountEUR = form.currencyId === old.currencyId && typeof old.amountEUR === "number" && Number(old.amount)
    ? Math.round(old.amountEUR / Number(old.amount) * form.amount * 100) / 100 : "";
  if (form.when) {
    var hm = form.when.slice(11, 16);
    r.dayKey = form.when.slice(0, 10);
    r.time = hm === "00:00" ? "" : hm;
    r.sortKey = new Date(form.when).getTime();
  }
  catReplace(old, r);
  if (i < 0) return old;
  var list = state.recent.slice();
  list[i] = r;
  if (canRedrawHistory()) renderHistory(list.sort(byDateDesc)); else state.recent = list.sort(byDateDesc);
  return old;
}
// Сервер не ответил вовремя: изменение могло и записаться. Не говорим «не сохранилось» — перечитываем историю
// с сервера и показываем, как есть на самом деле; не удалось перечитать — возвращаем прежний вид.
var EDIT_CHECK_DELAY_MS = 2000;
function checkEditLater(old) {
  toast(t("form.editUnknown"), false, TOAST_LONG_MS);
  setTimeout(function () {
    call("apiGetRecent", [], function (list) {
      catEditDone(old); // скорее всего записалось — снимаем «сохраняется…» и в списке категории
      freshRecent = list;
      redrawWhenFree(function () { renderHistory(withOlder(freshRecent)); });
    }, function () {
      undoEditLocally(old);
      toast(t("form.editCheckFailed"), true);
    });
  }, EDIT_CHECK_DELAY_MS);
}
// сервер не сохранил изменение — возвращаем операцию к прежнему виду
function undoEditLocally(old) {
  if (!old) return;
  catReplace(old, old);
  var list = state.recent.map(function (x) { return sameOp(old, x) ? old : x; }).sort(byDateDesc);
  if (canRedrawHistory()) renderHistory(list); else state.recent = list;
}

// «Удалить» на экране «Изменение»: удаляет с первого нажатия, как свайп в истории; вверху — «Удалено · Отменить»
// (deleteOp в history.js): случайное нажатие исправляется одним касанием, без лишнего вопроса перед удалением.
function deleteEdited() {
  var e = state.editing;
  if (!e) return;
  if (navigator.onLine === false) { toast(t("form.noNetDelete"), "net", TOAST_LONG_MS); return; } // остаёмся на изменении
  var op = e.op;
  cancelEdit(); // назад туда, откуда открыли (история или список категории), а там операция пропадёт, как при свайпе
  deleteOp(op, true);
}

function cancelEdit() {
  var from = state.editing && state.editing.from, y = state.editing && state.editing.listScroll || 0;
  if (itv.open) closeItems(); // экран позиций (items.js)
  closeKbd();
  closeLabels();
  state.editing = null;
  el("editBar").classList.add("hidden");
  el("navRow").classList.remove("hidden");
  // возвращаем то, что было на «Вводе» до изменения
  var s = state.savedNew;
  if (s) {
    setSign(s.sign); el("amount").value = s.amount; updateClear(); setCurrency(s.currencyId); pickCategory(s.categoryId); setLabel(s.label || "");
    state.prefill = s.prefill;
    state.touched = s.touched;
    state.items = s.items || null;
    state.prodChanges = s.prodChanges || {};
    state.savedNew = null;
    renderItemsBtn();
    renderCategories();
  } else resetForm();
  renderOpUi();
  navDropEdit(); // вышли не через «назад» — убираем запись Изменения из истории браузера
  if (from === "cat") { showTab("cat"); catResume(); el("scroller").scrollTop = catv.listScroll || 0; return; }
  if (from === "add") { showTab("add"); return; } // открыли с формы (чек к уже добавленной операции, items.js) — на форму
  showTab("history");
  // «Операции» — на то место, где их оставили (после сохранения или удаления список перерисуется, но длина
  // почти та же); на «Статистике» — сверху, как и раньше
  if (stats.pane !== "stats") el("scroller").scrollTop = y;
}
