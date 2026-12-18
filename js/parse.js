// Разбор СМС и уведомлений банка: сумма, валюта, магазин. Только здесь, на странице: сервер получает готовые
// сумму, валюту и магазин. Настраивать формат банка не нужно — три слоя по очереди:
//   1) выученные форматы: каждое подтверждённое «Сохранить» запоминает, где в сообщении этого банка стоит сумма
//      и магазин (learnFormat ниже), и следующие сообщения того же вида разбираются точно;
//   2) известный формат (Placeno kart.br. … / … / RSD 1,234.56 / Raspolozivo …);
//   3) общий разбор для любого банка: все суммы с валютой из текста получают баллы по словам вокруг
//      (остаток, комиссия — минус; оплата, покупка — плюс), побеждает лучшая.
// Без lookbehind и прочих новинок — старый Safari.

// ---------- числа ----------
// число из строки: "1 234,50", "1.234,50", "1,234.50", "-350" и т.п.
function parseNumber(raw) {
  var s = String(raw).replace(/[\s  '’]/g, "");
  var lastDot = s.lastIndexOf("."), lastComma = s.lastIndexOf(",");
  if (lastDot > -1 && lastComma > -1) {
    if (lastComma > lastDot) s = s.replace(/\./g, "").replace(",", ".");
    else s = s.replace(/,/g, "");
  } else if (lastComma > -1) {
    var commas = (s.match(/,/g) || []).length;
    if (commas > 1 || s.length - lastComma - 1 === 3) s = s.replace(/,/g, "");
    else s = s.replace(",", ".");
  } else if (lastDot > -1) {
    var dots = (s.match(/\./g) || []).length;
    if (dots > 1 || s.length - lastDot - 1 === 3) s = s.replace(/\./g, "");
  }
  return Number(s);
}
// сумма в тексте: с разделителями тысяч ("1 234,50", "1.234,50", "1'234") или без
var NUM_SRC = "\\d{1,3}(?:[ .,'’]\\d{3})+(?:[.,]\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?";

// все числа текста, которые могут быть суммой: { start, end, text, value }.
// Не суммы: маска карты (*1234, х1234, 1234_5678), дата (01.12.2026, 01/12), время (12:30), номер с дефисом.
function numbersIn(t) {
  var re = new RegExp(NUM_SRC, "g"), out = [], m;
  while ((m = re.exec(t))) {
    var s = m.index, e = s + m[0].length, txt = m[0];
    // разделитель тысяч пробелом не должен склеить две суммы через пробел («500 1 234») — доверяем, как раньше
    var b = t.charAt(s - 1), b2 = t.charAt(s - 2), a = t.charAt(e), a2 = t.charAt(e + 1);
    var masked = /[*•#_xXхХ№]/.test(b) || (b === " " && /[*•]/.test(b2));
    var dateLike = (/[.\/:\-]/.test(b) && /\d/.test(b2)) || (/[.\/:\-_]/.test(a) && /\d/.test(a2)) || /^\d{1,2}[.,]\d{2}$/.test(txt) && a === "." ;
    if (masked || dateLike || /\d/.test(b) || /[_]/.test(a)) continue;
    var v = parseNumber(txt);
    if (isFinite(v) && v > 0) out.push({ start: s, end: e, text: txt, value: v });
  }
  return out;
}

// ---------- валюты ----------
// Как пишут валюту в сообщениях банков → код. Коды из списка валют пользователя добавляются сами.
var CUR_ALIASES = {
  "₽": "RUB", "руб": "RUB", "рублей": "RUB", "рубля": "RUB", "рубль": "RUB", "руб.": "RUB", "р.": "RUB", "р": "RUB", "rur": "RUB", "rub": "RUB",
  "€": "EUR", "eur": "EUR", "евро": "EUR", "euro": "EUR", "euros": "EUR",
  "$": "USD", "us$": "USD", "usd": "USD", "долл": "USD", "долл.": "USD",
  "£": "GBP", "gbp": "GBP",
  "din": "RSD", "din.": "RSD", "dinara": "RSD", "динара": "RSD", "динар": "RSD", "дин": "RSD", "дин.": "RSD", "рсд": "RSD", "rsd": "RSD",
  "₸": "KZT", "тг": "KZT", "тг.": "KZT", "тенге": "KZT",
  "₴": "UAH", "грн": "UAH", "грн.": "UAH",
  "₾": "GEL", "лари": "GEL", "֏": "AMD", "драм": "AMD",
  "₺": "TRY", "zł": "PLN", "kč": "CZK", "huf": "HUF",
  "лв": "BGN", "лв.": "BGN", "ден": "MKD", "ден.": "MKD",
  "бел.руб": "BYN", "byn": "BYN", "сум": "UZS", "сом": "KGS",
  "¥": "JPY", "₩": "KRW", "₹": "INR", "฿": "THB", "₫": "VND", "chf": "CHF", "fr.": "CHF"
};
// какую валюту обозначает слово рядом с числом ("" — не валюта)
function curCode(tok) {
  var w = String(tok || "").toLowerCase();
  if (!w) return "";
  if (Object.prototype.hasOwnProperty.call(CUR_ALIASES, w)) return CUR_ALIASES[w];
  var up = w.toUpperCase();
  if (/^[A-Z]{3}$/.test(up) && (state.currencies.indexOf(up) > -1 || ISO_COMMON.indexOf(up) > -1)) return up;
  return "";
}
var ISO_COMMON = ["RUB", "EUR", "USD", "GBP", "RSD", "CHF", "KZT", "UAH", "GEL", "AMD", "TRY", "PLN", "CZK", "HUF", "BGN",
  "BAM", "MKD", "BYN", "UZS", "KGS", "AZN", "MDL", "RON", "SEK", "NOK", "DKK", "JPY", "CNY", "KRW", "INR", "THB", "VND",
  "AED", "ILS", "CAD", "AUD", "HRK", "ALL", "MNT", "TJS"];

// валюта прямо перед числом или сразу после него: { code, start, end } или null
function curNear(t, n) {
  var after = t.slice(n.end, n.end + 12).match(/^\s?([^\s\d.,;:\/()]{1,8}\.?)/);
  if (after) {
    var tok = after[1], c = curCode(tok) || curCode(tok.replace(/\.$/, ""));
    if (c) return { code: c, start: n.end, end: n.end + after[0].length };
  }
  var before = t.slice(Math.max(0, n.start - 12), n.start).match(/([^\s\d.,;:\/()]{1,8}\.?)\s?$/);
  if (before) {
    var tok2 = before[1], c2 = curCode(tok2) || curCode(tok2.replace(/\.$/, ""));
    if (c2) return { code: c2, start: n.start - before[0].length, end: n.start };
  }
  return null;
}

// ---------- слова банков ----------
// на нескольких языках: русский, сербский/хорватский, английский, немецкий, испанский
var W_BALANCE = /(остат|баланс|доступн|ostat|balans|dostupn|лимит|raspolo[zž]|stanje|saldo|balance|bal\b|avail|available|limit|verf[üu]gbar|kontostand|disponible)/i;
var W_FEE = /(комисс|provizij|naknad|\bfee\b|commission|geb[üu]hr|comisi[oó]n)/i;
var W_SPEND = /(списан|покупк|оплат|снят|расход|перевод|платеж|платёж|spisan|pokupk|oplat|pla[cć]en|kupovin|isplat|tro[sš]ak|placanje|pla[cć]anje|purchase|payment|paid|spent|debit|withdraw|charge|transaction|kauf|zahlung|abbuchung|compra|pago|cargo|iznos|сумма|amount|betrag|importe)/i;
var W_INCOME = /(зачисл|пополн|возврат|поступ|получен|перевод от|zachisl|popoln|vozvrat|uplat|priliv|odobren|povra[ćt]|refund|credited|received|deposit|incoming|gutschrift|eingang|ingreso|abono|devoluci)/i;
// слова, которые не могут быть названием магазина
var W_NOT_MERCHANT = /(карт|kartic|kart\.|card|karte|tarjeta|счет|сч[её]т|račun|racun|account|konto|cuenta|остат|баланс|balance|saldo|raspolo|stanje|доступн|avail|verf[üu]gbar|disponible)/i;
// слова-указатели на магазин: «магазин: X», «Trgovac: X», «at X», «bei X»
var MERCHANT_KEYS = /(?:trgovac|prodajno mesto|mesto|kod|merchant|магазин|место|торговец|получатель|payee|h[äa]ndler|comercio)\s*[:\-]?\s*([^\n,;\/|]{2,60})/i;
var MERCHANT_AT = /(?:^|[\s(])(?:at|u|в|bei|en|@)\s+([A-ZА-ЯЁ0-9][^\n,;\/|]{1,60})/;

// похоже ли на сообщение банка — по словам из сообщений банков (для подсказки «не получилось разобрать»
// и для фильтра текста из буфера обмена)
function looksLikeBankText(text) {
  var s = withoutLinks(text);
  return /\bpla[cć]eno\b|kart\.?\s*br|raspolo/i.test(s) ||
    ((W_SPEND.test(s) || W_INCOME.test(s)) && (W_NOT_MERCHANT.test(s) || /\d/.test(s)));
}

// ---------- магазин ----------
// Те же правила, что normalizeMerchant_ на сервере: по этим ключам сервер присылает категории магазинов.
var MERCHANT_MAX = 100; // длина названия; сервер присылает своё значение в init (limits)
function normalizeMerchant(name) {
  return String(name || "").replace(/\s+/g, " ").trim().replace(/^[=+\-@'\s]+/, "").slice(0, MERCHANT_MAX).toUpperCase();
}
// категория, которую магазин получил в прошлый раз (только подсказка).
// Нет точного совпадения — ищем ту же сеть: «BENU APOTEKA 768» → как у «BENU APOTEKA 112», «213 - MAXI 756» → как у
// «MAXI 112 BEOGRAD». Сначала по названию сети (merchantChain), потом по первому слову (не короче MERCHANT_WORD_MIN букв).
// Если у магазинов сети разные категории — берём ту, что встречается чаще; поровну — не подсказываем.
var MERCHANT_WORD_MIN = 4;
function merchantCategory(merchant) {
  var key = normalizeMerchant(merchant);
  if (!key) return "";
  if (Object.prototype.hasOwnProperty.call(state.merchants, key)) return String(state.merchants[key]);
  var ix = merchantIndex(), chain = merchantChain(key), word = merchantWord(chain);
  return chain && ix.chains[chain] ? topCategory(ix.chains[chain]) : word && ix.words[word] ? topCategory(ix.words[word]) : "";
}
// Магазин только что сохранили с категорией — запоминаем сразу (сервер записывает то же в лист Merchants, но справочники
// страница берёт с сервера только при открытии): следующий чек, счёт или СМС того же магазина получит категорию
// и в этот же раз. Новый объект — чтобы указатель сетей (merchantIndex) пересчитался.
function rememberMerchant(merchant, categoryId) {
  var key = normalizeMerchant(merchant);
  if (!key || !categoryId || String(state.merchants[key]) === String(categoryId)) return;
  var m = Object.assign({}, state.merchants);
  m[key] = String(categoryId);
  state.merchants = m;
  if (typeof cacheInit === "function") cacheInit({ merchants: m }); // и в справочники на телефоне — до ответа сервера при следующем открытии
}
// название сети: слова до первого слова с цифрами (номер магазина, кассы, адреса); цифры и знаки в начале пропускаем.
// «BENU APOTEKA 768» → «BENU APOTEKA», «MAXI 112 BEOGRAD» → «MAXI», «213 - MAXI 756» → «MAXI», «DECATHLON P-2585 BEOGR» → «DECATHLON»
function merchantChain(key) {
  var out = [], started = false;
  String(key || "").split(" ").some(function (w) {
    var hasDigit = /\d/.test(w), letters = /[A-ZА-ЯЁČĆŠŽĐ]/.test(w);
    if (!started) { if (hasDigit || !letters) return false; started = true; }
    if (hasDigit) return true;
    if (letters) out.push(w.replace(/^[^A-ZА-ЯЁČĆŠŽĐ0-9]+|[^A-ZА-ЯЁČĆŠŽĐ0-9]+$/g, ""));
    return false;
  });
  return out.filter(Boolean).join(" ");
}
function merchantWord(chain) {
  var w = String(chain || "").split(" ")[0] || "";
  return w.length >= MERCHANT_WORD_MIN ? w : "";
}
// сети и первые слова всех известных магазинов → { категория: сколько магазинов }; пересчитываем, когда пришли новые магазины
var merchantIx = { src: null, chains: {}, words: {} };
function merchantIndex() {
  if (merchantIx.src === state.merchants) return merchantIx;
  var chains = {}, words = {};
  Object.keys(state.merchants || {}).forEach(function (k) {
    var cat = String(state.merchants[k]), ch = merchantChain(k), w = merchantWord(ch);
    if (ch) { chains[ch] = chains[ch] || {}; chains[ch][cat] = (chains[ch][cat] || 0) + 1; }
    if (w) { words[w] = words[w] || {}; words[w][cat] = (words[w][cat] || 0) + 1; }
  });
  merchantIx = { src: state.merchants, chains: chains, words: words };
  return merchantIx;
}
// (не pickCategory: так называется выбор категории в форме, form.js — одноимённая функция перекрывала эту,
// и в форму вместо категории попадал объект подсчёта — сервер отвечал «Неизвестная категория»)
function topCategory(counts) {
  var best = "", n = 0, tie = false;
  Object.keys(counts).forEach(function (c) {
    if (counts[c] > n) { best = c; n = counts[c]; tie = false; } else if (counts[c] === n) tie = true;
  });
  return tie ? "" : best;
}
// годится ли кусок текста в названия магазина: есть буквы, не дата/сумма/карта/остаток
function merchantLike(s) {
  s = String(s || "").trim().replace(/[\s.:,;\-]+$/, "");
  if (s.length < 2 || s.length > 60) return "";
  var letters = (s.match(/[A-Za-zА-Яа-яЁёČčĆćŠšŽžĐđ]/g) || []).length;
  if (letters < 2 || letters < s.replace(/\s/g, "").length * 0.4) return "";
  if (W_NOT_MERCHANT.test(s) || W_BALANCE.test(s) || W_SPEND.test(s) && s.split(/\s+/).length < 2) return "";
  if (curCode(s)) return "";
  return s;
}
// t — текст без остатка; skip — [start, end) суммы с валютой, которая уже выбрана
function extractMerchant(t, skip) {
  // найденное после слова-указателя: обрезаем на выбранной сумме («bei REWE GMBH: 23,47 EUR» → «REWE GMBH»)
  function fromMatch(m) {
    if (!m) return "";
    var cap = m[1], s = m.index + m[0].length - cap.length;
    if (skip) {
      if (s >= skip[0] && s < skip[1]) return "";
      if (s < skip[0] && s + cap.length > skip[0]) cap = cap.slice(0, skip[0] - s);
    }
    return merchantLike(cutMerchant(cap));
  }
  function outside(len, idx) { return !skip || idx + len <= skip[0] || idx >= skip[1]; }
  // 1) после слова-указателя
  var c = fromMatch(t.match(MERCHANT_KEYS)) || fromMatch(t.match(MERCHANT_AT));
  if (c) return normalizeMerchant(c);
  // 2) сообщение из частей через «/», «|», «;» или строки: первая часть, похожая на название (не первая — там тип операции)
  var parts = t.split(/[\/|;\n]/);
  if (parts.length >= 3) {
    var pos = 0;
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i], s = pos; pos += p.length + 1;
      if (i === 0 || !outside(p.length, s)) continue;
      c = merchantLike(p);
      if (c && !/\d{1,3}[.,]\d{2}\b/.test(p)) return normalizeMerchant(c);
    }
  }
  // 3) в обычном тексте — подряд идущие слова ЗАГЛАВНЫМИ (PYATEROCHKA, YANDEX*TAXI, LIDL 1234), если весь текст не заглавный
  if (/[a-zа-яё]/.test(t)) {
    var re = /(?:^|[\s(])((?:(?:[A-ZА-ЯЁ][A-ZА-ЯЁ0-9*.&'\-_]*|\d+),?(?:\s+|$)){1,5})/g, best = "", m;
    while ((m = re.exec(t))) {
      var cand = m[1].trim(), idx = m.index + m[0].length - m[1].length, lead;
      // код валюты в начале или в конце («RSD, MAXI 112», «SHOP RSD») — не часть названия
      while ((lead = cand.match(/^(\S+?)[,.]?\s+/)) && (curCode(lead[1]) || /^\d+$/.test(lead[1]))) { cand = cand.slice(lead[0].length); idx += lead[0].length; }
      cand = cand.replace(/\s+(\S+?)[,.]?$/, function (x, w) { return curCode(w) ? "" : x; });
      if (!outside(cand.length, idx)) continue;
      var words = cand.split(/\s+/).filter(function (w) { w = w.replace(/[,.]+$/, ""); return /[A-ZА-ЯЁ]{2,}/.test(w) && !curCode(w) && !/^(SMS|PIN|OTP|POS|MIR|VISA|MC|ATM|ID)$/.test(w); });
      if (!words.length) continue;
      cand = merchantLike(cand.replace(/[,.]+$/, "").replace(/^(?:\d+\s+)+|(?:\s+\d+)+$/g, ""));
      if (cand && cand.length > best.length) best = cand;
    }
    if (best) return normalizeMerchant(best);
  }
  return "";
}
// название до первой суммы, даты, «Баланс» и т.п.; без хвоста «on 01/12», «dana 01.12», «, 12:30»
function cutMerchant(s) {
  s = String(s || "").split(/\s(?:\d{1,2}[.\/]\d{1,2}|\d{1,2}:\d{2})|\s(?=\d[\d\s.,]*\s?[^\s\d]{1,4}\b)/)[0]
    .replace(new RegExp("\\s(?:" + W_BALANCE.source.slice(1, -1) + ")[\\s\\S]*$", "i"), "");
  return s.replace(/\s+(?:on|am|el|dana|od|от|from)(?:\s+\d[\d.\/]*)?\s*$/i, "").replace(/[\s.:,;\-]+$/, "").trim();
}

// ---------- общий разбор: баллы ----------
// Кусок текста перед числом в пределах той же фразы: по нему понятно, что это за сумма.
function clauseBefore(t, pos) {
  var s = t.slice(Math.max(0, pos - 40), pos);
  var cut = Math.max(s.lastIndexOf(";"), s.lastIndexOf("\n"), s.lastIndexOf("|"), s.lastIndexOf("/"), s.lastIndexOf(". "));
  return cut > -1 ? s.slice(cut + 1) : s;
}
function scoreCandidates(t) {
  var nums = numbersIn(t), list = [];
  nums.forEach(function (n, i) {
    var cur = curNear(t, n);
    var from = cur ? Math.min(cur.start, n.start) : n.start, to = cur ? Math.max(cur.end, n.end) : n.end;
    var ctx = clauseBefore(t, from), score = cur ? 0 : -6;
    if (!cur && !/(сумм|iznos|amount|betrag|importe)\s*:?\s*$/i.test(ctx)) return; // число без валюты — только после «Сумма:»
    if (W_BALANCE.test(ctx)) score -= 10;
    if (W_FEE.test(ctx)) score -= 4;
    if (W_SPEND.test(ctx) || W_INCOME.test(ctx)) score += 3;
    if (cur && state.currencies.indexOf(cur.code) > -1) score += 2;
    score -= i * 0.1; // при прочих равных — первая сумма в сообщении
    list.push({ n: n, cur: cur, start: from, end: to, score: score });
  });
  list.sort(function (a, b) { return b.score - a.score; });
  return list;
}
// поступление или расход: ближайшее слово перед суммой, иначе — есть ли слово поступления где-то в тексте
function isIncome(t, pos) {
  var before = t.slice(0, pos), lastIn = -1, lastOut = -1, m, re;
  re = new RegExp(W_INCOME.source, "gi"); while ((m = re.exec(before))) lastIn = m.index;
  re = new RegExp(W_SPEND.source, "gi"); while ((m = re.exec(before))) { if (!/^(сумм|iznos|amount|betrag|importe)/i.test(m[0])) lastOut = m.index; }
  if (lastIn > -1 || lastOut > -1) return lastIn >= lastOut; // «Перевод от …» — поступление, хоть в нём и «перевод»
  return W_INCOME.test(t);
}

// ---------- известный формат ----------
// пример (выдуманный): Placeno kart.br. 123456_0000 / MP001 PRODAVNICA BG / Beograd RS / RSD 1,234.56 / Raspolozivo: RSD 10,000.00
function parseKnownFormat(t) {
  var parts = t.split("/").map(function (s) { return s.trim(); }).filter(Boolean);
  if (!/^plac[ae]no\b/i.test(parts[0] || "") || parts.length < 4) return null;
  for (var i = 2; i < parts.length; i++) {
    if (/^raspolo/i.test(parts[i])) break;
    var am = parts[i].match(/^([A-Za-z]{3})\s*([\d.,\s]+)$/) || parts[i].match(/^([\d.,\s]+)\s*([A-Za-z]{3})$/);
    if (!am) continue;
    var codeFirst = /^[A-Za-z]/.test(am[1]);
    var value = parseNumber(codeFirst ? am[2] : am[1]);
    if (isFinite(value) && value !== 0)
      return { amount: -Math.abs(value), currencyId: (codeFirst ? am[1] : am[2]).toUpperCase(), merchant: normalizeMerchant(parts[1]), src: "known" };
  }
  return null;
}

// ---------- выученные форматы ----------
// Формат — где в сообщении сумма и магазин: несколько слов перед и после них (цифры в них — любые: \d+),
// валюта и знак, которые пользователь подтвердил, и «отпечаток» — постоянные слова этого банка.
// Хранятся только на этом телефоне ("smsFormats"); самих сумм, названий магазинов и номеров карт в них нет.
var FORMAT_MAX = 30;
function smsFormats(list) {
  if (list === undefined) {
    try { var l = JSON.parse(store("smsFormats") || "[]"); return Array.isArray(l) ? l.filter(function (f) { return f && f.p != null && f.c; }) : []; }
    catch (e) { return []; }
  }
  list.sort(function (a, b) { return (b.u || 0) - (a.u || 0); });
  store("smsFormats", list.length ? JSON.stringify(list.slice(0, FORMAT_MAX)) : null);
}
function escRe(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
// текст → кусок регулярки: цифры любые, пробелы любые
// В тексте для якорей все суммы заменены знаком NUM_MARK (той же длины — позиции не сдвигаются):
// в регулярке это снова «любая сумма», а прочие цифры (маска карты, время) — «любые цифры».
var NUM_MARK = "\u0001";
function maskNumbers(t) {
  var out = t;
  numbersIn(t).forEach(function (n) { out = out.slice(0, n.start) + new Array(n.end - n.start + 1).join(NUM_MARK) + out.slice(n.end); });
  return out;
}
function anchorRe(s) {
  return String(s).split(/\u0001+/).map(function (part) {
    return escRe(part).replace(/\d+/g, "\\d+").replace(/\s+/g, "\\s+");
  }).join("(?:" + NUM_SRC + ")");
}
// до 2 слов перед позицией в той же строке ("^" — начало строки)
function wordsBefore(t, pos) {
  var line = t.slice(0, pos).split("\n").pop();
  var m = line.match(/(\S+\s*){0,2}$/), s = m ? m[0] : "";
  return s.trim() ? s.replace(/\s+$/, "") : "";
}
// до 1 слова после позиции в той же строке
function wordsAfter(t, pos) {
  var line = t.slice(pos).split("\n")[0];
  var m = line.match(/^\s*(\S+)/);
  return m ? m[1] : "";
}
// постоянные слова сообщения (без названия магазина) — чтобы формат одного банка не ловил сообщения другого
function fingerprint(t, merchant) {
  var skip = String(merchant || "").toLowerCase();
  var seen = {}, out = [];
  (t.toLowerCase().match(/[a-zа-яёčćšžđ]{3,}/g) || []).forEach(function (w) {
    if (seen[w] || (skip && skip.indexOf(w) > -1)) return;
    seen[w] = 1; out.push(w);
  });
  return out.slice(0, 12);
}
function fingerprintOk(t, f) {
  if (!f || !f.length) return true;
  var low = t.toLowerCase(), hit = f.filter(function (w) { return low.indexOf(w) > -1; }).length;
  return hit >= Math.ceil(f.length * 0.6);
}
function amountRegex(f) {
  return new RegExp((f.p ? f.p + "\\s*" : "(?:^|\\n|[^\\d.,])") + "(" + NUM_SRC + ")" + (f.s ? "\\s*" + f.s : "(?![\\d.,]\\d)"), "i");
}
function merchantRegex(f) {
  return new RegExp(f.mb + "\\s*([^\\n]+?)\\s*(?:" + (f.ma ? f.ma : "\\n|$") + ")", "i");
}
function parseByFormats(t) {
  var list = smsFormats();
  for (var i = 0; i < list.length; i++) {
    var f = list[i], m;
    if (!fingerprintOk(t, f.f)) continue;
    try { m = t.match(amountRegex(f)); } catch (e) { continue; }
    if (!m) continue;
    var v = parseNumber(m[1]);
    if (!isFinite(v) || v <= 0) continue;
    var merchant = "", mm = null;
    if (f.mb) { try { mm = t.match(merchantRegex(f)); } catch (e) {} }
    if (mm && merchantLike(mm[1])) merchant = normalizeMerchant(merchantLike(mm[1]));
    else { var s = m.index + m[0].indexOf(m[1]); merchant = extractMerchant(withoutBalance(t), [s, s + m[1].length]); }
    return { amount: f.g > 0 ? v : -v, currencyId: f.c, merchant: merchant, src: "learned", fmt: i };
  }
  return null;
}

// Пользователь нажал «Сохранить» на операции из сообщения банка: запоминаем, где в этом сообщении была сумма
// (и магазин, если он был показан), с подтверждёнными валютой и знаком. Сумму пользователь мог поправить —
// тогда ищем в тексте именно её; нет её в тексте — ничего не учим.
// Формат, который уже разобрал сообщение верно, только поднимаем выше; разобрал неверно — заменяем новым.
function learnFormat(text, form) {
  try {
    var t = cleanText(text), want = Math.abs(Number(form.amount));
    if (!t || !want || !form.currencyId) return;
    var r = parseBankText(text), list = smsFormats(), now = Date.now();
    var same = r && Math.abs(r.amount) === want && r.currencyId === form.currencyId && (r.amount > 0) === (form.amount > 0);
    if (r && r.src === "learned") {
      if (same) { list[r.fmt].u = now; smsFormats(list); return; }
      list.splice(r.fmt, 1); // этот формат ошибся на этом сообщении — выучим заново
    } else if (same && r && r.src === "known") return; // известный формат и так разбирает точно
    // где в тексте подтверждённая сумма: предпочитаем ту, что выбрал общий разбор, потом — с валютой рядом
    var cands = numbersIn(t).filter(function (n) { return n.value === want; });
    if (!cands.length) return;
    var pick = cands.filter(function (n) { return curNear(t, n); })[0] || cands[0];
    var best = scoreCandidates(withoutBalance(t))[0];
    if (best && best.n.value === want) cands.forEach(function (n) { if (n.start === best.n.start) pick = n; });
    // магазин — только тот, что был показан пользователю и сохранён вместе с операцией
    var merchant = normalizeMerchant(form.merchant), at = -1;
    if (merchant) {
      var up = t.toUpperCase();
      if (up.length === t.length) at = up.indexOf(merchant);
    }
    var tm = maskNumbers(t), mEnd = at + merchant.length;
    // якоря суммы — без названия магазина: оно у каждой покупки своё
    var pre = wordsBefore(tm, pick.start), suf = wordsAfter(tm, pick.end);
    if (at > -1 && mEnd <= pick.start && mEnd > pick.start - pre.length - 1) pre = tm.slice(mEnd, pick.start).trim();
    if (at > -1 && at >= pick.end && at < pick.end + 1 + suf.length) suf = "";
    if (!pre && !suf) return; // сообщение из одной суммы — учить не на чем
    var f = { p: pre ? anchorRe(pre) : "", s: suf ? anchorRe(suf) : "", c: form.currencyId, g: form.amount > 0 ? 1 : -1, u: now };
    if (at > -1) {
      var mb = wordsBefore(tm, at), ma = wordsAfter(tm, mEnd);
      if (mb) { f.mb = anchorRe(mb); f.ma = ma ? anchorRe(ma) : ""; }
    }
    f.f = fingerprint(t, merchant);
    amountRegex(f); if (f.mb) merchantRegex(f); // проверка, что регулярки собираются
    list = list.filter(function (x) { return x.p !== f.p || x.s !== f.s || x.mb !== f.mb; });
    list.unshift(f);
    smsFormats(list);
  } catch (e) {}
}

// ---------- разбор ----------
// ссылки и адреса почты убираем: в них бывают цифры и слова вроде «uplata» («…/nalogzauplatu.pdf»), а суммой они не бывают
function withoutLinks(text) { return String(text || "").replace(/\b(?:https?:\/\/|www\.)\S+|\S+@\S+\.\S+/gi, " "); }
function cleanText(text) { return withoutLinks(text).replace(/[  \t]+/g, " ").replace(/\r/g, "").trim(); }
// остаток на счёте и всё после него — никогда не сумма траты и не магазин (Raspoloživo: …, Остаток: …)
function withoutBalance(t) {
  var m = t.match(/(?:^|[\s\/|;.,(])(?:raspolo[žz]ivo|остаток|доступно|ostatok|balans|dostupno|balance|bal:|avail|saldo|stanje|verf[üu]gbar|disponible)/i);
  return m && m.index > 0 ? t.slice(0, m.index) : t;
}

// { amount, currencyId, merchant, src } или null; amount < 0 — расход
function parseBankText(text) {
  var t = cleanText(text);
  if (!t) return null;
  var r = parseByFormats(t) || parseKnownFormat(t);
  if (r) return r;
  var cands = scoreCandidates(t), best = cands[0];
  if (!best || best.score <= -5) return null;
  var currencyId = best.cur ? best.cur.code : "";
  var amount = isIncome(t, best.start) ? best.n.value : -best.n.value;
  var body = withoutBalance(t);
  var merchant = extractMerchant(body, best.end <= body.length ? [best.start, best.end] : null);
  return { amount: amount, currencyId: currencyId, merchant: merchant, src: "auto" };
}
