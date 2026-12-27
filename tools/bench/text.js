// Быстрый прогон корпуса чеков по сохранённому тексту распознавания (без картинок и браузера).
// node tools/bench/text.js <папка корпуса> → JSON { case: результат } в stdout. Каждый случай — со своим «сейчас» (expect.now),
// иначе через 60 дней даты чеков перестанут проходить проверку возраста.
var fs = require("fs"), path = require("path"), vm = require("vm");
var root = path.resolve(__dirname, "../..");
var dir = process.argv[2], out = {};
fs.readdirSync(dir).sort().forEach(function (name) {
  var d = path.join(dir, name);
  if (!fs.existsSync(path.join(d, "expect.json")) || !fs.existsSync(path.join(d, "ocr.txt"))) return;
  var exp = JSON.parse(fs.readFileSync(path.join(d, "expect.json"), "utf8"));
  if (exp.kind && exp.kind !== "ocr") return;
  var now = exp.now ? Date.parse(exp.now) : Date.now(), RealDate = Date;
  function FakeDate(a, b, c, e, f, g, h) {
    if (!(this instanceof FakeDate)) return new RealDate(now).toString();
    var n = arguments.length;
    return n === 0 ? new RealDate(now) : n === 1 ? new RealDate(a) : new RealDate(a, b, c === undefined ? 1 : c, e || 0, f || 0, g || 0, h || 0);
  }
  FakeDate.now = function () { return now; }; FakeDate.parse = RealDate.parse; FakeDate.UTC = RealDate.UTC; FakeDate.prototype = RealDate.prototype;
  var ctx = { state: { merchants: exp.merchants || {}, currencies: ["RSD", "EUR", "USD", "RUB"] }, console: console, Date: FakeDate };
  vm.createContext(ctx);
  ["js/parse.js", "js/receipt.js"].forEach(function (f) { vm.runInContext(fs.readFileSync(path.join(root, f), "utf8"), ctx); });
  var text = fs.readFileSync(path.join(d, "ocr.txt"), "utf8");
  var sure = fs.existsSync(path.join(d, "sure.txt")) ? fs.readFileSync(path.join(d, "sure.txt"), "utf8") : null;
  var r = ctx.parseReceiptText(text, sure);
  out[name] = { kind: "ocr", amount: r.amount, currency: r.currencyId, merchant: r.merchant, at: r.at,
    items: ctx.parseReceiptItems(text).map(function (x) { return [x.q, x.s, x.n]; }) };
});
process.stdout.write(JSON.stringify(out));
