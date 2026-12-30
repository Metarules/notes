// Позиции траты: трату можно разбить на позиции — из QR фискального чека (журнал чека с сайта Налоговой,
// разбор — receipt.js, parseJournal) или вручную. У позиции своя категория; пустая (c: "") — как у траты.
// Что не разбито («Остальное») — в категории траты. Хранятся на сервере на листе «Позиции» (items.gs),
// уходят вместе с тратой: form.items, form.receipt (адрес чека), form.products (запомнить категорию товара).
//
// state.items — позиции траты в форме (новой после скана чека или изменяемой), null — нет:
//   { list: [{ n, q, u, s, c }], receipt: адрес чека или "", status: "" | "loading" | "fail",
//     total: итог чека (для «Взять сумму чека»), fromReceipt, deleted — позиции чека удаляли, changed — меняли }
// state.products — какую категорию пользователь выбирал товару (название в нижнем регистре → id категории);
// state.prodChanges — что запомнить на сервере при сохранении (название → id или "" — забыть).
//
// Экран позиций (#view-items) открывает кнопка чека слева от «Сохранить»: без позиций — «🧾+», с ними — «🧾 N».

var ITEMS_EPS = 0.005;       // суммы сравниваем с точностью до полкопейки
var ITEMS_CHIPS_ALL = 4;     // сводка по категориям: столько — все плашками, больше — три крупные и «остальные»
var ITEMS_ICONS_MAX = 4;     // значки категорий смешанной траты в истории: больше — «+N»
var itv = { open: false, sheet: null, expand: false, dlg: null, scanTarget: false };

