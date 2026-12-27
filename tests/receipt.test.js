// Проверка разбора чеков: node tests/receipt.test.js (тексты выдуманные, QR — пример из открытой библиотеки разбора SUF)
var fs = require("fs"), vm = require("vm");
var ctx = { state: { currencies: ["RSD", "EUR", "USD", "HUF", "CHF"], merchants: { "MAXI 112 BEOGRAD": "food" } },
  store: function () { return null; }, console: console, Date: Date, JSON: JSON, Math: Math, atob: atob };
vm.createContext(ctx);
["js/parse.js", "js/receipt.js"].forEach(function (f) { vm.runInContext(fs.readFileSync(f, "utf8"), ctx); });
var fail = 0;
function check(name, got, want) {
  var ok = Object.keys(want).every(function (k) { return want[k] === got[k]; });
  if (!ok) fail++;
  console.log((ok ? "ok   " : "FAIL ") + name + "\n      → " + JSON.stringify(got));
}
var d = new Date(Date.now() - 3 * 86400000), dd = ("0" + d.getDate()).slice(-2) + "." + ("0" + (d.getMonth() + 1)).slice(-2) + "." + d.getFullYear();
check("сербский фискальный (текст с сайта)", ctx.parseReceiptText([
  "============ ФИСКАЛНИ РАЧУН ============", "101670560", "MERCATOR-S", "1108934-Roda Megamarket 345", "ВИЗАНТИЈСКИ БУЛЕВАР 1", "Ниш-Медијана",
  "Касир: 1011902", "BANANA KG (Е)", "199,99 1,482 296,39", "----", "Укупан износ: 829,12", "Платна картица: 829,12",
  "Ознака Име Стопа Порез", "Е С-ПДВ 10,00% 75,37", "Укупан износ пореза: 75,37", "ПФР време: " + dd + ". 14:51:57"].join("\n")),
  { amount: -829.12, currencyId: "RSD", merchant: "Roda Megamarket 345" });
check("венское кафе без валюты", ctx.parseReceiptText(["Café Sperl", "Gumpendorfer Straße 11", "1060 Wien", "Tel +43 1 5864158",
  "1 Melange 5,40", "1 Sachertorte 6,90", "1 Wasser 0,00", "Summe 18,40", "MwSt 10% 1,67", "Bar 20,00", "Rückgeld 1,60"].join("\n")),
  { amount: -18.4, currencyId: "EUR", merchant: "Café Sperl" });
check("явная валюта EUR", ctx.parseReceiptText(["PIZZERIA DA MARIO", "Via Roma 5", "TOTALE EURO 32,50", "IVA 22% 5,86"].join("\n")),
  { amount: -32.5, currencyId: "EUR", merchant: "PIZZERIA DA MARIO" });
check("знакомый магазин", ctx.parseReceiptText(["Delhaize Serbia", "MAXI 112 BEOGRAD", "UKUPNO 1.245,90", "Gotovina 2.000,00"].join("\n")),
  { amount: -1245.9, currencyId: "RSD", merchant: "MAXI 112 BEOGRAD" });
check("венгрия Ft", ctx.parseReceiptText(["SPAR Magyarország", "Összesen: 4 590 Ft"].join("\n")),
  { amount: -4590, currencyId: "HUF" });
check("ничего про страну", ctx.parseReceiptText(["Coffee Corner", "Latte 3.50", "TOTAL 3.50"].join("\n")),
  { amount: -3.5, currencyId: "" });
