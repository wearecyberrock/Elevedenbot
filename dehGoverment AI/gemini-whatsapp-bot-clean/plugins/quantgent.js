const { fetchMarketData } = require('../modules/quantgent/quantgentEngine');
module.exports = {
  id: 'quantgent', name: 'Quantgent (Market study & paper trading)', category: 'finance',
  description: 'Verified spot-candle observations, chart education and paper risk controls.',
  defaultPermissions: { shareWithBurmonte: false, shareMemory: false, useClientOpenAI: false, useGeminiPool: true },
  execute: async ({ symbol='BTCUSDT', timeframe='15m' }) => {
    const data=await fetchMarketData(symbol,timeframe);
    return { status:data.available?'success':'unavailable', bot:'Quantgent', asset:symbol,timeframe,actualData:data,
      metrics:{bias:data.available?data.trend:'Unavailable',confidence:'Not calibrated'},
      summary:data.available?`${symbol} ${timeframe}: ${data.trend}; RSI ${data.rsi}. Source: ${data.source}. Educational observations.`:data.reason };
  }
};