function itemsList() { return state.items ? state.items.list : []; }
function itemsSum(list) { return Math.round((list || itemsList()).reduce(function (s, x) { return s + (Number(x.s) || 0); }, 0) * 100) / 100; }
function productKey(name) { return String(name || "").replace(/\s+/g, " ").trim().toLowerCase(); }
function productCategory(name) {
  var c = (state.products || {})[productKey(name)];
  return c && state.categories.some(function (x) { return sameId(x.categoryId, c); }) ? String(c) : "";
}
function catEmoji(id) {
  var c = state.categories.filter(function (x) { return sameId(x.categoryId, id); })[0];
  var n = splitName(c ? categoryLabel(c) : String(id || ""));
  return n.emo || (n.label ? n.label.charAt(0).toUpperCase() : "•");
}
function fmtQty(q) { return Number(q).toLocaleString(locale(), { maximumFractionDigits: 3 }); }
function fmtMoney(n) { return Number(n).toLocaleString(locale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
// подстрока позиции — только когда она что-то добавляет: вес или больше одной штуки («2 × 129,99»)
function itemSub(x) {
  var q = Number(x.q) || 1;
  if (q === 1 && x.u !== "kg") return "";
  return fmtQty(q) + (x.u === "kg" ? " " + t("items.kg") : "") + " × " + fmtMoney(x.s / q);
}

// сумма по категориям: [[categoryId, сумма]] от большей к меньшей; позиции без своей категории
// и «Остальное» (сумма траты сверх позиций) — в категории траты
function itemsSplit(list, opCat, amount) {
  var sums = {}, used = 0;
  (list || []).forEach(function (x) { var c = String(x.c || opCat); sums[c] = (sums[c] || 0) + (Number(x.s) || 0); used += Number(x.s) || 0; });
  var rest = Math.abs(Number(amount) || 0) - used;
  if (rest > ITEMS_EPS && opCat !== "") sums[String(opCat)] = (sums[String(opCat)] || 0) + rest;
  return Object.keys(sums).filter(function (c) { return sums[c] > ITEMS_EPS; })
    .map(function (c) { return [c, Math.round(sums[c] * 100) / 100]; })
    .sort(function (a, b) { return b[1] - a[1]; });
}
// операция из истории: в каких категориях её сумма (для списка категории в «Статистике», catops.js)
function opHasCategory(x, id) {
  if (String(x.categoryId) === String(id)) return true;
  return (x.items || []).some(function (it) { return it.c && String(it.c) === String(id); });
}
// подпись категории в истории: у смешанной траты — значки категорий по убыванию суммы, больше ITEMS_ICONS_MAX — «+N»
function opCategoryHtml(r, name) {
  var split = r.items && r.items.length ? itemsSplit(r.items, String(r.categoryId), r.amount) : [];
  var mark = r.items && r.items.length ? RECEIPT_MARK : "";
  if (split.length < 2) return esc(name) + mark;
  var shown = split.slice(0, split.length > ITEMS_ICONS_MAX ? ITEMS_ICONS_MAX - 1 : ITEMS_ICONS_MAX);
  var more = split.length - shown.length;
  return '<span class="mix" title="' + esc(split.map(function (p) { return categoryName(p[0]); }).join(", ")) + '">' +
    shown.map(function (p) { return '<span class="mix-ico">' + esc(catEmoji(p[0])) + '</span>'; }).join("") +
    (more ? '<span class="mix-more">+' + more + '</span>' : '') + '</span>' + mark;
}
var RECEIPT_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6M9 16h3"/></svg>';
var RECEIPT_MARK = '<span class="rcpt-mark">' + RECEIPT_SVG + '</span>';
var TRASH_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>';
var WARN_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18v.01"/></svg>';
var RETRY_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.3-5.7"/><path d="M20 4v5h-5"/></svg>';
var PLUS_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
var CAM_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.5"/></svg>';
var LINK_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>';

// ---------- позиции в форме ----------
// изменение операции: позиции — её (копия), у трат без id позиций быть не может (сервер их не найдёт)
function itemsForEdit(op) {
  if (!op || !op.id) return null;
  var raw = (op.items || []).map(function (x) { return { n: x.n, q: Number(x.q) || 1, u: x.u || "", s: Number(x.s) || 0, c: x.c || "" }; });
  var list = mergeItems(raw); // сохранённые раньше одинаковые позиции — тоже одной строкой (сохранятся так при «Сохранить»)
  // чек есть, а позиций нет — значит, они не загрузились: экран позиций предложит повторить
  return { list: list, receipt: op.receipt || "", status: op.receipt && !list.length ? "fail" : "", total: 0,
    fromReceipt: !!op.receipt && list.length > 0, deleted: false, changed: list.length < raw.length };
}
// позиции из журнала чека: категория — запомненная для товара, иначе как у траты
function itemsFromJournal(journal) {
  var p = parseJournal(journal);
  return { list: p.items.map(function (x) { return { n: x.n, q: x.q, u: x.u, s: x.s, c: productCategory(x.n) }; }), total: p.total };
}
// поля формы для сервера (form.js, readForm): позиции, чек и товары. Новая трата — если позиции или чек есть,
// изменение — только если их меняли (иначе сервер позиции не трогает)
function itemsIntoForm(f) {
  var it = state.items;
  if (it && (state.editing ? it.changed : (it.list.length || it.receipt))) {
    f.items = it.list.map(function (x) { return { n: x.n, q: x.q, u: x.u, s: x.s, c: x.c || "" }; });
    f.receipt = it.receipt || "";
  }
  var pc = state.prodChanges || {};
  if (Object.keys(pc).length) f.products = pc;
}
// позиции больше траты — «Сохранить» не сохраняет, а открывает экран позиций
// не разбитый по позициям остаток суммы операции — новая позиция по умолчанию на него (чаще всего так и есть)
function itemsRest() { return Math.round((amountValue() - itemsSum()) * 100) / 100; }
function itemsOver() { return itemsList().length && itemsSum() > amountValue() + ITEMS_EPS ? Math.round((itemsSum() - amountValue()) * 100) / 100 : 0; }
function itemsReset() { state.items = null; state.prodChanges = {}; itv.expand = false; renderItemsBtn(); renderCategories(); } // и пунктирные плитки категорий

// категории, куда ушли позиции (не выбранная): пунктирная плитка с суммой (form.js, renderCategories)
function itemsCatSums() {
  var out = {};
  itemsList().forEach(function (x) { if (x.c && !sameId(x.c, state.categoryId)) out[x.c] = (out[x.c] || 0) + (Number(x.s) || 0); });
  return out;
}

// кнопка чека слева от «Сохранить»: новая трата — только после скана чека; изменение — у трат с id.
// «Удалить» при изменении — значком корзины той же ширины
function renderItemsBtn() {
  var b = el("itemsBtn");
  if (!b) return;
  var it = state.items, show = !!it;
  b.classList.toggle("hidden", !show);
  b.classList.remove("empty", "warn", "busy");
  if (!show) return;
  var n = it.list.length;
  if (it.status === "loading") { b.classList.add("busy"); b.innerHTML = RECEIPT_SVG + '<span class="it-spin"></span>'; b.setAttribute("aria-label", t("items.loading")); }
  else if (it.status === "fail" && !n) { b.classList.add("warn"); b.innerHTML = RECEIPT_SVG + '<span class="it-bang">!</span>'; b.setAttribute("aria-label", t("items.failTitle")); }
  else if (n) { b.innerHTML = RECEIPT_SVG + '<span class="it-n">' + n + '</span>'; b.setAttribute("aria-label", tn("items.count", n)); }
  else { b.classList.add("empty"); b.innerHTML = RECEIPT_SVG + '<span class="it-plus">' + PLUS_SVG + '</span>'; b.setAttribute("aria-label", t("items.addAria")); }
  armHaptics();
}

// ---------- экран позиций ----------
function openItems() {
  if (!state.items) { if (!state.editing) return; state.items = itemsForEdit(state.editing.op); if (!state.items) return; }
  closeKbd();
  closeCurPanel();
  itv.open = true;
  el("view-add").classList.add("hidden");
  el("editBar").classList.add("hidden");
  el("view-items").classList.remove("hidden");
  renderItems();
  scrollToTop();
  navPush("items");
}
// «Сохранить» на экране позиций: закрываем его (и его запись в истории браузера) и сохраняем, как с формы
function itemsSave() {
  if (!itv.open || !formReady()) return;
  closeItems();
  if (navState() !== "items") { save(); return; }
  // сначала убираем запись экрана позиций, потом сохраняем: иначе save() не увидит под ней Изменение и не уберёт его запись
  nav.skip++;
  window.addEventListener("popstate", function after() { window.removeEventListener("popstate", after); setTimeout(save, 0); });
  history.back();
}
// назад с экрана позиций (системной «назад», stats.js) — на форму
function closeItems() {
  if (!itv.open) return;
  itv.open = false;
  closeItemSheet();
  itemsDlgClose();
  el("view-items").classList.add("hidden");
  el("view-add").classList.remove("hidden");
  if (state.editing) el("editBar").classList.remove("hidden");
  renderCategories();
  renderItemsBtn();
  scrollToTop();
  scheduleFit();
}
function itemsHeader() {
  var e = state.editing, p = state.prefill || {}, op = e && e.op;
  var shop = (op && op.merchant) || p.merchant || "";
  var when = "";
  if (op && op.dayKey) when = whenLabel(op.dayKey + "T" + (op.time || "00:00"), !!op.time);
  else if (p.at) { var d = new Date(p.at); if (isFinite(d)) when = fmtDayMonth(d) + ", " + ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2); }
  var cur = el("currency").value || "";
  var sub = [when, fmtMoney(amountValue()) + (cur ? " " + cur : "")].filter(Boolean).join(" · ");
  return { title: shop || t("items.title"), sub: sub };
}
function renderItems() {
  if (!itv.open || !state.items) return;
  var it = state.items, list = it.list, cur = el("currency").value || "", amount = amountValue();
  var h = itemsHeader(), html = "";
  var canScan = it.status !== "loading";
  // чек налоговой открывается на suf.purs.gov.rs ещё 10 лет — ссылка, только если адрес правда оттуда
  var rcpt = /^https:\/\/suf\.purs\.gov\.rs\//i.test(sufUrl(it.receipt)) ? sufUrl(it.receipt) : "";
  html += '<div class="it-head"><div class="ttl">' + esc(h.title) + '</div><div class="sub">' + esc(h.sub) + '</div>' +
    (rcpt ? '<a class="it-rlink" href="' + esc(rcpt) + '" target="_blank" rel="noopener noreferrer">' + RECEIPT_SVG + esc(t("items.openReceipt")) + '</a>' : '') +
    (list.length && canScan ? '<button class="it-cam" data-act="itemsScan" aria-label="' + esc(t("items.scanQr")) + '">' + CAM_SVG + '</button>' : '') + '</div>';
  var sum = itemsSum(), over = list.length && sum > amount + ITEMS_EPS;
  if (!list.length) {
    if (it.status === "loading") html += '<div class="card it-empty"><span class="spinner sm"></span><div class="it-etext">' + esc(t("items.loading")) + '</div></div>';
    else if (it.status === "fail") html += '<div class="card it-empty"><div class="it-eico warn">' + WARN_SVG + '</div>' +
      '<div class="it-etitle">' + esc(t("items.failTitle")) + '</div><div class="it-etext">' + esc(t("items.failText")) + '</div>' +
      '<button class="btn" data-act="itemsRetry">' + RETRY_SVG + esc(t("retry")) + '</button>' +
      '<button class="btn sec" data-act="itemsAdd">' + PLUS_SVG + esc(t("items.addManual")) + '</button></div>';
    else html += '<div class="card it-empty"><div class="it-eico">' + RECEIPT_SVG + '</div>' +
      '<div class="it-etext big">' + esc(t("items.emptyText")) + '</div>' +
      '<button class="btn" data-act="itemsScan">' + CAM_SVG + esc(t("items.scanQr")) + '</button>' +
      '<button class="btn sec" data-act="itemsAdd">' + PLUS_SVG + esc(t("items.addManual")) + '</button>' +
      // ссылка на чек — сразу полем: вставили (долгое нажатие → Paste) — чек загружается сам, без кнопок
      '<label class="it-link">' + LINK_SVG + '<input id="itLink" type="url" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="go" placeholder="' + esc(t("items.linkPh")) + '"></label>' +
      '<div id="itLinkMsg" class="it-linkmsg" aria-live="polite"></div></div>';
    el("itBody").innerHTML = html;
    return;
  }
  // плашки над списком: загрузка или ошибка чека поверх позиций; позиции больше траты; сумма чека не та, что у траты
  if (it.status === "loading") html += '<div class="it-bar"><span class="spinner sm"></span><span class="txt">' + esc(t("items.loading")) + '</span></div>';
  else if (it.status === "fail") html += '<div class="it-bar warn" role="alert"><span class="ico">' + WARN_SVG + '</span><span class="txt">' + esc(t("items.failBar")) +
    '</span><button class="btn" data-act="itemsRetry">' + RETRY_SVG + esc(t("retry")) + '</button></div>';
  if (over) html += '<div class="it-bar over" role="alert"><span class="txt">' + esc(t("items.over", { sum: fmtMoney(sum - amount) })) +
    '</span><button class="btn" data-act="itemsMakeOver">' + esc(t("items.makeOver", { sum: fmtMoney(sum) })) + '</button></div>';
  else if (it.total && Math.abs(it.total - amount) >= 0.01) html += '<div class="it-cap"><span>' + esc(t("items.opHas", { sum: fmtMoney(amount) })) +
    '</span><button data-act="itemsTakeTotal">' + esc(t("items.takeTotal", { sum: fmtMoney(it.total) })) + '</button></div>';
  html += itemsChips(list, amount);
  // список: категория траты, позиции, «Остальное», «Добавить позицию»
  var opCat = state.categoryId;
  html += '<div class="daygroup it-list">' +
    '<button class="it-static it-opcat" data-act="itemsOpCat"><span class="lbl">' + esc(t("items.opCat")) + '</span>' +
    '<span class="val">' + esc(opCat ? categoryName(opCat) : t("form.pickCategory")) + '</span><span class="chev" aria-hidden="true">›</span></button>';
  list.forEach(function (x, i) {
    var own = !!x.c, sub = itemSub(x);
    html += '<div class="row it-row" data-i="' + i + '"><button class="swipe-del">' + esc(t("delete")) + '</button>' +
      '<div class="card tx"><span class="it-ico' + (own ? " own" : "") + '" role="button" aria-label="' + esc(t("items.category") + ": " + categoryName(x.c || opCat)) + '">' + esc(catEmoji(x.c || opCat)) + '</span>' +
      '<div class="tx-main"><div class="it-name">' + esc(x.n) + '</div>' + (sub ? '<div class="tx-sub">' + esc(sub) + '</div>' : '') + '</div>' +
      '<div class="it-sum">' + esc(fmtMoney(x.s)) + '</div></div></div>';
  });
  var rest = Math.round((amount - sum) * 100) / 100;
  if (rest >= 0.01) {
    var why = it.fromReceipt && it.receipt ? (it.deleted ? "items.restDeleted" : "items.restDiff") : "items.restManual";
    html += '<div class="it-static it-rest"><span class="it-ico">' + esc(catEmoji(opCat)) + '</span><div class="tx-main"><div class="it-name rest">' + esc(t("items.rest")) + '</div>' +
      '<div class="tx-sub">' + esc(t(why)) + '</div></div><div class="it-sum">' + esc(fmtMoney(rest)) + '</div></div>';
  }
  html += '<button class="it-static it-add" data-act="itemsAdd">' + PLUS_SVG + '<span>' + esc(t("items.addRow")) + '</span></button></div>';
  // сохранить операцию прямо отсюда, не возвращаясь на форму (как «Сохранить» на ней: та же проверка готовности)
  html += '<div class="save-row it-save"><button class="btn" data-act="itemsSave"' + (formReady() ? '' : ' disabled') + '>' + esc(t("save")) + '</button></div>';
  el("itBody").innerHTML = html;
}
// сводка по категориям: до ITEMS_CHIPS_ALL — все; больше — три крупные и плашка «остальные» (значки и сумма), касание раскрывает
function itemsChips(list, amount) {
  var split = itemsSplit(list, state.categoryId || "", amount);
  if (split.length < 2) return "";
  var chip = function (p) { return '<span class="it-chip">' + esc(catEmoji(p[0])) + ' ' + esc(fmtMoney(p[1])) + '</span>'; };
  var html = '<div class="it-chips">';
  if (split.length <= ITEMS_CHIPS_ALL || itv.expand) html += split.map(chip).join("");
  else {
    var rest = split.slice(3), s = rest.reduce(function (a, p) { return a + p[1]; }, 0);
    html += split.slice(0, 3).map(chip).join("") + '<button class="it-chip more" data-act="itemsExpand" aria-label="' + esc(t("items.others")) + '">' +
      rest.map(function (p) { return esc(catEmoji(p[0])); }).join("") + ' ' + esc(fmtMoney(s)) + '</button>';
  }
  return html + '</div>';
}
function itemsExpand() { itv.expand = true; renderItems(); }
function itemsChanged() { state.items.changed = true; formChanged(true); renderItems(); updateSaveBtn(); }

// «Сделать трату N»: позиции больше траты — сумма траты становится суммой позиций; «Взять сумму чека» — итог чека
function setFormAmount(n) {
  el("amount").value = (Math.round(Math.abs(n) * 100) / 100).toFixed(2);
  updateClear();
  formChanged(true);
  renderItems();
}
function itemsMakeOver() { setFormAmount(itemsSum()); }
function itemsTakeTotal() { if (state.items && state.items.total) setFormAmount(state.items.total); }

// касание позиции — изменить (шторка), касание значка — категория, свайп влево — «Удалить»
bindSwipe(el("itBody"), function (row, e) {
  var i = Number(row.getAttribute("data-i"));
  if (!state.items || !state.items.list[i]) return;
  if (e.target.closest(".swipe-del")) { haptic(1); Snd.tap(); itemsDelete(i); return; }
  if (swipe.openRow) { closeOpenRow(); return; }
  Snd.tap();
  openItemSheet(e.target.closest(".it-ico") ? "cat" : "edit", i);
});
// удалить позицию: сразу, вверху — «Позиция удалена · Отменить»
function itemsDelete(i) {
  var it = state.items, x = it.list[i];
  if (!x) return;
  swipe.openRow = null;
  it.list.splice(i, 1);
  if (it.fromReceipt) it.deleted = true;
  itemsChanged();
  toast(t("items.deleted"), false, UNDO_MS, { label: t("undo"), fn: function () {
    if (state.items !== it) return;
    it.list.splice(Math.min(i, it.list.length), 0, x);
    itemsChanged();
  } });
}

// ---------- шторка позиции ----------
// mode: "cat" — категория позиции, "op" — категория траты, "edit" — изменить позицию, "add" — новая позиция
function openItemSheet(mode, i) {
  var it = state.items, x = mode === "edit" || mode === "cat" ? it.list[i] : null;
  itv.sheet = { mode: mode, i: i, c: mode === "op" ? state.categoryId : x ? (x.c || "") : "" };
  el("itPanel").innerHTML = ""; // набранное переносим только между перерисовками одной шторки, не из прошлой позиции
  renderItemSheet();
  el("itPanel").scrollTop = 0; // шторка одна на все случаи — не открываться прокрученной с прошлого раза
  el("itSheet").classList.remove("hidden");
  el("itSheet").setAttribute("aria-hidden", "false");
  if (mode === "add") setTimeout(function () { var n = el("itName"); if (n) n.focus(); }, 50);
}
function renderItemSheet() {
  var s = itv.sheet, it = state.items, x = s.i != null ? it.list[s.i] : null, cur = el("currency").value || "";
  var html = '<div class="lbl-grab" aria-hidden="true"></div>';
  if (s.mode === "cat" || s.mode === "op") {
    html += '<div class="it-shead"><div class="ttl">' + esc(s.mode === "op" ? t("items.opCat") : x.n) + '</div>' +
      (x ? '<div class="sub">' + esc(fmtMoney(x.s) + (cur ? " " + cur : "")) + '</div>' : '') + '</div>';
  } else {
    html += '<div class="it-shead"><div class="ttl">' + esc(t(s.mode === "add" ? "items.newItem" : "items.item")) + '</div></div>' +
      // непонятное название из чека («KAF.BEZ.200G») — посмотреть картинки в Google; название уходит туда только по нажатию
      (s.mode === "edit" ? '<div class="it-frow"><label class="it-flabel" for="itName">' + esc(t("items.name")) + '</label>' +
        '<button class="it-google" data-act="itGoogle">' + SEARCH_SVG + esc(t("items.google")) + '</button></div>' :
        '<label class="it-flabel" for="itName">' + esc(t("items.name")) + '</label>') +
      '<input id="itName" class="it-field" type="text" maxlength="120" autocomplete="off" enterkeyhint="next" value="' + esc(x ? x.n : "") + '">' +
      '<label class="it-flabel" for="itSum">' + esc(t("items.sum", { cur: cur })) + '</label>' +
      '<input id="itSum" class="it-field" type="text" inputmode="decimal" autocomplete="off" enterkeyhint="done" value="' + esc(x ? fmtMoney(x.s) : itemsRest() > 0 ? fmtMoney(itemsRest()) : "") + '">' +
      '<div class="it-flabel">' + esc(t("items.category")) + '</div>';
  }
  // «Как у траты» — у позиции (у траты своей «как у траты» нет)
  if (s.mode !== "op" && state.categoryId) html += '<button class="it-asop' + (!s.c ? " on" : "") + '" data-act="itSheetPick" data-arg="">' +
    '<span class="emo">' + esc(catEmoji(state.categoryId)) + '</span>' + esc(t("items.asOp", { cat: splitName(categoryName(state.categoryId)).label })) + '</button>';
  // компактная сетка (значок слева от названия): с полями и кнопками шторка помещается на экран без прокрутки
  html += '<div class="grid compact it-grid">' + state.categories.map(function (c, k) {
    var n = splitName(categoryLabel(c)), on = s.c !== "" && sameId(c.categoryId, s.c);
    return '<button class="chip' + (on ? " on" : "") + '" data-act="itSheetPick" data-arg="' + k + '">' + (n.emo ? '<span class="emo">' + esc(n.emo) + '</span>' : '') +
      '<span class="name">' + esc(n.label) + '</span></button>';
  }).join("") + '</div>';
  if (s.mode === "edit") html += '<div class="save-row it-sbtns"><button class="btn del-btn sq" data-act="itSheetDelete" aria-label="' + esc(t("delete")) + '">' + TRASH_SVG + '</button>' +
    '<button class="btn" data-act="itSheetDone">' + esc(t("kbd.done")) + '</button></div>';
  if (s.mode === "add") html += '<div class="save-row it-sbtns"><button class="btn" data-act="itSheetDone">' + esc(t("items.addBtn")) + '</button></div>';
  // значения полей переживают перерисовку (выбрали категорию, а название уже набрано)
  var nm = el("itName"), sm = el("itSum"), keep = nm ? { n: nm.value, s: sm.value } : null;
  el("itPanel").innerHTML = html;
  if (keep && el("itName")) { el("itName").value = keep.n; el("itSum").value = keep.s; }
}
function closeItemSheet() {
  if (!itv.sheet) return;
  itv.sheet = null;
  var a = document.activeElement;
  if (a && a.blur && el("itPanel").contains(a)) a.blur();
  el("itPanel").style.transform = "";
  el("itSheet").classList.add("hidden");
  el("itSheet").setAttribute("aria-hidden", "true");
}
// выбрали категорию в шторке: "" — как у траты, иначе номер категории
function itSheetPick(a) {
  var s = itv.sheet;
  if (!s) return;
  var c = a === "" || a == null ? "" : state.categories[Number(a)] ? String(state.categories[Number(a)].categoryId) : "";
  haptic(1);
  if (s.mode === "op") { closeItemSheet(); if (c) { pickCategory(c); formChanged(true); renderItems(); } return; }
  s.c = c;
  if (s.mode === "cat") {
    var x = state.items.list[s.i];
    closeItemSheet();
    if (x && String(x.c || "") !== c) { x.c = c; rememberProduct(x.n, c); itemsChanged(); }
    return;
  }
  renderItemSheet();
}
// категорию товара выбрали сами — товар запомнит её и в следующих чеках получит сам ("" — забыть)
function rememberProduct(name, c) {
  var k = productKey(name);
  if (!k) return;
  state.products = Object.assign({}, state.products || {});
  if (c) state.products[k] = c; else delete state.products[k];
  state.prodChanges = state.prodChanges || {};
  state.prodChanges[name] = c || "";
  cacheInit({ products: state.products });
}
function itSheetDone() {
  var s = itv.sheet, it = state.items;
  if (!s || (s.mode !== "edit" && s.mode !== "add")) return;
  var name = el("itName").value.replace(/\s+/g, " ").trim(), sum = parseNumber(String(el("itSum").value).trim());
  if (!name) { toast(t("items.needName"), true); el("itName").focus(); return; }
  if (!(isFinite(sum) && sum > 0)) { toast(t("items.needSum"), true); el("itSum").focus(); return; }
  sum = Math.round(sum * 100) / 100;
  if (s.mode === "add") {
    it.list.push({ n: name, q: 1, u: "", s: sum, c: s.c });
    if (s.c) rememberProduct(name, s.c);
  } else {
    var x = it.list[s.i];
    if (!x) { closeItemSheet(); return; }
    if (x.s !== sum) { x.q = 1; x.u = ""; } // сумму поправили — прежнее «2 × 129,99» уже не про неё
    var catChanged = String(x.c || "") !== s.c;
    x.n = name; x.s = sum; x.c = s.c;
    if (catChanged) rememberProduct(name, s.c);
  }
  haptic(1);
  closeItemSheet();
  itemsChanged();
}
var SEARCH_SVG = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M21 21l-5-5"/></svg>';
// поиск картинок Google по названию (как оно сейчас набрано в поле) — в новой вкладке; открываем в обработчике
// нажатия, иначе iOS не даст открыть окно
function itGoogle() {
  var n = el("itName"), q = n ? n.value.trim() : "";
  if (!q) return;
  window.open("https://www.google.com/search?udm=2&q=" + encodeURIComponent(q), "_blank", "noopener");
}
function itSheetDelete() { var s = itv.sheet; if (!s) return; closeItemSheet(); itemsDelete(s.i); }
function itemsAdd() { openItemSheet("add"); }
function itemsOpCat() { openItemSheet("op"); }
el("itSheet").addEventListener("click", function (e) { if (e.target.id === "itShade") closeItemSheet(); });
bindSheetSwipe(el("itPanel"), closeItemSheet, function () { var a = document.activeElement; if (a && a.blur && el("itPanel").contains(a)) a.blur(); });
document.addEventListener("keydown", function (e) {
  if (!itv.sheet) return;
  if (e.key === "Escape") closeItemSheet();
  else if (e.key === "Enter" && e.target && e.target.id === "itName") { e.preventDefault(); el("itSum").focus(); }
  else if (e.key === "Enter" && e.target && e.target.id === "itSum") { e.preventDefault(); itSheetDone(); }
});

// ---------- позиции из чека ----------
// камера на экране позиций — ловит только QR фискального чека (scan.js, scan.target)
function itemsScan() { itv.scanTarget = true; openScan(); }
// поле ссылки на чек в пустом экране позиций: ссылку проверяем сразу, как только она появилась
function itemsLinkMsg(html, err) { var m = el("itLinkMsg"); if (m) { m.innerHTML = html; m.classList.toggle("err", !!err); } }
function itemsLinkTyped(inp, pasted) {
  var s = inp.value.trim();
  if (!s) { itemsLinkMsg(""); return; }
  var suf = s.split(/\s+/).filter(isSufUrl)[0];
  // набирают руками — ждём «Ввод» (или ухода из поля), чтобы не открывать недописанную ссылку
  if (!pasted && (suf || receiptLinkOf(s))) { itemsLinkMsg(""); return; }
  if (suf && decodeSufUrl(suf)) { inp.blur(); itemsLoadReceipt(sufUrl(suf)); return; }
  var link = receiptLinkOf(s);
  if (link) {
    inp.blur();
    inp.disabled = true;
    itemsLinkMsg('<span class="it-spin"></span>' + esc(t("items.linkOpening")));
    call("apiReceiptLink", [link], function (res) {
      var url = res && res.url;
      if (url && decodeSufUrl(url)) { itemsLoadReceipt(sufUrl(url)); return; }
      inp.disabled = false;
      itemsLinkMsg(esc(t("items.linkFail")), true);
    }, function (msg, kind) {
      inp.disabled = false;
      itemsLinkMsg(esc(kind === "network" ? t("err.network") : t("items.linkFail")), true);
    });
    return;
  }
  // вставили не то (или набрали явно не ссылку) — сразу говорим; пока печатают начало ссылки — молчим
  if (pasted || /\s/.test(s) || !/^h(t(t(p(s(:(\/(\/)?)?)?)?)?)?)?/i.test(s)) itemsLinkMsg(esc(t("items.notLink")), true);
  else itemsLinkMsg("");
}
el("itBody").addEventListener("input", function (e) {
  if (e.target.id === "itLink") itemsLinkTyped(e.target, e.inputType === "insertFromPaste" || e.inputType === "insertReplacementText");
});
el("itBody").addEventListener("change", function (e) { if (e.target.id === "itLink" && !e.target.disabled) itemsLinkTyped(e.target, true); });
el("itBody").addEventListener("keydown", function (e) {
  if (e.target.id === "itLink" && e.key === "Enter") { e.preventDefault(); itemsLinkTyped(e.target, true); }
});
function itemsPasted(s) {
  var url = String(s || "").trim().split(/\s+/).filter(isSufUrl)[0] || "";
  if (url && decodeSufUrl(url)) { itemsLoadReceipt(sufUrl(url)); return; }
  var link = receiptLinkOf(s);
  if (link) { resolveReceiptLink(link, itemsLoadReceipt); return; }
  toast(t("items.pasteNone"), false, TOAST_LONG_MS);
}
// Ссылка на электронный чек магазина (Maxi присылает PDF «digitalni račun»): одна ссылка https без пробелов.
// Сервер открывает документ и находит в нём ссылку на тот же чек на сайте Налоговой (apiReceiptLink).
function receiptLinkOf(text) {
  var s = String(text || "").trim();
  return /^https:\/\/[^\s\/]+\/\S+$/.test(s) && s.length <= 600 && !isSufUrl(s) ? s : "";
}
function resolveReceiptLink(link, onSuf) {
  toast(t("items.linkOpening"), false, TOAST_LONG_MS);
  call("apiReceiptLink", [link], function (res) {
    var url = res && res.url;
    hideToast();
    if (!url || !decodeSufUrl(url)) { toast(t("items.linkFail"), true, TOAST_LONG_MS); return; }
    onSuf(sufUrl(url));
  }, function (msg, kind) {
    toast(kind === "network" ? t("err.network") : t("items.linkFail"), kind === "network" ? "net" : true, TOAST_LONG_MS);
  });
}
// на компьютере — ⌘V / Ctrl+V прямо на экране позиций
document.addEventListener("paste", function (e) {
  if (!itv.open || itv.sheet) return;
  var cd = e.clipboardData || window.clipboardData, f = cd && cd.files && cd.files[0];
  // картинка чека (в том числе вставленная в поле ссылки) — ищем на ней QR фискального чека
  if (f && /^image\//.test(f.type)) { e.preventDefault(); itv.scanTarget = true; scanBlob(f); return; }
  if (e.target && e.target.id === "itLink") return;
  var s = cd.getData("text") || "";
  if (isSufUrl(s.trim()) || receiptLinkOf(s)) { e.preventDefault(); itemsPasted(s); }
});
function itemsRetry() { var it = state.items; if (it && it.receipt) itemsLoadReceipt(it.receipt); }
// QR или ссылка чека на экране позиций: загрузить позиции; ручные позиции — сначала спросить, заменить ли их
// позиции из текста фото или скриншота (без QR): как чек — с вопросом «Заменить?», если позиции уже были
function itemsFromPhoto(list, r) {
  var it = state.items;
  if (!it) return;
  var got = list.map(function (x) { return { n: x.n, q: x.q, u: x.u, s: x.s, c: productCategory(x.n) }; });
  var apply = function () {
    it.list = got; it.fromReceipt = true; it.deleted = false; it.status = "";
    if (!it.total) it.total = Math.abs(Number(r && r.amount)) || 0;
    itemsChanged();
    renderItemsBtn();
  };
  if (it.list.length) itemsConfirm(it.list.length, got.length, r && r.merchant || "", apply, function () {}); else apply();
}
function itemsLoadReceipt(url) {
  var it = state.items;
  if (!it || it.status === "loading") return;
  it.status = "loading";
  renderItems();
  renderItemsBtn();
  call("apiScanQr", [url], function (res) {
    if (state.items !== it) return;
    var got = itemsFromJournal(res && res.journal);
    if (!got.list.length) { it.status = "fail"; it.receipt = url; it.changed = true; renderItems(); renderItemsBtn(); return; }
    var apply = function () {
      it.list = got.list; it.total = got.total; it.receipt = url; it.fromReceipt = true; it.deleted = false; it.status = "";
      if (res && res.merchant && state.prefill && !state.editing && !state.prefill.merchant) state.prefill.merchant = res.merchant;
      itemsChanged();
      renderItemsBtn();
    };
    if (it.list.length) itemsConfirm(it.list.length, got.list.length, res && res.merchant || "", apply, function () { it.status = ""; renderItems(); renderItemsBtn(); });
    else apply();
  }, function () {
    if (state.items !== it) return;
    it.status = "fail"; it.receipt = url; it.changed = true;
    renderItems();
    renderItemsBtn();
  });
}
// «Заменить позиции чеком?» — свой диалог (системные alert/confirm останавливают страницу)
function itemsConfirm(nOld, nNew, shop, yes, no) {
  itv.dlg = { yes: yes, no: no };
  el("itDlgTitle").textContent = t("items.replaceTitle");
  el("itDlgText").textContent = t("items.replaceText", { old: tn("items.nManual", nOld), now: tn("items.nReceipt", nNew) + (shop ? " " + shop : "") });
  el("itDlg").classList.remove("hidden");
}
function itemsDlgClose() { el("itDlg").classList.add("hidden"); var d = itv.dlg; itv.dlg = null; return d; }
function itDlgYes() { var d = itemsDlgClose(); if (d) d.yes(); }
function itDlgNo() { var d = itemsDlgClose(); if (d) d.no(); }

// ---------- новая трата по QR чека (scan.js) ----------
// пока сервер узнаёт магазин, он приносит и журнал чека — позиции из него
function itemsStartScan(url) { state.items = { list: [], receipt: url, status: "loading", total: 0, fromReceipt: false, deleted: false, changed: true }; renderItemsBtn(); }
function itemsGotJournal(journal, ok) {
  var it = state.items;
  if (!it || it.status !== "loading") return;
  var got = ok ? itemsFromJournal(journal) : { list: [], total: 0 };
  it.list = got.list; it.total = got.total; it.fromReceipt = got.list.length > 0;
  it.status = got.list.length ? "" : "fail";
  renderItemsBtn();
  renderCategories();
  renderItems();
}

// ---------- чек к уже добавленной операции ----------
// После скана QR (или ссылки) на форме ищем в загруженной истории операции с той же суммой и валютой, без позиций,
// не дальше MATCH_DAYS дней от даты чека; до MATCH_MAX — ближайшие по дате. Нашлись — шторка «Чек от этой операции?»
var MATCH_DAYS = 3, MATCH_MAX = 3;
function receiptMatches(r) {
  var at = new Date(r.at).getTime(), amt = Math.abs(Number(r.amount));
  if (!isFinite(at)) at = Date.now(); // дату на фото не нашли — чек, скорее всего, свежий
  if (!(amt > 0) || state.editing) return [];
  return (state.recent || []).filter(function (x) {
    return x.id && !x.pending && (!r.currencyId || x.currencyId === r.currencyId) && // валюту на фото могли не найти
      Math.abs(Math.abs(Number(x.amount)) - amt) < ITEMS_EPS && (Number(x.amount) < 0) === (Number(r.amount) < 0) &&
      typeof x.sortKey === "number" && Math.abs(x.sortKey - at) <= MATCH_DAYS * 86400000;
  }).sort(function (a, b) { // сначала — с этим же чеком (его уже добавляли), потом ближайшие по дате
    return (sameReceipt(b.receipt, r.url) - sameReceipt(a.receipt, r.url)) || Math.abs(a.sortKey - at) - Math.abs(b.sortKey - at);
  }).slice(0, MATCH_MAX);
}
// тот же ли чек: сравниваем vl из адреса Налоговой (с портом и без, с разной записью — один и тот же)
function receiptKey(u) { var m = /[?&]vl=([^&#\s]+)/.exec(String(u || "")); if (!m) return ""; try { return decodeURIComponent(m[1]); } catch (e) { return m[1]; } }
function sameReceipt(a, b) { var k = receiptKey(a); return k && k === receiptKey(b) ? 1 : 0; }
// afterForm — форма уже заполнена из чека (операцию нашёл сервер позже): «Нет» просто закрывает шторку
function openMatchSheet(url, r, list, afterForm) {
  closeKbd();
  r.url = url ? sufUrl(url) : "";
  itv.sheet = { mode: "match", url: url, r: r, list: list, sel: 0, afterForm: !!afterForm };
  renderMatchSheet();
  el("itPanel").scrollTop = 0;
  el("itSheet").classList.remove("hidden");
  el("itSheet").setAttribute("aria-hidden", "false");
}
function renderMatchSheet() {
  var s = itv.sheet, d = new Date(s.r.at), many = s.list.length > 1, dup = !!s.url && sameReceipt(s.list[s.sel].receipt, s.url);
  var when = isFinite(d) ? fmtDayMonth(d) + ", " + ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2) : t("hist.today");
  var html = '<div class="lbl-grab" aria-hidden="true"></div>' +
    '<div class="it-shead"><div class="ttl it-mttl">' + RECEIPT_SVG + esc(t(dup ? "items.matchDup" : many ? "items.matchMany" : "items.matchOne")) + '</div>' +
    '<div class="sub">' + esc(t("items.matchSub", { when: when, sum: (fmtMoney(Math.abs(s.r.amount)) + " " + (s.r.currencyId || "")).trim() })) + '</div></div>';
  html += s.list.map(function (x, i) {
    var on = i === s.sel, n = Number(x.amount);
    var day = x.dayKey === state.todayKey ? t("hist.today") : fmtDayMonth(fromKey(x.dayKey) || new Date(x.sortKey));
    var sub = [categoryName(x.categoryId) || x.categoryName || "", day + (x.time ? ", " + x.time : ""), x.merchant || ""].filter(Boolean).join(" · ");
    // у операции уже есть позиции: этот же чек — «чек уже добавлен», другие — сколько позиций (заменятся, спросим)
    if (sameReceipt(x.receipt, s.url)) sub += " · " + t("items.matchHasThis");
    else if (x.items && x.items.length) sub += " · " + tn("items.count", x.items.length);
    return '<button class="it-match' + (on ? " on" : "") + '" data-act="matchPick" data-arg="' + i + '">' +
      (many ? '<span class="rad" aria-hidden="true"></span>' : '') +
      '<span class="body"><span class="amt">' + esc(fmtNum(n) + " " + x.currencyId) + '</span>' +
      (x.amountEUR !== "" && x.currencyId !== "EUR" ? ' <span class="muted">' + esc(fmtNum(x.amountEUR)) + ' EUR</span>' : '') +
      '<span class="sub">' + esc(sub) + '</span></span></button>';
  }).join("");
  html += '<button class="btn" data-act="matchUse">' + esc(t(dup ? "items.matchOpen" : "items.matchUse")) + '</button>' +
    '<button class="btn sec it-mnew" data-act="matchNew">' + esc(t("items.matchNew")) + '</button>';
  el("itPanel").innerHTML = html;
}
function matchPick(i) { var s = itv.sheet; if (!s || s.mode !== "match") return; s.sel = Number(i) || 0; renderMatchSheet(); }
// к выбранной операции: её изменение и сразу экран позиций, позиции загружаются из чека; сохранить — «Сохранить» на изменении
function matchUse() {
  var s = itv.sheet;
  if (!s || s.mode !== "match") return;
  var op = s.list[s.sel];
  closeItemSheet();
  // чек пришёл из очереди (ссылка) — он разобран: убираем его из очереди, разбор очереди заканчиваем
  if (state.opMode && isReceiptOp(state.opText)) {
    markReceiptDone(state.opText);
    clearClipboard(); // ссылка ещё в буфере — иначе шорткат снова положит её в очередь
    var q = opQueue(); if (q[0] === state.opText) { q.shift(); opQueue(q); }
    state.opMode = false; state.opText = "";
  }
  resetForm();
  startEditOp(op, "add"); // сохранили или ушли назад — снова на форму, откуда сканировали
  openItems();
  if (s.url) { if (!sameReceipt(op.receipt, s.url)) itemsLoadReceipt(sufUrl(s.url)); return; } // этот же чек — позиции уже есть, просто открываем
  // фото или скриншот без QR: позиции — из его текста; у операции уже были свои — сначала спросим, заменить ли
  var got = (s.r.items || []).map(function (x) { return { n: x.n, q: x.q, u: x.u, s: x.s, c: productCategory(x.n) }; });
  if (!got.length) return;
  var it = state.items, apply = function () { it.list = got; it.total = Math.abs(Number(s.r.amount)) || 0; it.fromReceipt = true; it.deleted = false; it.status = ""; itemsChanged(); renderItemsBtn(); };
  if (it.list.length) itemsConfirm(it.list.length, got.length, "", apply, function () {}); else apply();
}
function matchNew() { var s = itv.sheet; if (!s || s.mode !== "match") return; closeItemSheet(); if (!s.afterForm) { if (s.url) sufNewOp(s.url, s.r); else photoNewOp(s.r); } }

// ---------- ссылка на чек в очереди операций ----------
// Скопировали ссылку на чек и открыли шорткат — она приходит в очередь, как текст СМС (src=clip, app.js).
// Из буфера берём только похожее на чек: адрес Налоговой или ссылку на электронный чек магазина, иначе любая
// скопированная ссылка попадала бы в очередь.
function isReceiptOp(s) {
  s = String(s || "").trim();
  if (!s || /\s/.test(s)) return false;
  if (isSufUrl(s)) return !!decodeSufUrl(s);
  return !!receiptLinkOf(s) && /e-?receipt|ra[cč]un|fiskal|receipt/i.test(s);
}
function openReceiptOp(s) {
  s = String(s).trim();
  if (isSufUrl(s)) onQr(sufUrl(s));
  else resolveReceiptLink(s, onQr);
}
// Разобранные ссылки на чек (сохранили, добавили к операции, удалили из очереди) — помним последние RECEIPT_DONE_MAX:
// ссылка часто остаётся в буфере, и шорткат при следующем открытии положил бы её в очередь снова
var RECEIPT_DONE_MAX = 50;
function receiptDoneKey(s) { s = String(s || "").trim(); return isSufUrl(s) ? "suf:" + receiptKey(s) : s; }
function receiptDone(s) { try { return (JSON.parse(store("receiptsDone") || "[]") || []).indexOf(receiptDoneKey(s)) > -1; } catch (e) { return false; } }
function markReceiptDone(s) {
  if (!isReceiptOp(s)) return;
  var l = [];
  try { l = JSON.parse(store("receiptsDone") || "[]") || []; } catch (e) {}
  var k = receiptDoneKey(s);
  l = l.filter(function (x) { return x !== k; }).concat([k]).slice(-RECEIPT_DONE_MAX);
  store("receiptsDone", JSON.stringify(l));
}
// все позиции со своими категориями и покрывают всю сумму — категория операции не нужна: возьмём самую крупную из позиций
function itemsCoverAll() {
  var l = itemsList();
  return l.length > 0 && l.every(function (x) { return !!x.c; }) && Math.abs(amountValue() - itemsSum(l)) < ITEMS_EPS;
}
function itemsTopCategory() { var s = itemsSplit(itemsList(), "", amountValue()); return s.length ? s[0][0] : ""; }