check("дата " + dd, ctx.parseReceiptText(["Shop", "Datum: " + dd + " 18:22", "Total 10,00 EUR"].join("\n")), { amount: -10, currencyId: "EUR" });
var q = ctx.decodeSufUrl("https://suf.purs.gov.rs/v/?vl=A1ZCTUhYOVNYVzZVQlBaTzCyKwEA%2FmgAAMDh5AAAAAAAAAABhXchESoAAAAP3tYiO2%2BdI6Z5y2v4eC5wJTxirHDeiB1hqaKpgb%2FGvUy6yLkMNgZNqKxLqR40mK2cAfqZmKQ3%2BuCcTbec%2BQ3%2F9YY5EhTDP5HxDNhG%2FugU849FmvrVzP0sKecosSNL10dFtlH8Wgor2A2DDs8sHlmfmpokJnVcm24b%2BCz2bSCSl3HtzGRJ1w4Sw9hhdzsQ4WuPo%2FMEGMlmV8a%2Ffc7X05cWsDCHZoA5uPNWfN%2Bre8%2By5JETDJgRwNDFipYIdh0k62TMp5P0%2FzbCueIJJjas5IxAS9iIdpoTAIIl3eKwUZUWvEwtbGz5nkz52hw5%2Bmg50Uczx1SRifYq%2FEDt79xNkcceS0llpMyNdQ12TSYyL0UjMNymgGX4WPajSzPkQuFBcGLB%2BNLOn2AKLPJXa3B8b87eESXrcIbilNXS3zyr3eg4DIqcTVLXwHwcSh1WDmWKI2TFSu%2Bc6iORB11ln1kYbsEsuCoUegxRJR3RW4%2BkQz45%2Bbm4O5qWTCkDlZ73XHATWPn%2BpPfHP2Fh0Y0QK8gGxNiqrdbob3u0l8uaxKcEDaX%2F4HXnhMezvLEEwBNgWXDMn29uWYx9SWEvPrxV%2FLsIULQbE%2FlcvPeYIla63NhCyuEuGLIlwB2p%2B9O8x7sxD53fTMC7EKKRFUV13WBJS2N5%2BLUh33joYo8Qrc%2BNV2CqrtChYTftFukoKbQvCUKOYYIW0%2FA%3D");
check("QR SUF", q || {}, { amount: -1500, currencyId: "RSD" });
check("SUF с портом :443", { ok: ctx.isSufUrl("https://suf.purs.gov.rs:443/v/?vl=abc"), url: ctx.sufUrl("https://suf.purs.gov.rs:443/v/?vl=abc") }, { ok: true, url: "https://suf.purs.gov.rs/v/?vl=abc" });
check("не SUF", { r: ctx.decodeSufUrl("https://example.com/?vl=abc") }, { r: null });
check("IPS QR Инфостан", ctx.decodeIpsQr("K:PR|V:01|C:1|R:160000000000000000|N:JKP INFOSTAN TEHNOLOGIJE\r\nBEOGRAD|I:RSD4567,89|P:PETAR PETROVIĆ\r\nULICA 1|SF:189|S:Račun za 11/2026|RO:97123") || {}, { amount: -4567.89, currencyId: "RSD", merchant: "JKP INFOSTAN TEHNOLOGIJE" });
check("IPS без суммы", { r: ctx.decodeIpsQr("K:PR|V:01|C:1|R:160000000000000000|N:JKP X") }, { r: null });
check("название только из уверенных строк", ctx.parseReceiptText("x7#q ]]kafe\nUKUPNO 450,00 RSD", "UKUPNO 450,00 RSD"), { amount: -450, merchant: "" });
var J = ["============ ФИСКАЛНИ РАЧУН ============", "               103482850                ", "      DELHAIZE SERBIA DOO BEOGRAD       ",
  "-------------ПРОМЕТ ПРОДАЈА-------------", "Артикли", "========================================", "Назив   Цена         Кол.         Укупно",
  "Mleko ster.1.5% bez laktoze 1l/KOM (Е)  ", "       190,99          1          190,99", "Mleveni lan NP 100g/KOM (Ђ)             ", "        79,99          2          159,98",
  "Попуст                                  ", "       -20,00          1          -20,00",
  "BANANA/KG (Е)", "       119,99      1,066          127,91", "Vrlo dugačak naziv artikla koji se prelama", "u drugi red 1kg/KOM (Ђ)", "     1.249,99          1        1.249,99",
  "----------------------------------------", "Укупан износ:                   1.428,93", "Платна картица:                 1.428,93",
  "========================================", "Ознака       Име      Стопа        Порез", "Е           П-ПДВ   10,00%         76,72"].join("\r\n");
var pj = ctx.parseJournal(J);
check("позиции: число и итог", { n: pj.items.length, total: pj.total }, { n: 4, total: 1428.93 });
check("позиции: первая", pj.items[0], { n: "Mleko ster.1.5% bez laktoze 1l", q: 1, u: "", s: 190.99 });
check("позиции: скидка вычтена", pj.items[1], { n: "Mleveni lan NP 100g", q: 2, s: 139.98 });
check("позиции: весовая", pj.items[2], { n: "BANANA", q: 1.066, u: "kg", s: 127.91 });
check("позиции: длинное название", pj.items[3], { n: "Vrlo dugačak naziv artikla koji se prelama u drugi red 1kg", s: 1249.99 });
check("позиции: пусто", { n: ctx.parseJournal("").items.length }, { n: 0 });
var J2 = ["Назив   Цена         Кол.         Укупно", "1071001 Satenska jastučnica E/KOM (Ђ)", "       750,00          1          750,00", "1071001 Satenska jastučnica E/KOM (Ђ)", "       750,00          1          750,00",
  "Hleb/KOM (Е)", "        99,99          1           99,99", "1071001 Satenska jastučnica E/KOM (Ђ)", "       750,00          2        1.500,00", "----------------------------------------"].join("\n");
