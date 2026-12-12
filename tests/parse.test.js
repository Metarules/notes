// Проверка разбора сообщений банков: node tests/parse.test.js js/parse.js (тексты выдуманные)
var fs = require("fs"), vm = require("vm");
var mem = {};
var ctx = {
  state: { currencies: ["RSD", "EUR", "RUB", "USD"], merchants: {} },
  store: function (k, v) { if (v === undefined) return mem[k] == null ? null : mem[k]; if (v === null) delete mem[k]; else mem[k] = v; },
  console: console, Date: Date, JSON: JSON, Math: Math
};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(process.argv[2], "utf8"), ctx);

var cases = [
  // [text, amount, currency, merchant (null = не проверяем)]
  ["Placeno kart.br. 123456_0000 / MP001 PRODAVNICA BG / Beograd RS / RSD 1,234.56 / Raspolozivo: RSD 10,000.00", -1234.56, "RSD", "MP001 PRODAVNICA BG"],
  ["Pokupka 500.00 RUB Karta *1234 PYATEROCHKA 1234 Balans 10000 RUB", -500, "RUB", "PYATEROCHKA"],
  ["MIR-1234 14:05 Покупка 1 250р PYATEROCHKA Баланс: 15 340.12р", -1250, "RUB", "PYATEROCHKA"],
  ["Списание 349,90 ₽ Карта *4417 YANDEX*TAXI. Доступно 12 000 ₽", -349.9, "RUB", "YANDEX*TAXI"],
  ["Зачисление 15 000 ₽ от Иван И. Баланс 27 000 ₽", 15000, "RUB", null],
  ["Перевод от ПЕТРОВ П. 2 000 RUB. Остаток 9 000 RUB", 2000, "RUB", null],
  ["Card *1234: Purchase of USD 12.50 at STARBUCKS NEW YORK on 01/12. Available balance: USD 1,034.20", -12.5, "USD", "STARBUCKS NEW YORK"],
  ["Kartica 4417: Placanje 2.350,00 RSD, MAXI 112 BEOGRAD, 01.12.2026 12:30. Stanje: 45.120,00 RSD", -2350, "RSD", "MAXI 112 BEOGRAD"],
  ["Iznos: 1.500,00 RSD; Trgovac: IDEA DOO; Raspolozivo: 30.000,00 RSD", -1500, "RSD", "IDEA DOO"],
  ["Kauf mit Karte 4417 bei REWE MARKT GMBH: 23,47 EUR. Verfügbar: 1.204,11 EUR", -23.47, "EUR", "REWE MARKT GMBH"],
  ["Compra con tarjeta ****4417 por 15,90 EUR en MERCADONA. Saldo disponible 820,00 EUR", -15.9, "EUR", "MERCADONA"],
  ["Povraćaj 450,00 RSD na račun 160-12345-67. Raspoloživo 8.000,00 RSD", 450, "RSD", null],
  ["Оплата 99 EUR, комиссия 1 EUR. Остаток 500 EUR", -99, "EUR", null],
  ["Привет! Встречаемся в 18:30 у входа", null],
  ["Ваш код подтверждения: 482913", null],
  ["https://www.redcross.org.rs/media/11052/nalogzauplatubaric.pdf", null],
];
var fail = 0;
cases.forEach(function (c) {
  var r = ctx.parseBankText(c[0]);
  var ok;
  if (c[1] === null) ok = r === null;
  else ok = r && Math.abs(r.amount - c[1]) < 1e-9 && r.currencyId === c[2] && (c[3] === null || r.merchant === c[3]);
  if (!ok) fail++;
  console.log((ok ? "ok   " : "FAIL ") + c[0].slice(0, 60) + "\n      → " + JSON.stringify(r));
});

// --- обучение: банк с форматом, который общий разбор понимает неверно ---
console.log("\n--- learning ---");
// сумма без валюты рядом, валюта отдельным словом в другой строке
var b1 = "BANKA X\nTrosak: 1.250,00\nValuta: DIN\nKod: LIDL 0042\nStanje: 9.000,00";
var b2 = "BANKA X\nTrosak: 780,50\nValuta: DIN\nKod: DIS MARKET\nStanje: 8.219,50";
var r1 = ctx.parseBankText(b1);
console.log("before:", JSON.stringify(r1));
ctx.learnFormat(b1, { amount: -1250, currencyId: "RSD", merchant: r1 && r1.merchant || "" });
console.log("formats:", mem.smsFormats);
var r2 = ctx.parseBankText(b2);
console.log("after: ", JSON.stringify(r2));
var okL = r2 && r2.amount === -780.5 && r2.currencyId === "RSD" && r2.src === "learned";
if (!okL) fail++;
console.log(okL ? "ok   learned format" : "FAIL learned format");

// исправление: общий разбор взял не ту сумму → пользователь поправил → следующее такое же разбирается верно
var c1 = "Оплата 120.00 EUR (курс 117.2 RSD) списано 14 064 RSD SHOP ONE";
var c2 = "Оплата 45.00 EUR (курс 117.2 RSD) списано 5 274 RSD SHOP TWO";
var rc = ctx.parseBankText(c1);
console.log("before:", JSON.stringify(rc));
ctx.learnFormat(c1, { amount: -14064, currencyId: "RSD", merchant: rc.merchant });
var rc2 = ctx.parseBankText(c2);
console.log("after: ", JSON.stringify(rc2));
var okC = rc2 && rc2.amount === -5274 && rc2.currencyId === "RSD";
if (!okC) fail++;
console.log(okC ? "ok   corrected format" : "FAIL corrected format");
// формат первого банка не должен ловить сообщения другого
var other = ctx.parseBankText("Pokupka 500.00 RUB Karta *1234 PYATEROCHKA 1234 Balans 10000 RUB");
var okO = other && other.src !== "learned" && other.amount === -500;
if (!okO) fail++;
console.log(okO ? "ok   no cross-bank match" : "FAIL cross-bank: " + JSON.stringify(other));

console.log("\n" + (fail ? fail + " FAILED" : "all passed"));
process.exit(fail ? 1 : 0);
