// Связь с сервером Apps Script: запрос с ключом, id новой операции, экран «нет доступа», номера релизов.

// ---------- связь с сервером (Apps Script) ----------
// Доступ — двумя способами (оба хранятся только на этом устройстве):
//  • ключ шортката: адрес сервера и ключ приходят в ссылке от шортката (после "#");
//  • вход через Google (auth.js): сервер меняет ID-токен Google на свою сессию, если адрес в его списке допущенных.
// Есть сессия Google — запросы идут с ней, иначе — с ключом.
// Адрес сервера по умолчанию — для входа через Google, без шортката. Он не секрет: без ключа или сессии сервер ничего не отдаёт.
var DEFAULT_API = "https://script.google.com/macros/s/AKfycbzVKs5Z0YtFbmXW6CCpsnjBL05s7qtqzERD-LwMDPVd8dp8J2tk29m0nRDCQZ-pQYL3/exec";
// Client ID веб-клиента OAuth из Google Cloud (тоже не секрет). Пусто — кнопки «Войти через Google» нет.
var GOOGLE_CLIENT_ID = "192931403543-rl8dnlng8n1mu9nofh2dtl6hvicruc62.apps.googleusercontent.com";
var API = {
  apiGetInitData: function () { return { fn: "init" }; },
  apiGetRecent: function () { return { fn: "recent" }; },
  apiGetOlder: function (before) { return { fn: "recent", before: before }; },
  apiGetStats: function (from, to) { return { fn: "stats", from: from, to: to }; },
  apiGetStatsAll: function () { return { fn: "statsAll" }; },
  apiAddTransaction: function (form) { return { fn: "add", form: form }; },
  apiAddMany: function (forms) { return { fn: "addMany", forms: forms }; },
  apiUpdateTransaction: function (row, expected, form) { return { fn: "update", row: row, expected: expected, form: form }; },
  apiDeleteTransaction: function (row, expected) { return { fn: "delete", row: row, expected: expected }; },
  apiDeleteById: function (id) { return { fn: "deleteById", id: id }; },
  apiRenameLabel: function (from, to) { return { fn: "renameLabel", from: from, to: to }; },
  apiGoogleSignIn: function (idToken, nonce) { return { fn: "googleSignIn", idToken: idToken, nonce: nonce }; },
  apiSignOut: function () { return { fn: "signOut" }; },
  apiPeriodOps: function (from, to) { return { fn: "periodOps", from: from, to: to }; },
  apiPdf: function (html) { return { fn: "pdf", html: html }; },
  apiScanQr: function (url) { return { fn: "scanQr", url: url }; }, // магазин фискального чека с сайта Налоговой (scan.js)
  apiReceiptLink: function (url) { return { fn: "receiptLink", url: url }; },
  apiMatchOps: function (amount, currencyId, at) { return { fn: "matchOps", amount: amount, currencyId: currencyId, at: at }; } // операции с суммой чека во всей таблице (items.js) // ссылка на электронный чек магазина → адрес чека Налоговой (items.js)
};

function isApiUrl(u) { return /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(String(u || "")); }
function apiUrl() { var a = store("api"); return isApiUrl(a) ? a : DEFAULT_API; }
function googleOn() { return !!GOOGLE_CLIENT_ID; }
function hasAccess() { return isApiUrl(apiUrl()) && (!!store("session") || !!store("token")); }
// чем войти, если доступа нет: с входом через Google — «Войдите через Google или…», без него — только шорткат
function accessHint() { return t(googleOn() ? "auth.tagline" : "err.openViaShortcut"); }
// доступ больше не действует (сервер ответил «нет доступа» или вышли) — забываем его и данные с сервера
function forgetAccess() {
  store("token", null);
  store("session", null);
  store("email", null);
  store("init", null);
  store("stats", null);
  store("statsFirst", null);
}

var TIMEOUT_MS = 30000; // дольше ответа не ждём: на плохой связи иначе индикатор крутится бесконечно
// (сервер ждёт свою блокировку меньше — LOCK_WAIT_MS, — чтобы «Сервер занят» успел дойти до страницы)
// ответа нет: связи нет ("network") или сервер не ответил вовремя ("timeout") — запрос мог и выполниться
function noAnswer(kind) { return kind === "network" || kind === "timeout"; }