var pj2 = ctx.parseJournal(J2);
check("одинаковые позиции — одной строкой", { n: pj2.items.length, a: JSON.stringify(pj2.items[0]), b: pj2.items[1].n }, { n: 2, a: JSON.stringify({ n: "Satenska jastučnica E", q: 4, u: "", s: 3000 }), b: "Hleb" });

// Ниже — короткие выдуманные строки в духе настоящих чеков. Сами снимки и их тексты — в корпусе tools/bench
// (вне репозитория: на чеках адреса и карты), он проверяет картинки целиком.
function daysAgo(n) { var d = new Date(Date.now() - n * 86400000); return { d: d.getDate(), m: d.getMonth() + 1, y: d.getFullYear(), iso: d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2) }; }
var D1 = daysAgo(1);
// скриншот заказа доставки: «цена ×кол-во сумма», название в несколько строк, «4» вместо «×1», дата «18. 12. 2026. 10:55»
(function () {
  var txt = ["< Pet Shop Demo", "Artikli", "Hepatiale Forte 2 890,00 x1 2890,00", "Advanced 30 tableta", "Tofu Cat posip 891,00 4 891,00",
    "bambus 6l 0 M –", "Dostava: Bulevar Demo 1, 0,00", "Administrativna naknada 149,40", "Ukupno 3 930,40",
    D1.d + ". " + D1.m + ". " + D1.y + ". 10:55"].join("\n");
  var it = ctx.parseReceiptItems(txt), r = ctx.parseReceiptText(txt);
  check("скриншот: позиции", it.map(function (x) { return x.q + "×" + x.s + " " + x.n; }), ["1×2890 Hepatiale Forte Advanced 30 tableta", "1×891 Tofu Cat posip bambus 6l"]);
  check("скриншот: магазин, сумма, дата", { m: r.merchant, a: r.amount, at: r.at.slice(0, 10) }, { m: "Pet Shop Demo", a: -3930.4, at: new Date(D1.y, D1.m - 1, D1.d, 10, 55).toISOString().slice(0, 10) });
})();
// месяц словом (Wolt): «27. DECEMBAR 2026. 15:19»
(function () {
  var mon = ["JANUAR", "FEBRUAR", "MART", "APRIL", "MAJ", "JUN", "JUL", "AVGUST", "SEPTEMBAR", "OKTOBAR", "NOVEMBAR", "DECEMBAR"][D1.m - 1];
  var r = ctx.parseReceiptText("Demo Market\n" + D1.d + ". " + mon + " " + D1.y + ". 15:19\nUkupno 100,00");
  check("дата с месяцем словом", new Date(r.at).getHours() + ":" + new Date(r.at).getMinutes() + " " + new Date(r.at).getDate(), "15:19 " + D1.d);
})();
// счёт кафе: «Demo Cafe ----- My Restaurant LLC» — вывеска, не юрлицо; «GUEST BILL» и подвал — не название;
// позиции «название кол-во сумма», «i» вместо «1», мусор по краям
(function () {
  var txt = ["* \"", "o Demo Cafe“-i--+\"My Restaurant LLC", "Tax ID", "GUEST BILL", "Name Qty Amount", "| Tres Leches i 600.00", "to go",
    "Gapnoli cream cheese \\ 500.00", "el", "Wasque cheesecake il 50.00 ||}", "{OTAL DUE: 1,150.00", "see you tomorr0M"].join("\n");
  var r = ctx.parseReceiptText(txt, "GUEST BILL\nsee you tomorr0M\nel"), it = ctx.parseReceiptItems(txt);
  check("счёт кафе: название", r.merchant, "Demo Cafe");
  check("счёт кафе: позиции", it.map(function (x) { return x.q + "×" + x.s + " " + x.n; }), ["1×600 Tres Leches", "1×500 Gapnoli cream cheese", "1×50 Wasque cheesecake"]);
})();
// буква перепутана («June Dafe»), а магазин уже знакомый — берём его название
(function () {
  var was = ctx.state.merchants;
  ctx.state.merchants = { "JUNE CAFE": "cafe", "MAXI 756": "food" };
  check("знакомый магазин с опечаткой", [ctx.knownMerchant("June Dafe"), ctx.knownMerchant("Juno Bar"), ctx.knownMerchant("MAXI 757")], ["JUNE CAFE", "Juno Bar", "MAXI 757"]);
  ctx.state.merchants = was;
})();
// цифра, прочитанная буквой: «G90,00»
(function () {
  var it = ctx.parseReceiptItems("BIBIGO Kimchi Spring 690,00 x1 G90,00\nRolls 250g\nUkupno 690,00");
  check("цифра буквой в сумме", it.map(function (x) { return x.q + "×" + x.s + " " + x.n; }), ["1×690 BIBIGO Kimchi Spring Rolls 250g"]);
})();
if (fail) { console.log(fail + " FAIL"); process.exit(1); } else console.log("всё ok");
