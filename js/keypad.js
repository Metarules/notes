// Своя цифровая клавиатура для суммы — вместо системной.
// Системная цифровая клавиатура iOS не умеет минус, а страница не может добавить в неё клавишу.
// Поэтому клавиатура своя, нарисована как системная: цифры с буквами, «,» и «⌫»; над ней «стеклянная»
// полоса с «+/−» (над «2», как в шорткате) и ✓. Выезжает снизу отдельным слоем поверх формы — форма под ней
// не меняется, как и под системной. Открывается нажатием на поле суммы; прячется по ✓, выбору категории,
// касанию вне клавиатуры и при уходе с формы.
//
// Сумма хранится в скрытом поле #amount, как раньше (остальной код читает el("amount").value), всегда
// с точкой в дробной части; на экране (#amtView) — с разделителем языка страницы.
// С физической клавиатуры (компьютер, iPad с клавиатурой) тоже можно вводить: цифры, «.»/«,», «-»/«+» — знак,
// Backspace, Enter — спрятать.

var KBD_MAX_INT = 9;          // цифр в целой части
var KBD_MAX_FRAC = 2;         // цифр после запятой
var KBD_HOLD_MS = 450;        // «⌫» зажата так долго — начинает стирать подряд, как на системной клавиатуре
var KBD_REPEAT_MS = 90;       // …по знаку за столько
var KBD_PASTE_HOLD_MS = 550;  // долгое нажатие на поле суммы — вставить из буфера (там может быть текст банка)

var kbd = { open: false, holdT: 0, repT: 0, repeated: false, pasteT: 0 };

// разделитель дробной части на экране: точка — для английского, запятая — для остальных языков страницы
function decSep() { return LANG === "en" ? "." : ","; }

// ---------- отрисовка поля суммы ----------
// знак + число + мигающий курсор (когда клавиатура открыта); пусто — серый «0», у дохода — «+0» с зелёным плюсом
function renderAmount() {
  var v = el("amount").value, view = el("amtView");
  if (!view) return;
  el("kbdDec").querySelector(".d").textContent = decSep(); // язык страницы могли сменить в «Настройках»
  var shown = String(v).replace(".", decSep());
  // у пустой суммы расход — просто «0» без знака; доход — «+0» с зелёным плюсом
  var sign = v || state.sign > 0 ? (state.sign < 0 ? "−" : "+") : "";
  view.innerHTML = (sign ? '<span class="amt-sign' + (v ? "" : " ph") + '">' + sign + "</span>" : "") +
    (v ? '<span class="amt-num">' + esc(shown) + "</span>" : "") +
    (kbd.open ? '<span class="amt-caret" aria-hidden="true"></span>' : "") +
    (v ? "" : '<span class="amt-ph">0</span>');
  view.setAttribute("aria-label", (sign === "−" ? "-" : "") + (v ? shown : "0"));
}

// ---------- открыть / спрятать ----------
function openKbd() {
  if (kbd.open || el("view-add").classList.contains("hidden")) return;
  closeCurPanel();
  kbd.open = true;
  el("kbd").classList.add("open");
  el("kbd").setAttribute("aria-hidden", "false");
  el("amountField").classList.add("kbd-on");
  el("kbdScan").classList.toggle("off", !!state.editing); // чек сканируют только в новую операцию
  document.documentElement.classList.add("kbd-open");
  renderAmount();
  renderKbdSign();
}
function closeKbd() {
  if (!kbd.open) return;
  kbd.open = false;
  stopRepeat();
  el("kbd").classList.remove("open");
  el("kbd").setAttribute("aria-hidden", "true");
  el("amountField").classList.remove("kbd-on");
  document.documentElement.classList.remove("kbd-open");
  renderAmount();
}
// «+/−» над клавиатурой: включён плюс — кнопка залита, как нажатая
function renderKbdSign() {
  var b = el("kbdSign");
  if (!b) return;
  b.classList.toggle("on", state.sign > 0);
  b.setAttribute("aria-pressed", state.sign > 0 ? "true" : "false");
}

// ---------- ввод ----------
function setAmountRaw(v) {
  el("amount").value = v;
  updateClear(); // перерисует поле и «Сохранить»
  formChanged(true);
}
function kbdKey(k) {
  var v = el("amount").value;
  if (k === ".") {
    if (v.indexOf(".") > -1) return;
    setAmountRaw((v || "0") + ".");
    return;
  }
  if (!/^\d$/.test(k)) return;
  var dot = v.indexOf(".");
  if (dot > -1) {
    if (v.length - dot - 1 >= KBD_MAX_FRAC) return;
  } else {
    if (v === "0") v = ""; // «0» и цифра — просто цифра, без ведущего нуля
    if (v.length >= KBD_MAX_INT) return;
  }
  setAmountRaw(v + k);
}
function kbdDel() {
  if (kbd.repeated) { kbd.repeated = false; return; } // стирали, держа «⌫», — отпускание ещё раз не стирает
  var v = el("amount").value;
  if (v) setAmountRaw(v.slice(0, -1));
}
function kbdSign() { toggleSign(); }
function kbdDone() { closeKbd(); }

