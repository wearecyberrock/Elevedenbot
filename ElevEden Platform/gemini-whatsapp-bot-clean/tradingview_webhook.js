// TradingView Webhook Router for Quantgent
// You can deploy this as a lightweight listener to catch TradingView alerts
// and forward them to Quantgent for confluence analysis.

const express = require('express');
const bodyParser = require('body-parser');
const { analyzeChartConfluence } = require('./modules/quantgent/quantgentEngine');

const app = express();
app.use(bodyParser.text({ type: '*/*' })); // Accept raw text/JSON from TradingView

app.post('/tv-webhook', async (req, res) => {
    console.log('[TradingView Webhook] Alert received!');
    
    let alertData;
    try {
        alertData = JSON.parse(req.body);
    } catch(e) {
        // Fallback if TV sends plain text
        alertData = { message: req.body };
    }

    const symbol = alertData.ticker || alertData.symbol || 'BTCUSDT';
    const timeframe = alertData.interval || '15m';
    const strategy = alertData.strategy || alertData.message || 'Custom Alert';

    console.log(`[Quantgent] Processing Confluence for ${symbol} on ${timeframe}`);
    
    // Pass the webhook data to the engine to combine with vision
    // (Note: To use vision, you would need to pass an image base64 here, 
    // or configure Quantgent to automatically take a screenshot using puppeteer)
    try {
        const analysis = await analyzeChartConfluence({
            symbol: symbol,
            timeframe: timeframe,
            userNotes: strategy,
            webhookData: alertData,
            imageDataBase64: null // Can be wired to a screenshot tool
        });
        
        console.log('[Quantgent Confluence Result]:\n', analysis);
        res.status(200).send('Alert processed by Quantgent');
    } catch(err) {
        console.error('[Quantgent Error]', err);
        res.status(500).send('Confluence Analysis Failed');
    }
});

const PORT = 3001; // Run on a separate port or merge into your main server
app.listen(PORT, () => {
    console.log(`🚀 TradingView Webhook Listener active on port ${PORT}`);
    console.log(`Configure your TradingView Alert Webhook URL to: http://<YOUR_IP>:${PORT}/tv-webhook`);
});
