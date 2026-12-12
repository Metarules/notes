// Метки операций: короткая пометка к операции — поездка, событие, подарок («Отпуск: UK осень», «Подарок дяде Олегу»).
// В форме — бирка слева в поле суммы (там, где раньше был «−»): без метки серая контурная, с меткой — фиолетовая
// залитая. Касание — шторка снизу: поле названия, недавние метки; выбранная —
// с галочкой, повторное касание её снимает. Названия метки в форме нет
// (место под суммой — для магазина из SMS); оно видно в шторке, в «Операциях» (строка под суммой, с маленькой биркой)
// и внизу «Статистики» (суммы по меткам за промежуток; касание — операции метки, как у категории).
// Фиолетовый цвет — только для меток.
//
// Метка хранится в столбце «Метка» таблицы. Сервер принимает её в form.label (add, addMany, update), отдаёт в операциях
// (label), в init — список недавних меток (labels: [{label, count}]), в статистике — суммы по меткам
// (labels: [{label, spent, income, count}]).

var LABEL_MAX = 40;        // длина названия метки
var LABEL_RECENT_MAX = 8;  // сколько недавних меток показывать в шторке

// бирка: та же форма на кнопке в поле суммы, в «Операциях» и в «Статистике» (размер задаёт CSS)
var TAG_SVG = '<svg class="tag-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<path class="tag-fill" d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z"/><circle cx="7.5" cy="7.5" r="1.3"/></svg>';

function cleanLabel(s) { return String(s == null ? "" : s).replace(/\s+/g, " ").trim().slice(0, LABEL_MAX); }

// ---------- метка в форме ----------
function setLabel(s) {
  state.label = cleanLabel(s);
  var b = el("labelBtn");
  b.classList.toggle("on", !!state.label);
  b.setAttribute("aria-label", state.label ? t("lbl.ariaSet", { name: state.label }) : t("lbl.aria"));
}

