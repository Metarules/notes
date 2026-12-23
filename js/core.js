// Общее: номер релиза страницы, состояние, мелкие помощники (el, esc, хранилище), уведомления.

// prefill — данные траты из ссылки шортката, СМС или вставленного текста: { merchant }
// loaded — справочники (категории, валюты, магазины) уже есть: из кэша на устройстве или с сервера
// touched — пользователь сам менял форму: фоновая загрузка больше не перезаписывает его ввод
// Номер релиза страницы = число коммитов index.html на GitHub, включая тот, где он записан
// (git rev-list --count HEAD -- index.html): +1 при каждом изменении страницы. Виден внизу формы
// рядом с номером сервера — так понятно, что телефон открыл свежую страницу, а не старую из кэша.
var PAGE_VERSION = 197;

var state = { categories: [], currencies: [], merchants: {}, recent: [], prefill: null, editing: null, savedNew: null, sign: -1, categoryId: "", todayKey: "", label: "", labels: [],
  loaded: false, loadError: "", offline: false, touched: false, opText: "", opFailShown: false, opMode: false, noCur: false,
  items: null, products: {}, prodChanges: {} }; // позиции траты, товар → категория, что запомнить (items.js)

function el(id) { return document.getElementById(id); }
// прокручивается не страница, а область #scroller (см. стили): наверх — её, сколько прокручено — у неё
function scrollToTop() { el("scroller").scrollTop = 0; }
function scrolledBy() { return el("scroller").scrollTop; }
// число из CSS-переменной ("52px", "250ms" → 52, 250): одно значение и для стилей, и для кода
function cssNum(name, fallback) {
  var v = parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name));
  return isFinite(v) ? v : fallback;
}
function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
function store(key, value) {
  try {
    if (value === undefined) return localStorage.getItem(key);
    if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value);
  } catch (e) { return null; }
}
// текст СМС на время жизни вкладки: обновление страницы не теряет подставленную трату
function session(key, value) {
  try {
    if (value === undefined) return sessionStorage.getItem(key);
    if (value === null) sessionStorage.removeItem(key); else sessionStorage.setItem(key, value);
  } catch (e) { return null; }
}

// ---------- виброотклик ----------
// В iOS Safari нет API вибрации, но системный переключатель <input type=checkbox switch> «тикает», когда его
// касается палец. Программное нажатие с iOS 26.5 не тикает, поэтому в кнопку с откликом вкладываем невидимый
// такой переключатель на всю её площадь (HZ, стили .hz): палец попадает на него, iOS тикает, а нажатие
// всплывает до кнопки и выполняет её действие как обычно. Тик — один на касание; на отпускание после свайпа
// его не бывает. На Android — штатный navigator.vibrate через haptic(n). Выключается в «Настройках» («Виброотклик»).
var HZ = '<input type="checkbox" switch class="hz" tabindex="-1" aria-hidden="true">';
// Переключатель получают все кнопки с data-act — и нарисованные заново: следим за изменениями страницы.
// Звук нажатия (Snd.tap) — у тех же кнопок, так что вибрация и звук всегда вместе.
function armHaptics() {
  var list = document.querySelectorAll("button[data-act]");
  for (var i = 0; i < list.length; i++) {
    var b = list[i];
    if (b.lastElementChild && b.lastElementChild.classList.contains("hz")) continue;
    var old = b.querySelector(".hz"); // текст кнопки поменяли после переключателя — переносим его в конец, поверх всего
    if (old) { b.appendChild(old); continue; }
    if (getComputedStyle(b).position === "static") b.style.position = "relative";
    b.insertAdjacentHTML("beforeend", HZ);
  }
}
if (window.MutationObserver) new MutationObserver(armHaptics).observe(document.documentElement, { childList: true, subtree: true });
var HAPTIC_GAP_MS = 110; // между вибрациями двойного/тройного на Android
function hapticsOn() { return store("haptics") !== "off"; }
function isDesk() { return document.documentElement.classList.contains("desk"); } // компьютер без сенсорного экрана (theme-init.js)
function haptic(n) {
  if (!hapticsOn() || !navigator.vibrate || isDesk()) return;
  n = n || 1;
  try { var p = []; for (var i = 0; i < n; i++) p.push(12, HAPTIC_GAP_MS); navigator.vibrate(p.slice(0, -1)); } catch (e) {}
}

