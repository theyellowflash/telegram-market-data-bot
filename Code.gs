/**
 * Telegram gold (XAU/USD) alert bot for Google Apps Script.
 *
 * check()     - looks for MACD/RSI signals on three timeframes and alerts on Telegram
 * updateNow() - sends a silent indicator summary
 *
 * Secrets live in Project Settings > Script Properties, never in this file:
 *   BOT_TOKEN  - from @BotFather
 *   CHAT_ID    - the Telegram chat to message
 */

const SYMBOL = "XAUUSD";
const TIMEFRAMES = [
  ["15m", 96],
  ["1h", 96],
  ["4h", 96],
];
const RSI_BUY_BELOW = 35;
const RSI_SELL_ABOVE = 65;

// ---------- Entry points (run these with time-based triggers) ----------

function check() {
  if (isWeekend(new Date())) {
    Logger.log("Weekend: gold market closed, skipping.");
    return;
  }
  for (const [interval, limit] of TIMEFRAMES) {
    try {
      checkGoldStrategy(interval, limit);
    } catch (e) {
      // One failed timeframe should not stop the others.
      Logger.log(`Error on ${interval}: ${e.message}`);
    }
  }
}

function updateNow() {
  if (isWeekend(new Date())) return;
  const interval = "15m";
  const limit = 96;
  const d = getData(interval, limit);
  const msg = [
    "HOURLY UPDATE",
    `Timeframe: ${interval}/${limit}`,
    `MACD: ${d.macdLast.toFixed(2)}`,
    `Signal: ${d.signalLast.toFixed(2)} (previous ${d.signalPrev.toFixed(2)})`,
    `RSI: ${d.rsiLast.toFixed(2)}`,
    `ATR: ${d.atrLast.toFixed(2)}`,
  ].join("\n");
  sendTelegramAlert(msg, true);
}

// ---------- Strategy ----------

function checkGoldStrategy(interval, limit) {
  const signal = evaluateSignal(getData(interval, limit));
  if (!signal) return;
  sendTelegramAlert(
    [
      `${signal.direction} gold signal (${interval}/${limit})`,
      `Reason: ${signal.reason}`,
      `RSI: ${signal.rsi.toFixed(2)}`,
    ].join("\n"),
    false
  );
}

/** Returns {direction, reason, rsi}, or null when there is no signal. */
function evaluateSignal(d) {
  const crossUp = d.macdLast > d.signalLast && d.macdPrev <= d.signalPrev;
  const crossDown = d.macdLast < d.signalLast && d.macdPrev >= d.signalPrev;
  const oversold = d.rsiLast < RSI_BUY_BELOW && d.macdLast < 0;
  const overbought = d.rsiLast > RSI_SELL_ABOVE && d.macdLast > 0;

  if (crossUp || oversold) {
    return { direction: "Bullish", reason: crossUp ? "MACD crossed up" : "RSI oversold", rsi: d.rsiLast };
  }
  if (crossDown || overbought) {
    return { direction: "Bearish", reason: crossDown ? "MACD crossed down" : "RSI overbought", rsi: d.rsiLast };
  }
  return null;
}

// ---------- Data and messaging ----------

function getData(interval, limit) {
  const url = `https://biquote.io/api/${SYMBOL}/ohlc?interval=${interval}&limit=${limit}`;
  const response = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
  if (response.getResponseCode() !== 200) {
    throw new Error(`Price API returned ${response.getResponseCode()}`);
  }
  // The API returns newest first; moving averages need oldest first.
  const bars = JSON.parse(response.getContentText()).bars.reverse();
  return computeIndicators(bars);
}

function computeIndicators(bars) {
  const closes = bars.map((b) => b.close);
  const highs = bars.map((b) => b.high);
  const lows = bars.map((b) => b.low);

  const macd = calculateMACD(closes, 12, 26, 9);
  const rsi = calculateRSI(closes, 14);
  const atr = calculateATR(highs, lows, closes, 14);
  const last = closes.length - 1;

  return {
    macdLast: macd.macd[last],
    signalLast: macd.signal[last],
    macdPrev: macd.macd[last - 1],
    signalPrev: macd.signal[last - 1],
    rsiLast: rsi[last],
    atrLast: atr[last],
  };
}

function sendTelegramAlert(text, silent) {
  const props = PropertiesService.getScriptProperties();
  const token = props.getProperty("BOT_TOKEN");
  const chatId = props.getProperty("CHAT_ID");
  if (!token || !chatId) throw new Error("Set BOT_TOKEN and CHAT_ID in Script Properties.");

  const response = UrlFetchApp.fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "post",
    contentType: "application/json",
    payload: JSON.stringify({ chat_id: chatId, text: text, disable_notification: silent }),
    muteHttpExceptions: true,
  });
  if (response.getResponseCode() !== 200) {
    Logger.log(`Telegram error: ${response.getContentText()}`);
  }
}

function isWeekend(date) {
  const day = date.getDay();
  return day === 0 || day === 6;
}

// ---------- Indicators ----------

/** Exponential moving average, seeded with a simple average. */
function calculateEMA(data, period) {
  const k = 2 / (period + 1);
  const out = new Array(data.length).fill(null);
  let ema = 0;
  for (let i = 0; i < period; i++) ema += data[i];
  ema /= period;
  out[period - 1] = ema;
  for (let i = period; i < data.length; i++) {
    ema = (data[i] - ema) * k + ema;
    out[i] = ema;
  }
  return out;
}

/** MACD line (fast EMA - slow EMA) and its signal line. */
function calculateMACD(closes, fastPeriod, slowPeriod, signalPeriod) {
  const fast = calculateEMA(closes, fastPeriod);
  const slow = calculateEMA(closes, slowPeriod);
  const macd = closes.map((_, i) => (fast[i] === null || slow[i] === null ? null : fast[i] - slow[i]));
  const offset = slowPeriod - 1; // first index with a MACD value
  const signalValues = calculateEMA(macd.slice(offset), signalPeriod);
  const signal = new Array(offset).fill(null).concat(signalValues);
  return { macd, signal };
}

/** Relative Strength Index with Wilder's smoothing. */
function calculateRSI(closes, period) {
  const out = new Array(closes.length).fill(null);
  const toRsi = (gain, loss) => (loss === 0 ? 100 : 100 - 100 / (1 + gain / loss));
  let gains = 0;
  let losses = 0;
  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff > 0) gains += diff;
    else losses -= diff;
  }
  let avgGain = gains / period;
  let avgLoss = losses / period;
  out[period] = toRsi(avgGain, avgLoss);
  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    avgGain = (avgGain * (period - 1) + Math.max(diff, 0)) / period;
    avgLoss = (avgLoss * (period - 1) + Math.max(-diff, 0)) / period;
    out[i] = toRsi(avgGain, avgLoss);
  }
  return out;
}

/** Average True Range with Wilder's smoothing. */
function calculateATR(highs, lows, closes, period) {
  const out = new Array(closes.length).fill(null);
  const tr = highs.map((high, i) =>
    i === 0
      ? high - lows[i]
      : Math.max(high - lows[i], Math.abs(high - closes[i - 1]), Math.abs(lows[i] - closes[i - 1]))
  );
  let atr = 0;
  for (let i = 0; i < period; i++) atr += tr[i];
  atr /= period;
  out[period - 1] = atr;
  for (let i = period; i < tr.length; i++) {
    atr = (atr * (period - 1) + tr[i]) / period;
    out[i] = atr;
  }
  return out;
}