// ---------- шторка ----------
var lbl = { open: false };
// недавние метки: из операций, что уже на телефоне (новые сверху), потом — список сервера
// число операций — из списка сервера (он считает по последним строкам таблицы); метки, которой там ещё нет
// (только что поставленной), — по операциям на телефоне
function recentLabels() {
  var counts = {}, local = {}, seen = {}, out = [];
  (state.labels || []).forEach(function (x) { var k = cleanLabel(x.label).toLowerCase(); if (k) counts[k] = Number(x.count) || 0; });
  (state.recent || []).forEach(function (x) { var k = cleanLabel(x.label).toLowerCase(); if (k) local[k] = (local[k] || 0) + 1; });
  function add(name) {
    name = cleanLabel(name);
    var k = name.toLowerCase();
    if (!name || seen[k]) return;
    seen[k] = 1;
    out.push({ label: name, count: counts[k] || local[k] || 0 });
  }
  (state.recent || []).forEach(function (x) { add(x.label); });
  (state.labels || []).forEach(function (x) { add(x.label); });
  return out;
}
// mode "rename" — та же шторка для переименования метки у всех её операций (экран операций метки):
// в поле — текущее название, списка нет, «Готово» переименовывает на сервере
function openLabels(mode) {
  if (lbl.open) return;
  closeKbd();
  closeCurPanel();
  lbl.open = true;
  lbl.mode = mode === "rename" ? "rename" : "";
  lbl.busy = false;
  el("lblPanel").classList.remove("nopress");
  el("lblPanel").classList.toggle("rename", !!lbl.mode);
  el("lblTitle").textContent = t(lbl.mode ? "lbl.renameTitle" : "lbl.title");
  el("lblInput").value = lbl.mode ? catv.cur.tag : "";
  renderLabelList();
  el("lblSheet").classList.remove("hidden");
  el("lblSheet").setAttribute("aria-hidden", "false");
  fitLabelsSheet();
  // переименование — сразу печатать (фокус в том же касании, иначе iOS не покажет клавиатуру);
  // выбор: недавних нет — тоже сразу печатать новую, есть — сначала список, клавиатура по касанию поля
  if (lbl.mode) { el("lblInput").focus(); el("lblInput").select(); }
  else if (!recentLabels().length) setTimeout(function () { el("lblInput").focus(); }, 50);
}
// Шторка — над клавиатурой. iOS не уменьшает страницу под клавиатуру, а сдвигает видимую её часть
// (visualViewport); шторка, прижатая к низу страницы, оказывалась под клавиатурой, как только список
// при наборе становился короче. Поэтому слой шторки занимает ровно видимую часть экрана над клавиатурой.
function fitLabelsSheet() {
  var vv = window.visualViewport, sh = el("lblSheet");
  if (!lbl.open || !vv) return;
  sh.style.top = vv.offsetTop + "px";
  sh.style.height = vv.height + "px";
  sh.style.bottom = "auto";
}
if (window.visualViewport) {
  window.visualViewport.addEventListener("resize", fitLabelsSheet);
  window.visualViewport.addEventListener("scroll", fitLabelsSheet);
}
// Когда клавиатура выезжает, iOS прокручивает всю страницу, чтобы поле ввода было видно, а спрятав клавиатуру
// (Done), назад не возвращает: форма оставалась уехавшей вверх. Страница сама никогда не прокручивается
// (прокручивается .scroller), поэтому, как только ни одно поле не в фокусе, возвращаем её на место.
document.addEventListener("focusout", function () {
  setTimeout(function () {
    var a = document.activeElement, tag = a && a.tagName;
    if (tag === "INPUT" && a.type !== "checkbox" || tag === "TEXTAREA" || tag === "SELECT") return; // фокус перешёл в другое поле
    if (window.scrollY || document.documentElement.scrollTop || document.body.scrollTop) {
      window.scrollTo(0, 0);
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    }
    fitLabelsSheet();
  }, 120);
});
function closeLabels() {
  if (!lbl.open) return;
  lbl.open = false;
  var sh = el("lblSheet");
  sh.style.top = sh.style.height = sh.style.bottom = "";
  el("lblPanel").style.transform = "";
  el("lblInput").blur();
  el("lblSheet").classList.add("hidden");
  el("lblSheet").setAttribute("aria-hidden", "true");
}
// список: недавние (с подходящими к набранному), текущая метка — с галочкой
function renderLabelList() {
  if (lbl.mode) { el("lblRecentCap").classList.add("hidden"); el("lblList").innerHTML = ""; return; }
  var q = cleanLabel(el("lblInput").value).toLowerCase();
  var cur = state.label.toLowerCase();
  // текущая метка — всегда первой (её снимают повторным касанием), даже если её нет среди недавних
  var rl = recentLabels();
  var all = rl.filter(function (x) { return x.label.toLowerCase() !== cur; });
  if (state.label) all.unshift({ label: state.label, count: (rl.filter(function (x) { return x.label.toLowerCase() === cur; })[0] || {}).count || 0 });
  var list = all.filter(function (x) { return !q || x.label.toLowerCase().indexOf(q) > -1; }).slice(0, LABEL_RECENT_MAX);
  el("lblRecentCap").classList.toggle("hidden", !list.length);
  el("lblList").innerHTML = list.map(function (x, i) {
    var on = x.label.toLowerCase() === cur;
    return '<button class="lbl-opt' + (on ? " on" : "") + '" data-act="pickLabel" data-arg="' + esc(x.label) + '" aria-pressed="' + on + '">' +
      '<span class="chk" aria-hidden="true">' + (on ? "✓" : "") + '</span><span class="nm">' + esc(x.label) + '</span>' +
      (x.count ? '<span class="cnt">' + esc(t("lbl.count", { n: x.count })) + '</span>' : '') + HZ + '</button>';
  }).join("");
}
// касание метки — поставить её; касание уже выбранной (с галочкой) — снять
function pickLabel(name) {
  setLabel(cleanLabel(name).toLowerCase() === state.label.toLowerCase() ? "" : name);
  formChanged(true);
  closeLabels();
}
// «Готово» и Enter: набранное — новая метка; ничего не набрано — оставить как было
function labelsDone() {
  if (lbl.mode) { renameLabelDone(); return; }
  var v = cleanLabel(el("lblInput").value);
  if (v) { setLabel(v); formChanged(true); }
  closeLabels();
}

el("lblInput").addEventListener("input", function () { renderLabelList(); fitLabelsSheet(); });
el("lblInput").addEventListener("focus", function () { setTimeout(fitLabelsSheet, 50); setTimeout(fitLabelsSheet, 350); }); // клавиатура выезжает с анимацией
el("lblInput").addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); labelsDone(); } });
// касание затемнения — закрыть без изменений
el("lblShade").addEventListener("click", closeLabels);

