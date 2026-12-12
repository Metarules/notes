// Вход через Google — второй способ доступа рядом с ключом шортката.
// Страница уходит на страницу входа Google (обычный переход, без скриптов Google на этой странице) и
// возвращается с ID-токеном в адресе (после "#"). Токен сразу убираем из адресной строки и отдаём серверу:
// тот проверяет его у Google и по списку допущенных адресов и выдаёт свою сессию — она и хранится на устройстве.
// state защищает от чужой ссылки с подложенным токеном, nonce — от повторного использования чужого токена.

var GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";

function randHex(bytes) {
  var a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return Array.prototype.map.call(a, function (b) { return ("0" + b.toString(16)).slice(-2); }).join("");
}
function googleRedirectUri() { return location.origin + location.pathname; }

function googleSignIn() {
  if (!googleOn()) return;
  var st = randHex(16), nonce = randHex(16);
  session("gState", st);
  session("gNonce", nonce);
  var q = new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID, redirect_uri: googleRedirectUri(), response_type: "id_token",
    scope: "openid email", nonce: nonce, state: st, prompt: "select_account"
  });
  location.assign(GOOGLE_AUTH_URL + "?" + q.toString());
}

// Вернулись со входа Google? → { idToken, nonce } или { error }; иначе null.
// Вызывается до readParams (app.js): токен не должен остаться в адресе и попасть в историю.
function takeGoogleReturn() {
  var sp;
  try { sp = new URLSearchParams(location.hash.replace(/^#/, "")); } catch (e) { return null; }
  if (!sp.has("id_token") && !(sp.has("error") && sp.has("state"))) return null;
  try { history.replaceState(null, "", location.pathname + location.search); } catch (e) {}
  var st = session("gState"), nonce = session("gNonce");
  session("gState", null);
  session("gNonce", null);
  if (!st || sp.get("state") !== st) return { error: "state" };
  if (sp.get("error")) return { error: sp.get("error") };
  return { idToken: sp.get("id_token"), nonce: nonce };
}

// меняем токен Google на сессию сервера; потом — обычный запуск (done)
function finishGoogleSignIn(r, done) {
  if (!r.idToken) { noAccess(t(r.error === "access_denied" ? "auth.cancelled" : "auth.failed")); return; }
  el("loader").classList.remove("hidden", "denied");
  el("spinner").classList.remove("hidden");
  el("googleBtn").classList.add("hidden");
  el("authHead").classList.remove("hidden");
  el("loaderText").textContent = t("auth.signingIn");
  call("apiGoogleSignIn", [r.idToken, r.nonce], function (res) {
    if (!res || !res.session) { noAccess(t("auth.failed")); return; }
    if (res.email !== store("email")) { store("init", null); store("stats", null); store("statsFirst", null); } // другой человек — кэш не его
    store("session", res.session);
    store("email", res.email);
    done();
  }, function (msg) { noAccess(msg); }, { noAuth: true });
}

// «Настройки» → «Выйти»: сессию гасим на сервере и забываем на устройстве (ключ шортката тоже — иначе выход ничего не меняет)
function signOut() {
  var finish = function () { forgetAccess(); renderAccount(); noAccess(accessHint()); };
  if (!store("session")) { finish(); return; }
  call("apiSignOut", [], finish, finish);
}

// «Настройки» → «Вход»: через Google — адрес, по ключу шортката — «ключ шортката»; «Выйти» есть в обоих случаях
// (выход из входа по ключу стирает сохранённый ключ: так можно перейти на вход через Google)
function renderAccount() {
  var sess = !!store("session"), key = !!store("token");
  el("acctCard").classList.toggle("hidden", !sess && !key);
  el("acctEmail").textContent = sess ? (store("email") || "Google") : key ? t("set.viaKey") : "";
}
