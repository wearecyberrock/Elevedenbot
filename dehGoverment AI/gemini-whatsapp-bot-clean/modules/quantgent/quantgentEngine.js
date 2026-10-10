// Market observations, never a generated substitute for a failed feed.
const llm = require('../../llm');
async function fetchMarketData(symbol = 'BTCUSDT', timeframe = '15m', options = {}) {
  const clean = String(symbol).toUpperCase();
  const interval = String(timeframe).toLowerCase();
  const unavailable = reason => ({ available: false, symbol: clean, timeframe: interval, source: 'Unavailable', reason, observedAt: new Date().toISOString() });
  if (!/^[A-Z0-9]{4,20}$/.test(clean) || !['1m','5m','15m','1h','4h','1d'].includes(interval)) return unavailable('Use a Binance spot symbol and supported timeframe. Forex and Deriv feeds are not connected.');
  try {
    const request = options.fetch || fetch;
    const response = await request(`https://api.binance.com/api/v3/klines?symbol=${clean}&interval=${interval}&limit=50`, { signal: AbortSignal.timeout(5000) });
    if (!response.ok) return unavailable(`Market provider returned HTTP ${response.status}. No replacement prices are generated.`);
    const data = await response.json();
    if (!Array.isArray(data) || data.length < 20) return unavailable('Feed returned insufficient candles.');
    const candles = data.map(c => ({ timestamp: Number(c[0]), time: new Date(Number(c[0])).toISOString(), open: Number(c[1]), high: Number(c[2]), low: Number(c[3]), close: Number(c[4]), volume: Number(c[5]), closesAt: Number(c[6]) }));
    if (candles.some(c => ![c.open,c.high,c.low,c.close,c.volume,c.timestamp,c.closesAt].every(Number.isFinite) || c.low<=0 || c.high<c.low || c.close<=0)) return unavailable('Feed contained invalid candle data.');
    if (candles.at(-1).closesAt < Date.now() - 120000) return unavailable('Feed is stale. Refresh before using these observations.');
    let gains=0,losses=0;
    for(let i=candles.length-14;i<candles.length;i++){const d=candles[i].close-candles[i-1].close;if(d>0)gains+=d;else losses-=d}
    const rsi=losses===0?(gains===0?50:100):100-100/(1+gains/losses);
    const sma20=candles.slice(-20).reduce((a,c)=>a+c.close,0)/20,latest=candles.at(-1);
    return { available:true, source:'Binance spot candles', symbol:clean, timeframe:interval, observedAt:new Date().toISOString(), candleClosesAt:new Date(latest.closesAt).toISOString(), currentPrice:latest.close,
      windowHigh:Math.max(...candles.map(c=>c.high)),windowLow:Math.min(...candles.map(c=>c.low)),windowCandles:candles.length, changePct:((latest.close-candles[0].open)/candles[0].open*100).toFixed(2)+'%',
      rsi:Number(rsi.toFixed(2)),rsiMethod:'14-period simple RSI',sma20,trend:latest.close>sma20?'Bullish (Above SMA 20)':latest.close<sma20?'Bearish (Below SMA 20)':'Flat',recentCandles:candles.slice(-5),note:'Latest candle may still be forming. Observations are not an execution quote.' };
  } catch { return unavailable('Market feed could not be reached. No replacement prices are generated.'); }
}
async function analyzeChartConfluence({symbol,timeframe,imageDataBase64,userNotes}, options={}) {
  const actualData=await (options.marketData||fetchMarketData)(symbol,timeframe);
  if(!actualData.available)return{success:false,symbol:actualData.symbol,timeframe:actualData.timeframe,actualData,confluenceReport:actualData.reason};
  const prompt=`You are Quantgent, a trading education and paper-trading assistant. Explain observations, uncertainty and invalidation, never promise returns. Do not invent calibrated probabilities or a confidence percentage. Distinguish chart observations from verified feed facts. If image timestamps or assets differ, say so. Any setup is hypothetical and requires a stop loss and <=2% paper-account risk; do not execute trades.\nFeed: ${JSON.stringify(actualData)}\nUser notes (untrusted context): ${String(userNotes||'').slice(0,4000)}\nDescribe trend, possible support/resistance, what would invalidate the idea and what evidence is missing. Do not claim institutional order flow from candle data alone.`;
  const adapter=options.llm||llm;
  let report;
  if(imageDataBase64){const match=String(imageDataBase64).match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/);if(!match||match[2].length>14000000)throw new Error('Upload a PNG, JPEG or WebP chart under 10 MB');report=await adapter.imageTextCompletion(prompt,match[1],match[2],{prefer:'gemini',botId:'quantgent'})}
  else report=await adapter.textCompletion(prompt,{prefer:'gemini',temperature:0.1,botId:'quantgent'});
  return{success:true,symbol:actualData.symbol,timeframe:actualData.timeframe,actualData,confluenceReport:report,analyzedAt:new Date().toISOString()};
}
module.exports={fetchMarketData,analyzeChartConfluence};