// смахивание шторки вниз — закрыть без изменений, как системные шторки iOS. Тянуть можно за любое место,
// пока список прокручен до верха; отпустили ниже LBL_SWIPE_CLOSE_PX или быстрым движением — закрываем,
// иначе шторка возвращается на место
var LBL_SWIPE_CLOSE_PX = 90;    // насколько стянуть вниз, чтобы закрылась
var LBL_SWIPE_FLICK = 0.6;      // …или скорость движения вниз, пикс./мс
var LBL_TAP_SLOP_PX = 10;       // палец сдвинулся больше — это жест (прокрутка, смахивание), а не нажатие на метку
// то же смахивание — у шторки выгрузки (export.js): panel — шторка, close — закрыть, onDrag — начали тянуть
function bindSheetSwipe(panel, close, onDrag) {
  var y0 = 0, t0 = 0, dy = 0, drag = false, maybe = false, eatClick = false;
  // после того как шторку тянули, отпускание пальца не должно выбрать метку, с которой начали тянуть
  panel.addEventListener("click", function (e) { if (eatClick) { eatClick = false; e.stopPropagation(); e.preventDefault(); } }, true);
  var x0 = 0, moved = false;
  panel.addEventListener("touchstart", function (e) {
    if (e.touches.length !== 1) return;
    x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; t0 = Date.now(); dy = 0;
    maybe = panel.scrollTop <= 0;
    drag = moved = false;
  }, { passive: true });
  panel.addEventListener("touchmove", function (e) {
    var tc = e.touches[0];
    // палец заметно сдвинулся (в любую сторону) — это уже не нажатие, а жест: метку под ним не выбираем
    if (Math.abs(tc.clientX - x0) > LBL_TAP_SLOP_PX || Math.abs(tc.clientY - y0) > LBL_TAP_SLOP_PX) moved = true;
    if (!maybe) return;
    dy = tc.clientY - y0;
    if (!drag) {
      if (dy < 6) { if (dy < -6) maybe = false; return; } // вверх — обычная прокрутка списка
      drag = true;
      panel.classList.add("dragging", "nopress");
      if (onDrag) onDrag();
    }
    e.preventDefault();
    panel.style.transform = "translateY(" + Math.max(0, dy) + "px)";
  }, { passive: false });
  // отменить нажатие, которое iOS пошлёт метке под пальцем, и ещё немного после отпускания
  // метки не нажимаются (на iOS нажатие может прийти чуть позже)
  function noPress(e) {
    if (e && e.cancelable) e.preventDefault();
    eatClick = true;
    panel.classList.add("nopress");
    setTimeout(function () { eatClick = false; panel.classList.remove("nopress"); }, 700);
  }
  function end(e) {
    if (!drag) { maybe = false; if (moved) noPress(e); return; }
    // тянули шторку — касание не нажатие
    noPress(e);
    drag = maybe = false;
    panel.classList.remove("dragging");
    var v = dy / Math.max(1, Date.now() - t0);
    if (dy > LBL_SWIPE_CLOSE_PX || v > LBL_SWIPE_FLICK) {
      panel.style.transform = "translateY(100%)";
      setTimeout(close, 200);
    } else panel.style.transform = "";
  }
  panel.addEventListener("touchend", end, { passive: false });
  panel.addEventListener("touchcancel", end);
}
bindSheetSwipe(el("lblPanel"), closeLabels, function () {
  if (document.activeElement === el("lblInput")) el("lblInput").blur(); // клавиатура не мешает тянуть
});
document.addEventListener("keydown", function (e) { if (e.key === "Escape" && lbl.open) closeLabels(); });

// ---------- метка в списках операций ----------
// «· [бирка] Подарок дяде Олегу» — в строке под суммой
function labelHtml(name) {
  return name ? ' <span class="op-lbl">' + TAG_SVG + esc(name) + '</span>' : "";
}

