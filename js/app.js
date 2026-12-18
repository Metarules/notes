// Запуск: параметры ссылки, кэш на устройстве, подстановка траты из очереди операций, загрузка данных. Подключается последним.

// ---------- параметры ссылки (после "#") ----------
// op — операция от шортката: текст сообщения банка (разбираем здесь, на странице); их может быть несколько
// (op=…&op=…) — это очередь, см. sms.js; прежнее имя параметра sms тоже принимаем; src=clip — текст взят из буфера обмена;
// tab=history — сразу открыть историю; t — ключ доступа, api — адрес сервера: их запоминаем на устройстве.
// Ключ, адрес и тексты операций сразу убираем из адресной строки.
// Новый адрес сервера принимаем только вместе с ключом: иначе чужая ссылка «#api=…» без ключа
// отправила бы уже сохранённый на телефоне ключ на сервер злоумышленника.
function readParams() {
  var q = {}, opList = [];
  try {
    var sp = new URLSearchParams(location.hash.replace(/^#/, ""));
    sp.forEach(function (v, k) { q[k] = v; });
    opList = sp.getAll("op").concat(sp.getAll("sms"));
  } catch (e) {}
  if (q.t || q.api || opList.length) {
    var newApi = isApiUrl(q.api) && q.api !== store("api") ? q.api : "";
    if (newApi && !q.t) newApi = ""; // адрес без ключа — не меняем
    if (q.t) store("token", q.t);
    if (newApi) { store("api", newApi); store("init", null); store("stats", null); store("statsFirst", null); } // другой сервер — справочники, историю и статистику берём заново с него
    if (opList.length) addOps(q.src === "clip" ? opList.filter(function (s) { return clipLooksLikeBank(s) || isReceiptOp(s) && !receiptDone(s); }) : opList); // и ссылка на чек (items.js)
    var rest = new URLSearchParams();
    Object.keys(q).forEach(function (k) { if (k !== "t" && k !== "api" && k !== "op" && k !== "sms") rest.append(k, q[k]); });
    var hash = rest.toString();
    try { history.replaceState(null, "", location.pathname + location.search + (hash ? "#" + hash : "")); } catch (e) {}
    delete q.t;
    delete q.api;
  }
  // вкладка, открытая страницей до 81-й, держала текст СМС у себя — переносим его в очередь
  var old = session("sms");
  if (old) { addOps([old]); session("sms", null); }
  delete q.op; delete q.sms; // операции теперь только в очереди: после обновления страницы берём их оттуда
  return q;
}

// ---------- кэш на устройстве: категории, валюты, магазины и последняя история ----------
// Страница сразу рисуется из кэша, а свежие данные с сервера приходят фоном.
function readCache() {
  if (!hasAccess()) return null;
  try { var c = JSON.parse(store("init") || "null"); return c && c.categories && c.currencies ? c : null; } catch (e) { return null; }
}
function cacheInit(part) {
  var c = readCache();
  if (!c && !part.categories) return; // нечего дополнять
  try { store("init", JSON.stringify(Object.assign(c || {}, part))); } catch (e) {}
}

// ---------- подстановка траты из очереди операций ----------
var OP_FAIL_PREVIEW = 90;    // столько символов неразобранного сообщения видно в уведомлении
var TOAST_FAIL_MS = 12000;   // уведомление с ним висит дольше обычного — его надо успеть прочитать
// Вызывается сразу при открытии и ещё раз, когда пришли справочники: до этого могут быть
// неизвестны валюты (общий формат СМС) и категории магазинов. Ввод пользователя не перезаписываем.
function applyPrefill() {
  if (state.editing) return;
  var q = params, p = null;
  // в очереди — ссылка на чек (скопировали и открыли шорткат): как скан QR, один раз на эту операцию (items.js)
  if (state.opText && isReceiptOp(state.opText)) { if (state.opLinkDone !== state.opText && state.loaded) { state.opLinkDone = state.opText; openReceiptOp(state.opText); } return; }
  if (state.opText) {
    var r = parseBankText(state.opText);
    if (r) p = { amount: r.amount, currencyId: r.currencyId, categoryId: merchantCategory(r.merchant), merchant: r.merchant };
    else if (state.loaded && !state.opFailShown && looksLikeBankText(state.opText)) {
      // подсказываем, только если это явно сообщение банка (например, банк поменял формат);
      // любой другой текст из буфера молча оставляет форму пустой
      // показываем начало текста (видно, что это за сообщение) и даём его скопировать — чтобы разобраться или прислать
      state.opFailShown = true;
      var txt = String(state.opText).replace(/\s+/g, " ").trim();
      toast(t("form.smsFailText", { text: txt.length > OP_FAIL_PREVIEW ? txt.slice(0, OP_FAIL_PREVIEW) + "…" : txt }), false, TOAST_FAIL_MS, {
        label: t("form.copy"),
        fn: function () {
          var done = function () { toast(t("form.copied")); };
          try { navigator.clipboard.writeText(String(state.opText)).then(done, function () {}); } catch (e) {}
        }
      });
    }
  }
  if (!p) return;
  if (state.touched) {
    // пользователь уже что-то менял — только подсказываем категорию, если он её ещё не выбрал
    if (!state.categoryId && p.categoryId) pickCategory(p.categoryId);
    return;
  }
  fillForm(p);
  // src=clip — шорткат взял текст из буфера обмена: после сохранения буфер очистим
  state.prefill = { merchant: p.merchant || "", fromClip: q.src === "clip" };
  renderOpUi();
}

// ---------- загрузка ----------
var gReturn = takeGoogleReturn(); // вернулись со входа Google (auth.js) — до readParams, чтобы токен сразу ушёл из адреса
var params = readParams();
state.opText = ""; // форма открывается пустой: очередь операций разбирают по нажатию на её значок (sms.js)

// справочники пришли (из кэша или с сервера) — обновляем, не сбивая то, что пользователь уже выбрал
function applyData(data) {
  var cur = el("currency").value || state.wantCurrency || store("currency") || "";
  if (state.wantCurrency && !state.touched) cur = state.wantCurrency;
  state.categories = data.categories || [];
  state.currencies = data.currencies || [];
  state.merchants = data.merchants || state.merchants || {};
  if (data.labels) state.labels = data.labels; // недавние метки (labels.js)
  if (data.products) state.products = data.products; // товар → категория (позиции чеков, items.js)
  state.todayKey = data.todayKey || state.todayKey || "";
  if (data.serverVersion) { state.serverVersion = data.serverVersion; renderVersion(); }
  applyLimits(data.limits);
  state.loaded = true;
  state.loadError = "";
  renderCurrencies(cur);
  if (!state.categories.some(function (c) { return sameId(c.categoryId, state.categoryId); })) state.categoryId = "";
  renderCategories();
  hist.done = false; hist.next = 0; hist.failed = false;
  if (!state.editing && !historyBusy() && !swipe.openRow && !swipe.row) renderHistory(data.recent || []);
  applyPrefill();
}

// числа, общие с сервером (limits в ответе init): страница истории, пачка отправки, длина названия магазина
function applyLimits(l) {
  if (!l) return;
  if (l.historyPage > 0) HIST_PAGE = l.historyPage;
  if (l.sendBatch > 0) SEND_BATCH = l.sendBatch;
  if (l.merchantMax > 0) MERCHANT_MAX = l.merchantMax;
}

function load() {
  if (!state.loaded) { state.loadError = ""; renderCategories(); renderHistory(null); }
  el("netBadge").disabled = true;
  call("apiGetInitData", [], function (data) {
    el("netBadge").disabled = false;
    cacheInit({ categories: data.categories, currencies: data.currencies, merchants: data.merchants || {}, labels: data.labels || [], products: data.products || {}, recent: data.recent, todayKey: data.todayKey, limits: data.limits, serverVersion: data.serverVersion });
    applyData(data);
    flushOutbox(); // связь есть — отправляем траты, отложенные без связи
    flushCancels(); // и удаляем на сервере то, что удалили, пока оно отправлялось
    preloadStatsAll(); // и статистику — фоном, чтобы она открылась сразу
  }, function (msg) {
    el("netBadge").disabled = false;
    if (state.loaded) return; // данные из кэша уже на экране; если нет связи — об этом говорит значок внизу
    state.loadError = msg;
    renderCategories();
    renderHistory(null);
  });
}

// форма показывается сразу; чего ещё нет — крутится индикатор, пока данные грузятся фоном
function boot() {
  if (gReturn) { var r = gReturn; gReturn = null; finishGoogleSignIn(r, boot); return; }
  if (!hasAccess()) { noAccess(accessHint()); return; }
  renderAccount();
  el("loader").classList.add("hidden");
  el("app").classList.remove("hidden");
  setSign(-1);
  renderOpUi();
  renderCurrencies(store("currency") || "");
  if (navigator.onLine === false) setOnline(false); // телефон офлайн — говорим сразу, не дожидаясь запроса
  var cached = readCache();
  if (cached) applyData(cached);
  else { renderCategories(); renderHistory(null); applyPrefill(); } // формат банка разбирается и без справочников
  navOwn(); // адрес после разбора ссылки — свой
  // обновили страницу, стоя на Истории или Настройках — остаёмся там (Изменение после обновления не восстановить)
  var v0 = navState();
  if (v0 === "edit" || v0 === "cat") { nav.skip++; history.back(); v0 = "history"; } // Изменение и операции категории не восстановить — шаг обратно на Историю
  if (v0 !== "add") showTab(v0);
  else if (params.tab === "history") navTo("history");
  load();
}

// шорткат открыл новую ссылку на уже открытой странице — перечитываем её.
// Шаг «назад/вперёд» по экранам тоже может сменить адрес (данные траты убраны из него позже), но на свой же —
// это не новая ссылка (адреса, выставленные страницей, — nav.own в stats.js)
window.addEventListener("hashchange", function () {
  if (nav.own[location.href]) return;
  location.reload();
});

applyTheme();
applyBackground();
applyHaptics();
applySounds();
store("cmp", null); // сравнения со средним больше нет — убираем его старую настройку
applyStaticI18n();
renderLangSelect();
setSaving(false);
renderVersion();
lastSize = { w: window.innerWidth, h: window.innerHeight };
boot();

// копия формы на устройстве (sw.js): на медленной связи страница открывается из неё, а не ждёт GitHub Pages
if ("serviceWorker" in navigator) {
  try { navigator.serviceWorker.register("sw.js").catch(function () {}); } catch (e) {}
}
