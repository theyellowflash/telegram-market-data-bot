# Telegram Gold Alert Bot

A Google Apps Script bot that watches gold (XAU/USD) on three timeframes and messages me on Telegram when its MACD or RSI rules trigger. It runs on Google's servers, so there is nothing to host.

## How it works

1. Fetches the last 96 candles for 15m, 1h and 4h from the biquote.io API
2. Calculates MACD (12, 26, 9), RSI (14) and ATR (14) from scratch, without a trading library
3. Sends an alert if a rule matches, and skips weekends when the gold market is closed

| Alert | Rule |
| --- | --- |
| Bullish | MACD crosses above its signal line, or RSI below 35 while MACD is negative |
| Bearish | MACD crosses below its signal line, or RSI above 65 while MACD is positive |

Example alert (illustrative values):

```
Bullish gold signal (1h/96)
Reason: MACD crossed up
RSI: 48.20
```

## Setup

1. Create a bot with [@BotFather](https://t.me/BotFather) and copy its token.
2. Create a project at [script.google.com](https://script.google.com) and paste in `Code.gs`.
3. In **Project Settings > Script Properties**, add `BOT_TOKEN` and `CHAT_ID`.
4. In **Triggers**, add time-based triggers for `check` (e.g. every 15 minutes) and `updateNow` (hourly).

## Tests

```
node --test
```

## Limitations

- The newest candle may still be forming, so a signal can disappear before it closes.
- There is no memory between runs, so the same signal can be sent more than once.
- The rules have not been backtested. This is a learning project, not financial advice.