// ---------- метки в статистике ----------
// под суммой трат / доходов — бирка и сколько из неё по меткам
function labeledSum(res, key) {
  return (res.labels || []).reduce(function (s, x) { return s + (Number(x[key]) || 0); }, 0);
}
function statLabeledHtml(res, key) {
  var s = Math.round(labeledSum(res, key) * 100) / 100;
  return s > 0 ? '<div class="lbl-part">' + TAG_SVG + esc(fmtEur(s)) + '</div>' : "";
}
// блок в самом низу статистики: метки промежутка с суммами (траты; доходы — зелёным «+»).
// Бирки в строках нет: блок и так называется «Метки»
function statLabelsBlock(res) {
  var list = (res.labels || []).filter(function (x) { return x.spent > 0 || x.income > 0; })
    .sort(function (a, b) { return (b.spent + b.income) - (a.spent + a.income); });
  if (!list.length) return "";
  // заголовок — фиолетовый, с той же биркой, что у кнопки метки в форме и у сумм «из них с меткой»: видно, что это одно и то же
  return '<div class="sect lbl-sect">' + TAG_SVG + esc(t("stats.labels")) + '</div><div class="card">' + list.map(function (x, i) {
    var parts = [];
    if (x.spent > 0) parts.push(esc(fmtEur(x.spent)));
    if (x.income > 0) parts.push('<span class="plus">+' + esc(fmtEur(x.income)) + '</span>');
    return '<div class="catrow lblrow tap" data-act="openLabelOps" data-arg="' + i + '"><div class="top"><span class="nm">' + esc(x.label) + '</span>' +
      '<span class="amt">' + parts.join(" · ") + '</span></div></div>';
  }).join("") + '</div>';
}
// шапка экрана операций метки: бирка, название и карандаш (переименовать метку у всех операций)
function labelOpsHead() {
  var c = catv.cur;
  el("catHead").innerHTML = '<div class="ttl lbl-ttl">' + TAG_SVG + '<span class="nm">' + esc(c.tag) + '</span>' +
    '<button class="lbl-rename" data-act="renameLabelStart" aria-label="' + esc(t("lbl.rename")) + '">' + ICON_PENCIL + HZ + '</button></div>' +
    '<div class="sub">' + esc(c.label) + ' · ' + esc(c.sums) + '</div>';
}
// значок «изменить»: карандаш над открытым квадратом
var ICON_PENCIL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/><path d="M17.6 3.4a2 2 0 0 1 2.9 2.9L12 14.8l-3.6.8.8-3.6z"/><path d="M15.8 5.2l2.9 2.9"/></svg>';

// касание метки в статистике — её операции за промежуток (тот же экран, что у категории, catops.js)
function openLabelOps(i) {
  var res = stats.shown, r = stats.range;
  if (!res || !r) return;
  var list = (res.labels || []).filter(function (x) { return x.spent > 0 || x.income > 0; })
    .sort(function (a, b) { return (b.spent + b.income) - (a.spent + a.income); });
  var x = list[Number(i)];
  if (!x) return;
  catv.cur = { tag: x.label, kind: "", from: dkey(r.from), to: dkey(r.to), sum: x.spent,
    label: stats.kind === "c" ? fmtDayMonth(r.from, r.from.getFullYear() !== r.to.getFullYear()) + " – " + fmtDayMonth(r.to, true) : rangeLabel(stats.kind, r) };
  catv.scroll = el("scroller").scrollTop;
  var sums = [];
  if (x.spent > 0) sums.push(fmtEur(x.spent));
  if (x.income > 0) sums.push("+" + fmtEur(x.income));
  catv.cur.sums = sums.join(" · ");
  labelOpsHead();
  el("catList").innerHTML = "";
  catv.items = []; catv.st = ""; catv.over = {};
  navTo("cat");
  loadCatOps();
}

// ---------- переименование метки у всех операций ----------
// Карандаш в шапке экрана операций метки (из «Статистики») — шторка с названием; «Готово» — сервер меняет
// метку во всех строках таблицы (renameLabel), страница — у себя: в операциях, недавних метках, форме и статистике.
function renameLabelStart() { if (catv.cur && catv.cur.tag) openLabels("rename"); }
function renameLabelDone() {
  var from = catv.cur && catv.cur.tag, to = cleanLabel(el("lblInput").value);
  if (lbl.busy) return;
  if (!from || !to || to === from) { closeLabels(); return; }
  lbl.busy = true;
  el("lblPanel").classList.add("busy");
  call("apiRenameLabel", [from, to], function (res) {
    lbl.busy = false;
    el("lblPanel").classList.remove("busy");
    var k = from.toLowerCase();
    function fix(x) { if (x && cleanLabel(x.label).toLowerCase() === k) x.label = to; }
    (state.recent || []).forEach(fix);
    (state.labels || []).forEach(fix);
    (catv.items || []).forEach(fix);
    if (state.label.toLowerCase() === k) setLabel(to);
    if (catv.cur && catv.cur.tag === from) { catv.cur.tag = to; labelOpsHead(); drawCat(); }
    closeLabels();
    toast(t("lbl.renamed", { n: (res && res.count) || 0 }));
    refreshStatsAll(); // суммы по меткам в статистике — с новым названием
  }, function (msg) {
    lbl.busy = false;
    el("lblPanel").classList.remove("busy");
    toast(msg, true);
  });
}
