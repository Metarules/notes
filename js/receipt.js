// Чеки: QR сербского фискального чека и текст чека с фото → сумма, валюта, магазин, дата покупки.
// Только разбор — без экрана (экран сканера — scan.js). Как и разбор СМС, всё разбирается здесь, на странице:
// сервер только приносит название магазина с сайта Налоговой (apiScanQr), а текст фото распознаётся на телефоне (scan.js).
// Без lookbehind и прочих новинок — старый Safari.

// ---------- QR сербского фискального чека ----------
// В QR — адрес проверки на сайте Налоговой: https://suf.purs.gov.rs/v/?vl=<base64>. Сумма и время покупки есть
// в самом vl (формат SUF): сумма — 8 байт с 25-го (little-endian, в десятитысячных долях динара), время — 8 байт
// с 33-го (big-endian, миллисекунды), тип операции — байт 42 (0 — продажа, 1 — возврат). Поэтому сумма и дата
// видны сразу, даже без связи; название магазина приносит сервер с сайта Налоговой.
// Кассы пишут адрес и с портом («https://suf.purs.gov.rs:443/v/?vl=…») — принимаем оба, серверу отдаём без порта (sufUrl)
var SUF_RE = /^https?:\/\/suf\.purs\.gov\.rs(?::443)?\/v\/?\?(?:[^#\s]*&)?vl=([^&#\s]+)/i;
var SUF_MIN_BYTES = 572, SUF_MAX_BYTES = 848; // длина vl по описанию формата
var SUF_FIRST_MS = Date.UTC(2021, 0, 1);       // раньше электронной фискализации чеков не было
function isSufUrl(s) { return SUF_RE.test(String(s || "").trim()); }
function sufUrl(s) { return String(s || "").trim().replace(/^https?:\/\/suf\.purs\.gov\.rs(?::443)?\//i, "https://suf.purs.gov.rs/"); }
// { amount, currencyId: "RSD", at } или null; amount < 0 — покупка, > 0 — возврат
function decodeSufUrl(url) {
  var m = SUF_RE.exec(String(url || "").trim());
  if (!m) return null;
  var bin;
  try { bin = atob(decodeURIComponent(m[1])); } catch (e) { return null; } // «+» в vl — часть base64, а не пробел
  if (bin.length < SUF_MIN_BYTES || bin.length > SUF_MAX_BYTES) return null;
  function b(o) { return bin.charCodeAt(o) & 255; }
  function u32le(o) { return b(o) + b(o + 1) * 256 + b(o + 2) * 65536 + b(o + 3) * 16777216; }
  function u32be(o) { return b(o) * 16777216 + b(o + 1) * 65536 + b(o + 2) * 256 + b(o + 3); }
  var amount = Math.round((u32le(25) + u32le(29) * 4294967296) / 100) / 100;
  var ms = u32be(33) * 4294967296 + u32be(37);
  if (!(amount > 0) || !(ms >= SUF_FIRST_MS) || ms > Date.now() + 86400000) return null;
  return { amount: b(42) === 1 ? amount : -amount, currencyId: "RSD", at: new Date(ms).toISOString() };
}

// ---------- QR для оплаты счёта (NBS IPS QR) ----------
// На счетах в Сербии (Инфостан, EPS, телефон, налоги) — QR для оплаты по стандарту Народного банка:
// «K:PR|V:01|C:1|R:<счёт>|N:<получатель, переносы строк — адрес>|I:RSD3596,13|P:<плательщик>|SF:…|S:<назначение>|RO:…».
// Берём получателя (первая строка N — название), сумму и валюту (I). Плательщика (P — имя и адрес) не трогаем.
var IPS_RE = /^K:(PR|PT|PK|EK)\|/;
function isIpsQr(s) { return IPS_RE.test(String(s || "").trim()); }
// { amount, currencyId, merchant, at: "" } или null (суммы в коде нет — тоже null: заполнять нечего)
function decodeIpsQr(text) {
  var s = String(text || "").trim();
  if (!IPS_RE.test(s)) return null;
  var f = {};
  s.split("|").forEach(function (part) {
    var i = part.indexOf(":");
    if (i > 0) f[part.slice(0, i).trim().toUpperCase()] = part.slice(i + 1);
  });
  var m = /^([A-Z]{3})\s*(\d+(?:,\d{1,2})?)$/.exec(String(f.I || "").trim());
  if (!m) return null;
  var amount = Number(m[2].replace(",", "."));
  if (!(amount > 0)) return null;
  var name = String(f.N || "").split(/\r?\n/)[0].replace(/\s+/g, " ").trim();
  return { amount: -amount, currencyId: m[1], merchant: name.slice(0, MERCHANT_MAX), at: "" };
}

// ---------- текст чека с фото ----------
// Итог чека: строка со словом «итого» на любом из языков. Сильные слова (к оплате, zu zahlen, za uplatu…) важнее
// общих (total, ukupno, summe). Строки с налогом, скидкой, сдачей, наличными — не итог.
var R_TOTAL_STRONG = /(za uplatu|za pla[cć]anje|ukupno za pla[cć]anje|ukupan iznos|укупан износ|к оплате|итого к оплате|amount due|balance due|grand total|total to pay|zu zahlen|endbetrag|gesamtbetrag|importe total|total a pagar|totale complessivo|à payer|do zap[lł]aty|k úhradě|fizetendő|ödenecek)/i;
var R_TOTAL = /(ukupno|укупно|итого|итог|всего|total|summe|gesamt|betrag|totale|razem|suma|celkem|összesen|toplam|σύνολο|spolu)/i;
var R_NOT_TOTAL = /(sub\s?-?total|zwischensumme|me[dđ]uzbir|међузбир|pdv|ндс|ддс|mwst|\bust\b|\bvat\b|\btax|porez|порез|\btva\b|\biva\b|\bbtw\b|\bdph\b|áfa|\bptu\b|\bkdv\b|rabat|popust|попуст|discount|rabatt|скидк|kusur|кусур|povra[cć]aj|change|rückgeld|wechselgeld|сдача|gotovina|готовина|наличн|\bcash\b|\bbar\b|gegeben|primljeno|uplaćeno|tip\b|trinkgeld|artikal|артикал|items?\b|stavk|kom\b)/i;
var R_REFUND = /(refundacij|рефундациј|povra[cć]aj robe|возврат|refund|storno|rückerstattung)/i;

// валюта: сначала явная (символ или код рядом с суммой, где угодно в чеке), иначе — по признакам страны чека
var RCPT_CUR_WORDS = { "ft": "HUF", "kč": "CZK", "kc": "CZK", "zł": "PLN", "zl": "PLN", "km": "BAM", "lei": "RON", "fr": "CHF", "chf": "CHF", "tl": "TRY", "€": "EUR", "eur": "EUR", "euro": "EUR", "rsd": "RSD", "din": "RSD", "дин": "RSD", "динара": "RSD", "dinara": "RSD" };
// признаки страны → валюта (каждый признак — +1; явная валюта весит больше, RCPT_EXPLICIT_W)
var RCPT_SIGNS = [
  ["RSD", /(\bpfr\b|\bпфр\b|\besir\b|\bесир\b|fiskalni ra[cč]un|фискални рачун|\+381|beograd|београд|novi sad|нови сад|\bniš\b|\bниш\b|kragujevac|subotica)/i],
  ["EUR", /(\bikof\b|\bjikr\b|\+382|podgorica|crna gora|\boib\b|\bjir\b|\bzki\b|\+385|\+386|\bmwst\b|\+43\b|\+49\b|\+33\b|\+39\b|\+34\b|\+30\b|\+31\b|\+32\b|\+351|\+352|\+353|\+356|\+357|\+358|\+359|\+370|\+371|\+372|\+421|\btva\b|\bbtw\b|φπα|\bддс\b)/i],
  ["CHF", /(\+41\b|schweiz|suisse|svizzera|zürich|z[uü]rich|genève|gen[eè]ve|\bbasel\b)/i],
  ["HUF", /(\báfa\b|összesen|fizetendő|\+36\b|budapest|nyugta)/i],
  ["CZK", /(\+420|celkem|praha|účtenka|k úhradě)/i],
  ["PLN", /(\bptu\b|razem|do zap[lł]aty|\+48\b|paragon fiskalny|warszawa|krak[oó]w)/i],
  ["BAM", /(\bjib\b|\+387|sarajevo|banja luka)/i],
  ["GBP", /(\+44\b|£|\blondon\b)/i],
  ["RUB", /(\bинн\b|кассовый чек|\bитог\b|\+7[\s(]|москва|санкт-петербург)/i],
  ["TRY", /(\bkdv\b|\+90\b|toplam|istanbul|i̇stanbul|ankara)/i],
  ["MKD", /(\+389|скопје|skopje)/i]
];
var RCPT_EXPLICIT_W = 3;
// Магазин: строки шапки чека, которые точно не название (ИНН, касса, адрес, телефон, сайт…)
var R_NOT_NAME = /(\bpib\b|\bпиб\b|\bpfr\b|\bпфр\b|\besir\b|\bесир\b|kasir|касир|кассир|ra[cč]un|рачун|fiskal|фискал|\btel\b|\bтел\b|phone|www\.|https?:|@|\bul\.|ulica|улица|bulevar|булевар|\bstr\.|stra(ß|ss)e|\bvia\b|\brue\b|avenue|\bинн\b|\bкпп\b|кассовый|чек\b|receipt|beleg|rechnung|quittung|\bvat\b|\bmwst\b|\bdatum\b|\bdate\b|\bвреме\b|\bvreme\b|\btime\b|\bbill?\b|\bguest\b|see you|thank|хвала|hvala|dovi[dđ]enja|довиђења|welcome|dobrodo[sš]l|review|\btips?\b|invoice|predra[cč]un|предрачун|\bsto\b|\btable\b|\broom\b|waiter|konobar|конобар|\border\b|porud[zž]bin|поруџбин|\btax\b)/i;
// шапка ресторанного счёта: «June Cafe ----- My Restaurant LLC» — вывеска и юрлицо через разделитель
var R_NAME_SPLIT = /\s*(?:["“”«»|]|[-–—+~=_*]{2,})\s*/;
var R_LEGAL = /\b(llc|ltd|inc|gmbh|d\.?o\.?o\.?|a\.?d\.?|doo|ооо|д\.?о\.?о\.?)\b|^pr\b|\bpr$/i;
var RCPT_HEAD_LINES = 8; // название ищем только в шапке чека
var RCPT_MAX_AGE_MS = 60 * 86400000; // дата старше — скорее ошибка распознавания (сервер тоже не берёт старше 60 дней)

function receiptLines(text) {
  return String(text || "").replace(/\r/g, "").split("\n").map(function (l) { return l.replace(/[  \t]+/g, " ").trim(); }).filter(Boolean);
}
// число итога в строке i (или в следующей, если распознавание перенесло его): последнее число строки
function totalInLine(lines, i) {
  var ns = numbersIn(lines[i]);
  if (ns.length) return ns[ns.length - 1];
  var next = lines[i + 1] || "";
  if (next && !R_TOTAL.test(next) && !R_NOT_TOTAL.test(next)) {
    var nn = numbersIn(next);
    if (nn.length) return nn[nn.length - 1];
  }
  return null;
}
function receiptTotal(lines) {
  var best = null;
  lines.forEach(function (l, i) {
    var strong = R_TOTAL_STRONG.test(l);
    if (!strong && !R_TOTAL.test(l)) return;
    if (!strong && R_NOT_TOTAL.test(l)) return;
    if (strong && /pdv|порез|porez|ндс|mwst|tax/i.test(l)) return; // «Укупан износ пореза» — налог, не итог
    var n = totalInLine(lines, i);
    if (!n) return;
    var score = (strong ? 4 : 2) + (/[.,]\d{2}$/.test(n.text) ? 1 : 0);
    if (!best || score > best.score || score === best.score && n.value > best.value) best = { score: score, value: n.value };
  });
  if (best) return best.value;
  // слова «итого» не нашлось — самая большая сумма с копейками (обычно это и есть итог)
  var max = 0;
  lines.forEach(function (l) {
    if (R_NOT_TOTAL.test(l)) return;
    numbersIn(l).forEach(function (n) { if (/[.,]\d{2}$/.test(n.text) && n.value > max) max = n.value; });
  });
  return max;
}
function receiptCurrency(text, lines) {
  var score = {};
  function add(code, w) { if (code) score[code] = (score[code] || 0) + w; }
  lines.forEach(function (l) {
    numbersIn(l).forEach(function (n) {
      var c = curNear(l, n);
      if (c) add(c.code, RCPT_EXPLICIT_W);
      else {
        // слова, которых нет в общем списке валют (Ft, Kč, zł, KM…), — только рядом с суммой
        var after = l.slice(n.end).match(/^\s?([^\s\d.,;:\/()]{1,6})/), before = l.slice(0, n.start).match(/([^\s\d.,;:\/()]{1,6})\s?$/);
        [after && after[1], before && before[1]].forEach(function (w) {
          w = String(w || "").toLowerCase().replace(/\.$/, "");
          if (Object.prototype.hasOwnProperty.call(RCPT_CUR_WORDS, w)) add(RCPT_CUR_WORDS[w], RCPT_EXPLICIT_W);
        });
      }
    });
  });
  if (/€/.test(text)) add("EUR", RCPT_EXPLICIT_W);
  RCPT_SIGNS.forEach(function (s) { if (s[1].test(text)) add(s[0], 1); });
  // Швейцария тоже пишет MwSt — её признаки важнее
  if (score.CHF && score.EUR && score.CHF >= 1) score.EUR -= 1;
  var codes = Object.keys(score).filter(function (c) { return score[c] > 0; }).sort(function (a, b) { return score[b] - score[a]; });
  if (!codes.length || codes.length > 1 && score[codes[1]] === score[codes[0]]) return "";
  return codes[0];
}
// название: сначала знакомый магазин (или его сеть), который встречается в тексте; иначе — первая подходящая строка шапки
function receiptMerchant(text, lines) {
  var up = " " + String(text).toUpperCase().replace(/\s+/g, " ") + " ", best = "";
  function has(name) { return name.length >= MERCHANT_WORD_MIN && up.indexOf(" " + name + " ") > -1; }
  Object.keys(state.merchants || {}).forEach(function (k) { if (k.length > best.length && has(k)) best = k; });
  if (!best) Object.keys(merchantIndex().chains).forEach(function (c) { if (c.length > best.length && has(c)) best = c; });
  if (best) return best;
  var head = lines.slice(0, RCPT_HEAD_LINES), loc = "";
  // сербский фискальный чек: «1108934-Roda Megamarket 345» — номер и название места продажи
  head.some(function (l) { var m = l.match(/^\d{5,}\s*-\s*(.+)$/); if (m && merchantLike(m[1])) { loc = m[1]; return true; } return false; });
  if (loc) return cutName(loc);
  var name = "";
  head.some(function (l) { name = nameFromLine(l); return !!name; });
  return cutName(name);
}
// название из строки шапки: части через разделитель — вывеска раньше юрлица; без мусора распознавания по краям («o June Cafe»)
function nameFromLine(l) {
  if (R_NOT_NAME.test(l) || R_TOTAL.test(l) || /\d{3,}|\d[.,]\d{2}\b/.test(l)) return ""; // и не строка позиции с ценой
  var parts = l.split(R_NAME_SPLIT).map(function (p) {
    return p.replace(/^(?:\S{1,2}\s+)+(?=\S{3})/u, "").replace(/(?:\s+\S{1,2})+$/u, "").trim(); // одиночные буквы по краям — шум
  }).filter(function (p) { return /\p{L}{3,}/u.test(p) && merchantLike(p) && !R_NOT_NAME.test(p); });
  if (!parts.length) return "";
  var brand = parts.filter(function (p) { return !R_LEGAL.test(p); });
  return (brand[0] || parts[0]);
}
// уверенных строк с названием нет — берём шапку из всего текста, но только чистую строку: слова из букв одного алфавита
// распознавание ошиблось на букву-другую («June Dafe») — если такой магазин уже был (с тем же числом слов и цифрами),
// берём его название: одна ошибка на каждые 6 букв, не больше двух
function knownMerchant(name) {
  var key = normalizeMerchant(name);
  if (key.length < MERCHANT_WORD_MIN || Object.prototype.hasOwnProperty.call(state.merchants || {}, key)) return name;
  var max = Math.min(2, Math.floor(key.length / 6)), best = "", bestD = max + 1, words = key.split(" ").length;
  if (!max) return name;
  Object.keys(state.merchants || {}).forEach(function (k) {
    if (Math.abs(k.length - key.length) > max || k.split(" ").length !== words) return;
    if (k.replace(/\D/g, "") !== key.replace(/\D/g, "")) return; // номера магазинов не «исправляем»: MAXI 757 — другой магазин
    var d = editDistance(k, key);
    if (d < bestD) { bestD = d; best = k; }
  });
  return best || name;
}
function editDistance(a, b) {
  var prev = [], cur, i, j;
  for (j = 0; j <= b.length; j++) prev[j] = j;
  for (i = 1; i <= a.length; i++) {
    cur = [i];
    for (j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}
function letterKey(s) { return String(s).toLowerCase().replace(/[^\p{L}]+/gu, ""); }
function headName(lines) {
  var name = "";
  lines.slice(0, RCPT_HEAD_LINES * 2).some(function (l) { var n = nameFromLine(l); if (n && cleanName(n)) name = n; return !!name; });
  return cutName(name);
}
function cleanName(s) {
  var w = String(s || "").split(/\s+/);
  return w.length <= 5 && w.every(function (x) { return /^(?:[A-Za-zČčĆćŠšŽžĐđ'&.]{2,}|[А-Яа-яЁёЂђЈјЉљЊњЋћЏџ'&.]{2,})$/.test(x); }) && /\p{L}{4,}/u.test(s);
}
// и без значков по краям: «< VetAnima Pet Shop» — стрелка «назад» со скриншота приложения
function cutName(s) { return String(s || "").replace(/[*=_|]+/g, " ").replace(/\s+/g, " ").trim().replace(/^[^\p{L}\d]+|[^\p{L}\d.)]+$/gu, "").slice(0, MERCHANT_MAX); }
// дата и время покупки из текста: «15.12.2026 12:41», «15.12.26.», «2026-12-15 12:41:07»; только если не в будущем
// и не старше RCPT_MAX_AGE_MS
var MONTHS = [/^(jan|јан|янв)/, /^(feb|феб|фев)/, /^(mar|мар)/, /^(apr|апр)/, /^(maj|may|мај|ма[йя])/, /^(jun|јун|июн)/,
  /^(jul|јул|июл)/, /^(avg|aug|авг)/, /^(sep|сеп|сен)/, /^(okt|oct|окт)/, /^(nov|нов|ноя)/, /^(dec|дец|дек)/];
var R_MONTH_DATE = /(?:^|[^\d])(\d{1,2})\.?\s+(\p{L}{3,})\.?,?\s+(\d{4})\b/u;
function monthNo(w) {
  w = String(w).toLowerCase();
  for (var i = 0; i < MONTHS.length; i++) if (MONTHS[i].test(w)) return i + 1;
  return 0;
}
function receiptDate(text) {
  var t = String(text), d = null, m;
  // и с пробелами после точек — так пишут приложения доставки: «18. 12. 2026. 10:55»
  if ((m = t.match(/\b(\d{1,2})[.\/] ?(\d{1,2})[.\/] ?(\d{4}|\d{2})\b/))) d = { y: Number(m[3].length === 2 ? "20" + m[3] : m[3]), mo: Number(m[2]), d: Number(m[1]), at: m.index + m[0].length };
  // месяц словом: «27. DECEMBAR 2026. 15:19» (Wolt), «5 декабря 2026», «Dec 5, 2026» нам пока не попадался
  else if ((m = t.match(R_MONTH_DATE))) d = { y: Number(m[3]), mo: monthNo(m[2]), d: Number(m[1]), at: m.index + m[0].length };
  else if ((m = t.match(/\b(\d{4})-(\d{2})-(\d{2})\b/))) d = { y: Number(m[1]), mo: Number(m[2]), d: Number(m[3]), at: m.index + m[0].length };
  if (!d || d.mo < 1 || d.mo > 12 || d.d < 1 || d.d > 31) return "";
  var tm = t.slice(d.at, d.at + 40).match(/\b([01]?\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?\b/) || t.match(/\b([01]?\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?\b/);
  var now = Date.now();
  function at(y) { return new Date(y, d.mo - 1, d.d, tm ? Number(tm[1]) : 12, tm ? Number(tm[2]) : 0, tm && tm[3] ? Number(tm[3]) : 0); }
  function fits(dt) { return dt.getMonth() === d.mo - 1 && dt.getTime() <= now + 60000 && dt.getTime() >= now - RCPT_MAX_AGE_MS; }
  var dt = at(d.y);
  // год прочитан криво («23.12.2096»), а день и месяц похожи на правду — берём этот или прошлый год
  if (!fits(dt)) { var y = new Date(now).getFullYear(); dt = fits(at(y)) ? at(y) : at(y - 1); }
  return fits(dt) ? dt.toISOString() : "";
}
// { amount, currencyId, merchant, at } — что не нашлось, пустое; amount < 0 — покупка.
// nameText — только уверенно распознанные строки (scan.js): название ищем в них — лучше без названия, чем с кривым
function parseReceiptText(text, nameText) {
  var lines = receiptLines(text);
  if (!lines.length) return { amount: 0, currencyId: "", merchant: "", at: "" };
  var joined = lines.join("\n"), total = receiptTotal(lines);
  // название ищем только в шапке — до первой суммы или итога; подвал («see you tomorrow», «hvala») не в счёт
  var cut = 0;
  while (cut < lines.length && !R_TOTAL.test(lines[cut]) && !/\d[.,]\d{2}\b/.test(lines[cut])) cut++;
  var headLines = lines.slice(0, cut), headKey = letterKey(headLines.join(" "));
  var nameLines = nameText == null ? headLines : receiptLines(nameText).filter(function (l) { var k = letterKey(l); return k.length >= 3 && headKey.indexOf(k) > -1; });
  return {
    amount: total ? (R_REFUND.test(joined) ? total : -total) : 0,
    currencyId: receiptCurrency(joined, lines),
    merchant: knownMerchant((nameLines.length ? receiptMerchant(nameLines.join("\n"), nameLines) : "") || headName(headLines)),
    at: receiptDate(joined)
  };
}

// ---------- позиции фискального чека ----------
// Текст чека (journal) приносит сервер вместе с магазином (apiScanQr). Позиции — между заголовком
// «Назив Цена Кол. Укупно» и чертой перед «Укупан износ»: строка (или две) с названием, затем строка
// «цена количество сумма». Название кончается единицей и налоговой меткой: «Mleko 1l/KOM (Е)», «BANANA/KG (Е)».
// Скидка — строка с отрицательной суммой: вычитается из позиции над ней (отдельно её не показываем).
// → { items: [{ n, q, u, s }], total } — s положительная, u: "kg" для весовых, total — «Укупан износ» (или 0)
var JOURNAL_NUM = "-?\\d{1,3}(?:\\.\\d{3})*(?:,\\d+)?|-?\\d+(?:,\\d+)?";
var JOURNAL_LINE_RE = new RegExp("^\\s*(" + JOURNAL_NUM + ")\\s+(" + JOURNAL_NUM + ")\\s+(" + JOURNAL_NUM + ")\\s*$");
function journalNum(s) { return Number(String(s).replace(/\./g, "").replace(",", ".")); }
function parseJournal(text) {
  var lines = String(text || "").split(/\r?\n/), items = [], total = 0, on = false, name = [];
  for (var i = 0; i < lines.length; i++) {
    var l = lines[i].replace(/\s+$/, ""), s = l.trim();
    var tm = s.match(/^(?:Укупан износ|Ukupan iznos)\s*:\s*([\d.,]+)/i);
    if (tm) { total = journalNum(tm[1]); on = false; continue; }
    if (/^(Назив|Naziv)\s+(Цена|Cena)/i.test(s)) { on = true; name = []; continue; }
    if (!on) continue;
    if (/^[-=]{8,}$/.test(s)) { if (items.length) on = false; continue; }
    if (!s) continue;
    var m = JOURNAL_LINE_RE.exec(l);
    if (!m) { name.push(s); continue; }
    var price = journalNum(m[1]), q = journalNum(m[2]), sum = journalNum(m[3]);
    var full = name.join(" ").replace(/\s+/g, " ").trim();
    name = [];
    if (!isFinite(sum)) continue;
    if (sum < 0) { // скидка или сторно — из позиции над ней
      var prev = items[items.length - 1];
      if (prev) prev.s = Math.max(0, Math.round((prev.s + sum) * 100) / 100);
      continue;
    }
    var unit = "", um = full.match(/\s*\/\s*([^\/()]{1,10}?)\s*\(([^)]{1,4})\)\s*$/);
    if (um) { unit = um[1].trim().toLowerCase(); full = full.slice(0, um.index); }
    else full = full.replace(/\s*\([^)]{1,4}\)\s*$/, "");
    full = full.replace(/^\d{5,}\s+/, "").trim() || "?"; // «1071001 Satenska jastučnica» — артикул магазина в начале не нужен
    items.push({ n: full.slice(0, 120), q: isFinite(q) && q > 0 ? q : 1, u: /^(kg|кг)$/.test(unit) ? "kg" : "", s: Math.round(sum * 100) / 100 });
    if (!isFinite(price)) continue;
  }
  return { items: mergeItems(items), total: total };
}
// Одинаковые позиции подряд или вразброс (касса пробивала каждую штуку отдельно: 4 × «Satenska jastučnica 750,00») —
// одной строкой «4 × 750,00». Одинаковые — то же название, единица и цена за штуку (со скидкой)
function mergeItems(items) {
  var out = [], at = {};
  items.forEach(function (x) {
    var price = x.q ? Math.round(x.s / x.q * 100) / 100 : x.s;
    var k = x.n.toLowerCase() + "|" + x.u + "|" + price + "|" + (x.c || "");
    var y = at[k];
    if (!y) { at[k] = y = { n: x.n, q: 0, u: x.u, s: 0 }; if (x.c !== undefined) y.c = x.c; out.push(y); }
    y.q = Math.round((y.q + x.q) * 1000) / 1000;
    y.s = Math.round((y.s + x.s) * 100) / 100;
  });
  return out;
}

// ---------- позиции из текста фото (скриншот заказа, чек без QR) ----------
// Строка позиции кончается тремя числами «цена ×кол-во сумма» (×, x, х или без знака): «Hepatiale Forte 2 890,00 x1 2890,00».
// Строки без чисел после неё — продолжение названия (у приложений доставки названия длинные). Распознавание
// иногда путает «×1» с «4» — тогда верим цене и сумме: равны — значит, одна штука.
// Доставка, сборы, итог — не позиции: что не разобрано, станет «Остальным» (items.js). → [{ n, q, u, s }]
var R_ITEM_STOP = /^(ukupno|ukupan|total|итого|укупно|dostava|delivery|доставка|administrativ|naknada|popust|napojnica|tip|pdv|porez|podaci|plaćanj|placanj|masterc|visa|kartic)/i;
var ITEM_MONEY = "\\d{1,3}(?:[ .]\\d{3})*,\\d{2}|\\d+[.,]\\d{2}";
var R_ITEM_LINE = new RegExp("^(.*?\\p{L}.*?)\\s+(" + ITEM_MONEY + ")\\s+[x×х*]?\\s?(\\d+(?:[.,]\\d+)?)\\s+(" + ITEM_MONEY + ")\\s*$", "u");
// счёт ресторана: «Tres Leches 1 600.00» — без цены за штуку, только кол-во и сумма (или одна сумма)
var R_ITEM_SHORT = new RegExp("^(.*?\\p{L}{3,}.*?)\\s+(?:[x×х*]?(\\d{1,2}|[iIl|!]{1,2})\\s+)?(" + ITEM_MONEY + ")(?:\\s+\\S{1,3})?\\s*$", "u"); // «i», «il» — так читается «1»; хвост в 1–3 знака — шум
var R_ITEM_TOTAL = /(otal\b|\bdue\b|\bsuma\b|iznos|износ|итог|укупно)/i; // итог где угодно в строке: «{OTAL DUE: 1,850.00»
function itemMoney(s) { s = String(s).replace(/\s/g, ""); return /,\d{2}$/.test(s) ? Number(s.replace(/\./g, "").replace(",", ".")) : Number(s.replace(/,/g, "")); }
function itemClean(s) {
  var w = String(s).replace(/[^\p{L}\p{N}\s.,'%\/()&+-]/gu, " ").split(/\s+/).filter(Boolean);
  while (w.length && !/\p{L}{2,}|\d+(?:[.,]\d+)?\p{L}+/u.test(w[w.length - 1])) w.pop(); // хвост распознавания: «0 M –», «7 & +»
  while (w.length > 1 && /^\p{L}{1,2}$/u.test(w[0]) && /\p{L}{3,}/u.test(w[1])) w.shift(); // и голова: «a Tres Leches», «oi cream»
  return w.join(" ").replace(/\s+([.,])/g, "$1").trim();
}
// цифры, прочитанные буквами, в суммах в конце строки: «690,00 x1 G90,00» → «690,00 x1 690,00»
var DIGIT_LOOKS = { G: "6", б: "6", O: "0", o: "0", О: "0", о: "0", D: "0", I: "1", l: "1", "|": "1", S: "5", B: "8", Z: "2", З: "3" };
function fixMoneyDigits(l) {
  return l.replace(/(^|\s)([0-9GбOoОоDIl|SBZЗ]{1,3}(?:[ .][0-9OoОо]{3})*[.,][0-9OoОо]{2})(?=\s|$)/g, function (all, sp, tok) {
    if (!/\d/.test(tok)) return all;
    return sp + tok.replace(/[GбOoОоDIl|SBZЗ]/g, function (c) { return DIGIT_LOOKS[c]; });
  });
}
function parseReceiptItems(text) {
  var lines = String(text || "").split(/\r?\n/).map(function (l) { return fixMoneyDigits(l.replace(/\s+/g, " ").trim()); });
  var items = [], cur = null, extra = 0;
  lines.forEach(function (l) {
    if (!l) { cur = null; return; }
    if (R_ITEM_STOP.test(l) || R_ITEM_TOTAL.test(l)) { cur = null; return; }
    var m = R_ITEM_LINE.exec(l);
    if (m) {
      var price = itemMoney(m[2]), q = Number(m[3].replace(",", ".")), sum = itemMoney(m[4]);
      if (!(sum > 0)) { cur = null; return; }
      if (!(q > 0) || Math.abs(price * q - sum) > 0.02) q = Math.abs(price - sum) < 0.02 ? 1 : Math.round(sum / price * 1000) / 1000 || 1;
      cur = { n: itemClean(m[1]), q: q, u: "", s: Math.round(sum * 100) / 100 };
      extra = 0;
      if (cur.n) items.push(cur); else cur = null;
      return;
    }
    if ((m = R_ITEM_SHORT.exec(l))) {
      var s2 = itemMoney(m[3]), q2 = m[2] && /\d/.test(m[2]) ? Number(m[2]) : 1;
      cur = s2 > 0 && q2 > 0 ? { n: itemClean(m[1]), q: q2, u: "", s: Math.round(s2 * 100) / 100 } : null;
      extra = 0;
      if (cur && cur.n) items.push(cur); else cur = null;
      return;
    }
    // продолжение названия: без сумм, не больше 4 строк; обрывки распознавания («io 90», «el») пропускаем, не обрывая позицию
    if (cur && extra < 4 && !/\d+[.,]\d{2}\b/.test(l)) {
      var add = /\p{L}{3,}|\d+(?:[.,]\d+)?\p{L}+/u.test(l) ? itemClean(l) : "";
      if (add) { cur.n = (cur.n + " " + add).slice(0, 120); extra++; }
      return;
    }
    cur = null;
  });
  items.forEach(function (x) { x.n = x.n.replace(/[\s,.;:–—-]+$/, ""); });
  return mergeItems(items);
}