// opts.keepalive — запрос доходит до сервера, даже если форму закрыли сразу после «Сохранить»
// opts.noAuth — запрос без ключа и сессии (сам вход через Google)
function call(fn, args, onOk, onErr, opts) {
  function fail(msg, kind) {
    if (onErr) onErr(msg, kind || "server"); else toast(msg, true);
    setSaving(false);
  }
  var api = apiUrl(), token = store("token"), sess = store("session"), noAuth = !!(opts && opts.noAuth);
  if (!isApiUrl(api) || (!noAuth && !token && !sess)) { noAccess(accessHint()); return; }
  var body = API[fn].apply(null, args || []);
  body.action = "page";
  if (!noAuth) { if (sess) body.session = sess; else body.token = token; }
  var ctrl = typeof AbortController === "function" ? new AbortController() : null;
  var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, TIMEOUT_MS) : null;
  // text/plain — «простой» запрос без предварительной проверки CORS, Apps Script его принимает
  fetch(api, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(body), redirect: "follow", credentials: "omit", referrerPolicy: "no-referrer", keepalive: !!(opts && opts.keepalive), signal: ctrl ? ctrl.signal : undefined })
    .then(function (r) {
      // Google при сбое (квота, ошибка скрипта) отвечает HTML-страницей, а не JSON
      return r.text().then(function (text) {
        try { return JSON.parse(text); } catch (e) { throw { server: t("err.httpPage", { http: r.status !== 200 ? " (HTTP " + r.status + ")" : "" }) }; }
      });
    })
    .then(function (res) {
      clearTimeout(timer);
      setOnline(true); // сервер ответил — связь есть
      if (res && res.ok) {
        // ошибка в обработчике — не «нет связи»: выпускаем её отдельно, мимо catch ниже
        try { onOk(res.result, res); } catch (err) { setTimeout(function () { throw err; }); }
        return;
      }
      if (res && res.auth === false) {
        forgetAccess(); // ключ или сессия не подошли (например, адрес убрали из допущенных) — забываем их и кэш данных
        noAccess(t(googleOn() ? "err.noAccessSignIn" : "err.noAccess"));
        return;
      }
      fail(serverError(res) || t("err.server")); // текст по коду ошибки — на языке страницы
    })
    .catch(function (e) {
      clearTimeout(timer);
      if (e && e.server) { setOnline(true); fail(e.server); return; } // ответила страница ошибки Google — связь есть
      // Не дождались ответа (TIMEOUT_MS) — это не «нет связи»: запрос мог дойти, и сервер мог его выполнить.
      // Плашку «Нет связи» не включаем; что делать дальше, решает тот, кто звал (kind "timeout").
      if (e && e.name === "AbortError") { fail(t("err.timeout"), "timeout"); return; }
      setOnline(false);
      fail(t("err.network"), "network");
    });
}

// случайный id новой траты
function newId() {
  try { if (window.crypto && crypto.randomUUID) return crypto.randomUUID(); } catch (e) {}
  return Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 12);
}
// форму поменяли; byUser — изменил сам пользователь (фоновая загрузка его ввод больше не перезаписывает)
function formChanged(byUser) {
  if (byUser) state.touched = true;
}

// номера релизов на экране «Настройки»; номер сервера приходит в init (serverVersion), до ответа — из кэша или «—»
function renderVersion() {
  el("verPage").textContent = PAGE_VERSION;
  el("verServer").textContent = state.serverVersion || "—";
}


// нет доступа (ключ не подошёл, страницу открыли не через шорткат, не вошли через Google) —
// вместо формы только текст и, если вход через Google включён, кнопка «Войти через Google»
function noAccess(text) {
  el("app").classList.add("hidden");
  el("loader").classList.remove("hidden");
  el("loader").classList.add("denied"); // текст вместо формы
  el("spinner").classList.add("hidden");
  el("retryBtn").classList.add("hidden");
  el("googleBtn").classList.toggle("hidden", !googleOn());
  el("authHead").classList.toggle("hidden", !googleOn()); // значок и название — над подписью, сама подпись кнопку не повторяет
  el("loaderText").textContent = text;
}
