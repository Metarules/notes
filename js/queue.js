// Значок «Нет связи» и очередь трат на телефоне: отправка пачками, отмена удалением.

// ---------- связь с сервером: значок «Нет связи» в нижней строке ----------
function setOnline(on) {
  var changed = state.offline === !!on;
  state.offline = !on;
  updateNetBar();
  if (changed && !state.loaded) { renderCategories(); renderHistory(null); }
  if (changed && on) setTimeout(flushOutbox, 0); // связь вернулась — отправляем отложенное
}
function pendingCount() { return outbox().filter(function (x) { return !x.error; }).length; }
function updateNetBar() {
  var n = pendingCount(), b = el("netBadge");
  el("netCount").textContent = n ? String(n) : "";
  b.setAttribute("aria-label", t("net.title") + (n ? ". " + tn("net.pending", n) : ""));
  b.classList.toggle("hidden", !state.offline);
}
// нажали на значок: пробуем связаться снова и коротко поясняем, что происходит
function netRetry() {
  var n = pendingCount();
  toast(t("net.title") + ". " + (n ? tn("net.pending", n) : t("net.savedOnPhone")), "net", TOAST_LONG_MS);
  load();
}

// ---------- очередь трат на телефоне ----------
// Без связи новая трата не теряется: она лежит в localStorage ("outbox") и уходит на сервер,
// как только связь появится (при следующем открытии страницы — тоже). У каждой свой id и время
// нажатия «Сохранить»: сервер не запишет её дважды и поставит время покупки, а не отправки.
// Изменение и удаление уже записанных трат без связи не работают — только новые траты.
function outbox(list) {
  if (list === undefined) { try { var l = JSON.parse(store("outbox") || "[]"); return Array.isArray(l) ? l : []; } catch (e) { return []; } }
  store("outbox", list.length ? JSON.stringify(list) : null);
}
// off — операция ждала связи: когда уйдёт, скажем об этом («Отправлено с телефона: N»);
// обычное мгновенное сохранение уходит молча — «Сохранено» уже было показано
function enqueue(form, off) {
  var l = outbox();
  if (!l.some(function (x) { return x.form.id === form.id; })) l.push({ form: form, error: "", off: !!off });
  outbox(l);
  updateNetBar();
  refreshHistory();
}
// Удаление операции из очереди. Если она уже уходила на сервер (sent), сервер мог её записать —
// тогда просим удалить её и там (по id); сервер запомнит id и не запишет её, даже если запрос
// на запись придёт позже. Пока сервер не ответил, в истории её не показываем.
function dropQueued(id) {
  var x = outbox().filter(function (y) { return y.form.id === id; })[0];
  if (x && x.sent && !x.error) { cancels(cancels().concat([id])); flushCancels(); }
  outbox(outbox().filter(function (x) { return x.form.id !== id; }));
  // строка была открыта свайпом — сбрасываем его, иначе перерисовка истории пропускается
  swipe.openRow = null;
  swipe.row = null;
  updateNetBar();
  refreshHistory();
}
// id операций, которые надо удалить на сервере (удалены из очереди, когда уже отправлялись)
function cancels(list) {
  if (list === undefined) { try { var l = JSON.parse(store("cancels") || "[]"); return Array.isArray(l) ? l : []; } catch (e) { return []; } }
  store("cancels", list.length ? JSON.stringify(list) : null);
}
var cancelling = false;
function flushCancels() {
  var l = cancels();
  if (cancelling || !l.length || navigator.onLine === false) return;
  cancelling = true;
  var id = l[0];
  call("apiDeleteById", [id], function (res, full) {
    cancelling = false;
    cancels(cancels().filter(function (x) { return x !== id; }));
    if (full && full.recent) state.recent = withOlder(full.recent);
    refreshHistory();
    flushCancels();
  }, function (msg, kind) {
    cancelling = false;
    if (kind === "timeout") { setTimeout(flushCancels, QUEUE_RETRY_MS); return; } // сервер не ответил — попробуем ещё раз
    if (!noAnswer(kind)) { // сервер отказал — повтор не поможет; операция останется в истории, удалить можно обычным свайпом
      cancels(cancels().filter(function (x) { return x !== id; }));
      refreshHistory();
      toast(t("q.cancelFailed", { msg: msg }), true);
    }
  }, { keepalive: true });
}
// перерисовать историю, если пользователь сейчас с ней не работает
function refreshHistory() {
  if (!state.editing && !historyBusy() && !swipe.openRow && !swipe.row) renderHistory(state.loaded ? state.recent : null);
}
// Очередь уходит одним запросом (addMany, до SEND_BATCH операций): сервер пишет их подряд и отвечает по каждой.
// sendingIds — операции, которые прямо сейчас уходят на сервер (для статуса «отправляется…»)
// flushAgain — пока пачка уходила, просили отправить ещё (сохранили следующую операцию): отправим сразу после ответа
var SEND_BATCH = 25, flushing = false, flushAgain = false, flushedCount = 0, sendingIds = [], flushSeq = 0;
var QUEUE_RETRY_MS = 15000; // сервер не ответил вовремя — через столько повторяем отправку (дублей не будет: id)
// Сторож отправки: на iOS запрос, ушедший перед тем как страницу свернули, может так и не закончиться —
// ни ответа, ни ошибки, ни срабатывания таймаута (keepalive-запрос не прерывается). Тогда очередь навсегда
// оставалась «отправляется…» и больше не отправлялась. Не дождались за столько — считаем, что сервер
// не ответил, и отправляем снова (сервер узнаёт уже записанные по id и второй раз их не пишет).
var FLUSH_WATCHDOG_MS = TIMEOUT_MS + 15000;

