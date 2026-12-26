// Run with: node --test
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ctx = {};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "Code.gs"), "utf8"), ctx);

test("EMA is seeded with a simple average", () => {
  assert.deepStrictEqual(Array.from(ctx.calculateEMA([1, 2, 3, 4, 5], 3)), [null, null, 2, 3, 4]);
});

test("RSI is 100 when price only rises and 0 when it only falls", () => {
  const up = Array.from({ length: 30 }, (_, i) => i);
  assert.strictEqual(ctx.calculateRSI(up, 14).at(-1), 100);
  assert.strictEqual(ctx.calculateRSI([...up].reverse(), 14).at(-1), 0);
});

test("ATR of constant-range bars equals that range", () => {
  const n = 30;
  assert.strictEqual(ctx.calculateATR(Array(n).fill(12), Array(n).fill(10), Array(n).fill(11), 14).at(-1), 2);
});

test("signals", () => {
  const base = { macdLast: 1, signalLast: 2, macdPrev: 1, signalPrev: 2, rsiLast: 50 };
  assert.strictEqual(ctx.evaluateSignal(base), null);
  assert.strictEqual(ctx.evaluateSignal({ ...base, macdLast: 3 }).reason, "MACD crossed up");
  assert.strictEqual(ctx.evaluateSignal({ ...base, macdPrev: 2 }).reason, "MACD crossed down");
  assert.strictEqual(ctx.evaluateSignal({ ...base, rsiLast: 70 }).reason, "RSI overbought");
  assert.strictEqual(ctx.evaluateSignal({ ...base, macdLast: -1, macdPrev: -1, rsiLast: 30 }).direction, "Bullish");
});