// ---------- уведомление ----------
// isError — красное уведомление (ошибка); ms — сколько показывать, если нужно дольше обычного
// сколько держится уведомление: обычное, «Сохранено», подсказка или предупреждение, ошибка
var TOAST_MS = 2500, TOAST_SHORT_MS = 2000, TOAST_LONG_MS = 4000, TOAST_ERROR_MS = 5000;
// kind: true — ошибка (красное), "net" — нет связи (жёлтое, как значок «Нет связи»), иначе — обычное
// action — кнопка в уведомлении: { label, fn } («Удалено · Отменить»); нажатие на неё уведомление не прячет до действия
function toast(text, kind, ms, action) {
  var t = el("toast"), cls = (kind === true ? " err" : kind === "net" ? " net" : "") + (action ? " act" : "");
  t.textContent = "";
  // текст — отдельным блоком, который переносится даже посреди длинной ссылки: иначе кнопка уезжает за край экрана
  var span = document.createElement("span");
  span.className = "toast-txt";
  span.textContent = text;
  t.appendChild(span);
  if (action) {
    var b = document.createElement("button");
    b.className = "toast-act";
    b.textContent = action.label;
    b.addEventListener("click", function () { hideToast(); action.fn(); });
    t.appendChild(b);
  }
  t.className = "toast show" + cls;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(function () { t.className = "toast" + cls; }, ms || (kind === true ? TOAST_ERROR_MS : TOAST_MS));
}

// любое касание страницы или нажатие клавиши убирает уведомление: пользователь уже приступил к делу.
// Новое уведомление от этого же касания (например, ошибка при сохранении) появится уже после.
function hideToast() {
  clearTimeout(toast.timer);
  el("toast").classList.remove("show");
}
// касание самого уведомления с кнопкой («Отменить») его не прячет — до кнопки должно дойти нажатие
document.addEventListener("pointerdown", function (e) { if (!(e.target.closest && e.target.closest(".toast.act"))) hideToast(); }, true);
document.addEventListener("keydown", hideToast, true);

var saving = false;
function setSaving(on) {
  var b = el("saveBtn"), f = savedFlash;
  saving = !!on;
  b.classList.toggle("saving", saving);
  b.innerHTML = on ? '<span class="mini-spinner"></span>'
    : f.timer ? '<span class="sv-tick">' + TICK_SVG + '</span><span class="sr">' + esc(t("form.done")) + "</span>" + HZ
    : (f.back ? '<span class="sv-back">' + esc(t("save")) + "</span>" : esc(t("save"))) + HZ;
  f.back = false;
  updateSaveBtn();
}
// Новая операция сохранена — надпись «Сохранить» на мгновение сменяется галочкой и возвращается.
// Ничего не выезжает и не занимает места: отклик там же, где палец. Без связи — жёлтое уведомление (form.js).
// savedFlash(false) — погасить сразу (сохранили без связи сразу после предыдущего сохранения)
var SAVED_FLASH_MS = 1600; // сколько держится галочка (было 0,7 с — не успевали заметить)
var TICK_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path pathLength="1" d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
function savedFlash(on) {
  var f = savedFlash, was = !!f.timer;
  clearTimeout(f.timer);
  f.timer = on ? setTimeout(function () { f.timer = 0; f.back = true; setSaving(saving); }, SAVED_FLASH_MS) : 0;
  if (on || was) setSaving(saving);
}
// «Сохранить» доступна, только когда есть сумма, выбрана категория и загружены справочники
function amountValue() {
  var raw = el("amount").value.trim().replace(/^[-+]/, "");
  var n = raw ? parseNumber(raw) : NaN; // "1 234,50", "1,234.56" и т.п. — так же, как в разборе СМС
  return isFinite(n) && n !== 0 ? Math.abs(n) : 0;
}
function formReady() { return state.loaded && (!!state.categoryId || itemsCoverAll()) && amountValue() > 0 && !state.noCur; } // категория не нужна, если её дали всем позициям (items.js)
function updateSaveBtn() { el("saveBtn").disabled = saving || !formReady(); if (typeof syncRestSum === "function") syncRestSum(); }