// Операции очереди, которые сервер уже прислал в истории (по id), записаны: убираем их из очереди.
// Так ответ, который потерялся по дороге, больше не оставляет в «Ждут отправки» уже записанные операции.
function pruneOutbox(recent) {
  var have = {};
  (recent || []).forEach(function (r) { if (r && r.id) have[r.id] = 1; });
  var l = outbox(), keep = l.filter(function (x) { return !have[x.form.id] || x.error; });
  if (keep.length === l.length) return;
  outbox(keep);
  sendingIds = sendingIds.filter(function (id) { return !have[id]; });
  updateNetBar();
}
// now — отправить сразу, даже если считаем, что связи нет (после «Сохранить» связь могла вернуться)
function flushOutbox(now) {
  if (flushing) { flushAgain = true; return; } // разбор SMS подряд: следующая сохранена, пока первая ещё в пути
  if ((state.offline && !now) || navigator.onLine === false) return;
  var items = outbox().filter(function (x) { return !x.error; }).slice(0, SEND_BATCH);
  if (!items.length) {
    if (flushedCount) { toast(tn("q.sent", flushedCount)); flushedCount = 0; }
    return;
  }
  flushing = true;
  flushAgain = false;
  var seq = ++flushSeq;
  sendingIds = items.map(function (x) { return x.form.id; });
  var watchdog = setTimeout(function () {
    if (seq !== flushSeq || !flushing) return;
    flushing = false;
    sendingIds = [];
    flushSeq++; // ответ на зависший запрос, если всё же придёт, уже ничего не перепишет
    refreshHistory();
    flushOutbox();
  }, FLUSH_WATCHDOG_MS);
  // отмечаем, что они уходили на сервер: удалить их потом — значит удалить и там
  outbox(outbox().map(function (x) { return sendingIds.indexOf(x.form.id) > -1 ? Object.assign({}, x, { sent: true }) : x; }));
  refreshHistory();
  call("apiAddMany", [items.map(function (x) { return x.form; })], function (res, full) {
    clearTimeout(watchdog);
    var current = seq === flushSeq;
    if (current) { flushing = false; sendingIds = []; }
    var byId = {}, errors = [];
    ((res && res.results) || []).forEach(function (r) { byId[r.id] = r; });
    outbox(outbox().map(function (x) {
      var r = byId[x.form.id];
      if (!r) return x;                         // не была в этой пачке — останется в очереди
      if (r.ok) { if (x.off && !r.cancelled) flushedCount++; return null; } // записана (или отменена удалением) — убираем из очереди
      errors.push(serverError(r));                // сервер отказал (например, категорию удалили) — повтор не поможет
      return { form: x.form, error: r.error, code: r.code || "" }; // code — чтобы показать причину на языке страницы
    }).filter(Boolean));
    if (errors.length) toast(errors.length === 1 ? t("q.addFailedOne", { msg: errors[0] }) : t("q.addFailedMany", { n: errors.length, msg: errors[0] }), true);
    // сервер ставит операцию на место по дате: строки ниже сдвигаются — поправляем номера у подгруженных старых
    ((res && res.results) || []).forEach(function (r) { if (r.ok && r.inserted) shiftRows(r.row); });
    if (full && full.recent) { state.recent = withOlder(full.recent); pruneOutbox(full.recent); }
    updateNetBar();
    refreshHistory();
    // дальше — то, что сохранили, пока пачка была в пути, и следующая пачка, если очередь была длиннее SEND_BATCH.
    // Раньше сравнивали длину очереди «до» и «после» — и операции, добавленные за время запроса, оставались висеть.
    // Без продвижения (ответ без результатов) и без новых — не по кругу.
    var progressed = Object.keys(byId).length > 0, again = flushAgain;
    flushAgain = false;
    if (current && (progressed || again) && outbox().some(function (x) { return !x.error; })) flushOutbox();
    flushCancels();
  }, function (msg, kind) {
    clearTimeout(watchdog);
    if (seq !== flushSeq) return; // сторож уже отправил заново — этот запрос больше не в счёт
    flushing = false;
    flushAgain = false; // всё неотправленное уйдёт следующей попыткой целиком
    var ids = sendingIds;
    sendingIds = [];
    // не ушли — теперь они «ждали связи»: когда отправятся, скажем об этом
    outbox(outbox().map(function (x) { return ids.indexOf(x.form.id) > -1 ? Object.assign({}, x, { off: true }) : x; }));
    updateNetBar();
    refreshHistory();
    // сервер не ответил вовремя: операции, возможно, уже записаны — повтор безопасен (сервер узнает их по id)
    if (kind === "timeout") setTimeout(flushOutbox, QUEUE_RETRY_MS);
    else if (!noAnswer(kind)) toast(t("q.sendFailed", { msg: msg }), true);
  }, { keepalive: true });
}
// страницу снова открыли (вернулись из другого приложения) — неотправленное отправляем сразу
document.addEventListener("visibilitychange", function () { if (!document.hidden) setTimeout(function () { flushOutbox(); }, 500); });
// телефон снова в сети — сразу пробуем загрузить; пропала сеть — сразу показываем значок «Нет связи»
window.addEventListener("online", function () { load(); });
window.addEventListener("offline", function () { setOnline(false); });