// «⌫» зажата — стирает подряд
function stopRepeat() { clearTimeout(kbd.holdT); clearInterval(kbd.repT); kbd.holdT = kbd.repT = 0; }
function startRepeat() {
  stopRepeat();
  kbd.repeated = false;
  kbd.holdT = setTimeout(function () {
    kbd.repT = setInterval(function () {
      var v = el("amount").value;
      if (!v) { stopRepeat(); return; }
      kbd.repeated = true;
      setAmountRaw(v.slice(0, -1));
    }, KBD_REPEAT_MS);
  }, KBD_HOLD_MS);
}

// ---------- вставка: число — как есть, текст банка — разбираем и заполняем форму ----------
function pasteAmountText(text) {
  // ссылка на фискальный чек (из почты, мессенджера, сайта магазина) — как скан его QR (scan.js)
  var link = String(text || "").trim().split(/\s+/).filter(isSufUrl)[0];
  if (link && !state.editing && decodeSufUrl(link)) { closeKbd(); onQr(link); return; }
  // ссылка на электронный чек магазина — сервер найдёт в нём адрес чека Налоговой (items.js)
  var doc = !state.editing && receiptLinkOf(text);
  if (doc) { closeKbd(); resolveReceiptLink(doc, onQr); return; }
  if (state.editing && !/^\s*[-+]?[\d\s.,]+\s*$/.test(text)) return;
  if (/^\s*[-+]?[\d\s.,]+\s*$/.test(text)) {
    var n = parseNumber(text.trim().replace(/^[-+]/, ""));
    if (!(isFinite(n) && n > 0)) return;
    if (/^\s*\+/.test(text)) setSign(1); else if (/^\s*-/.test(text)) setSign(-1);
    setAmountRaw(String(Math.round(n * 100) / 100));
    return;
  }
  var r = parseBankText(text);
  if (!r) { toast(state.loaded ? t("form.pasteNoAmount") : t("form.dictLoading"), false, TOAST_LONG_MS); return; }
  fillForm({ amount: r.amount, currencyId: r.currencyId, categoryId: merchantCategory(r.merchant) });
  state.prefill = { merchant: r.merchant || "", fromClip: true, text: text }; // вставили из буфера — после сохранения очистим его
  renderOpUi();
  state.touched = true;
  closeKbd();
}
function pasteFromClipboard() {
  // в буфере может быть картинка чека (поделились из приложения Lidl и скопировали) — ищем на ней QR
  try {
    if (navigator.clipboard && navigator.clipboard.read && window.ClipboardItem) {
      navigator.clipboard.read().then(function (items) {
        var img = null, txt = null;
        (items || []).forEach(function (it) {
          (it.types || []).forEach(function (tp) {
            if (!img && /^image\//.test(tp)) img = it.getType(tp);
            else if (!txt && tp === "text/plain") txt = it.getType(tp);
          });
        });
        if (img) return state.editing ? null : img.then(scanBlob); // при изменении операции чек в форму не вставляем
        if (txt) return txt.then(function (b) { return b.text(); }).then(function (s) { if (s) pasteAmountText(s); else toast(t("form.pasteEmpty"), false, TOAST_LONG_MS); });
        toast(t("form.pasteEmpty"), false, TOAST_LONG_MS);
      }).catch(function (err) {
        // iOS отказала в картинке (или её нет) — пробуем текст в том же нажатии; не вышло и с ним — причина в уведомлении
        try { navigator.clipboard.readText().then(function (s) { if (s) pasteAmountText(s); else toast(t("form.pasteEmpty"), false, TOAST_LONG_MS); },
          function () { toast(t("form.pasteEmpty") + (err && err.name ? " (" + err.name + ")" : ""), false, TOAST_LONG_MS); }); } catch (e) { toast(t("form.pasteEmpty"), false, TOAST_LONG_MS); }
      });
      return;
    }
  } catch (e) {}
  pasteTextFromClipboard();
}
function pasteTextFromClipboard() {
  try {
    if (navigator.clipboard && navigator.clipboard.readText) {
      navigator.clipboard.readText().then(function (s) { if (s) pasteAmountText(s); else toast(t("form.pasteEmpty"), false, TOAST_LONG_MS); })
        .catch(function () { toast(t("form.pasteEmpty"), false, TOAST_LONG_MS); });
      return;
    }
  } catch (e) {}
  toast(t("form.pasteEmpty"), false, TOAST_LONG_MS);
}

// ---------- касания ----------
(function () {
  var field = el("amountField");
  // на компьютере своей клавиатуры нет — подсказка при наведении: сумму набирают на обычной, «+» — доход
  if (isDesk()) field.title = t("form.deskHint");
  // нажатие на поле суммы (не на крестик и не на валюту) — открыть клавиатуру; долгое — вставить из буфера
  field.addEventListener("click", function (e) {
    if (e.target.closest("#clearAmt") || e.target.closest("#curBtn") || e.target.closest("#labelBtn")) return;
    // долгое нажатие: буфер читаем здесь — iOS разрешает это только в click (в touchend и pointerup — NotAllowedError)
    if (kbd.pasteDone) { kbd.pasteDone = false; kbd.pasteArmed = false; clearTimeout(kbd.armT); pasteFromClipboard(); return; }
    openKbd();
  });
  field.addEventListener("pointerdown", function (e) {
    if (e.target.closest("#clearAmt") || e.target.closest("#curBtn") || e.target.closest("#labelBtn")) return;
    clearTimeout(kbd.pasteT);
    if (kbd.pasteArmed) return; // после долгого нажатия click не пришёл — следующее касание вставит (см. ниже)
    kbd.pasteDone = false;
    // подержали — отклик сразу, а сам буфер читаем при отпускании пальца: iOS даёт прочитать буфер (и показывает
    // пузырь «Вставить») только прямо в обработчике касания, а не из таймера
    kbd.pasteT = setTimeout(function () { kbd.pasteDone = true; haptic(1); field.classList.add("held"); }, KBD_PASTE_HOLD_MS);
  });
  // палец отпустили — убираем подсветку; сама вставка — в click (он приходит и после долгого нажатия)
  ["touchend", "pointerup"].forEach(function (ev) { field.addEventListener(ev, function () { clearTimeout(kbd.pasteT); field.classList.remove("held"); }); });
  // если iOS после долгого нажатия click не прислала — просим коснуться ещё раз: это касание и вставит
  field.addEventListener("touchend", function () {
    if (!kbd.pasteDone || kbd.pasteArmed) return;
    setTimeout(function () {
      if (!kbd.pasteDone) return;
      kbd.pasteArmed = true;
      field.classList.add("held");
      toast(t("form.tapToPaste"), false, TOAST_LONG_MS);
      clearTimeout(kbd.armT);
      kbd.armT = setTimeout(function () { kbd.pasteArmed = false; kbd.pasteDone = false; field.classList.remove("held"); }, 6000);
    }, 450);
  });
  // палец ушёл с поля до отпускания — не вставляем (после pointerup тоже приходит pointerleave: флаг не трогаем, его ждёт click)
  ["pointercancel", "pointerleave"].forEach(function (ev) { field.addEventListener(ev, function () { clearTimeout(kbd.pasteT); field.classList.remove("held"); }); });
  field.addEventListener("contextmenu", function (e) { e.preventDefault(); }); // без системного меню на долгом нажатии

  // «⌫»: зажата — стирает подряд
  var del = el("kbdDel");
  del.addEventListener("pointerdown", startRepeat);
  ["pointerup", "pointercancel", "pointerleave"].forEach(function (ev) { del.addEventListener(ev, stopRepeat); });

  // касание вне клавиатуры и поля суммы — спрятать её; само касание делает своё (например, выбирает категорию)
  document.addEventListener("pointerdown", function (e) {
    if (!kbd.open) return;
    if (e.target.closest("#kbd") || e.target.closest("#amountField") || e.target.closest(".toast")) return;
    closeKbd();
  }, true);

  // физическая клавиатура: пока открыта форма и фокус не в другом поле (язык, даты)
  document.addEventListener("keydown", function (e) {
    if (el("view-add").classList.contains("hidden") || lbl.open || e.metaKey || e.ctrlKey || e.altKey) return;
    var tg = e.target, tag = tg && tg.tagName;
    if (tag === "INPUT" && tg.type !== "checkbox" || tag === "SELECT" || tag === "TEXTAREA") return;
    var k = e.key;
    if (/^\d$/.test(k)) { openKbd(); kbdKey(k); }
    else if (k === "." || k === ",") { openKbd(); kbdKey("."); }
    else if (k === "-" || k === "+") { if (k === "+" ? state.sign < 0 : state.sign > 0) toggleSign(); }
    else if (k === "Backspace") { kbd.repeated = false; kbdDel(); }
    else if (k === "Enter" || k === "Escape") { if (!kbd.open) return; closeKbd(); }
    else return;
    e.preventDefault();
  });
  // вставка с компьютера (⌘V / Ctrl+V), пока открыта форма
  document.addEventListener("paste", function (e) {
    if (el("view-add").classList.contains("hidden") || lbl.open) return;
    var tg = e.target, tag = tg && tg.tagName;
    if (tag === "INPUT" && tg.type !== "checkbox" || tag === "TEXTAREA") return;
    var cd = e.clipboardData || window.clipboardData, f = cd && cd.files && cd.files[0];
    if (f && /^image\//.test(f.type) && !state.editing) { e.preventDefault(); scanBlob(f); return; } // картинка чека
    var s = cd.getData("text") || "";
    if (!s) return;
    e.preventDefault();
    pasteAmountText(s);
  });
})();
