require('dotenv').config();
process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0'; 

const { Client, LocalAuth } = require('whatsapp-web.js');
const qrcodeTerminal = require('qrcode-terminal');
const qrcodeWeb = require('qrcode');
const { GoogleGenerativeAI } = require('@google/generative-ai');
const fs = require('fs');
const { execSync } = require('child_process');

// --- WEB GUI SETUP (Express & Socket.io) ---
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static('public'));

server.listen(3000, () => {
    console.log(`\n🌐 [GUI] ElevEden Dashboard is live! Open http://localhost:3000 in your browser.`);
});

// Helper function to log to both terminal and Web GUI
function guiLog(msg, color = "#a9a9a9") {
    console.log(msg);
    io.emit('log', { msg, color });
}

// --- API KEY ROTATION SETUP ---
let apiKeys = [];
if (process.env.GEMINI_API_KEY) apiKeys.push(process.env.GEMINI_API_KEY);
let currentKeyIndex = 0;
let keyHasError = false;

function updateGUIKeys() {
    io.emit('keys', { total: Math.max(apiKeys.length, 1), current: currentKeyIndex, error: keyHasError });
}

// When a user opens the web page, send them the current status
io.on('connection', (socket) => {
    // 1. Send System Health
    socket.emit('system_status', {
        envOk: fs.existsSync('.env'),
        memoryOk: fs.existsSync('./chat_memory.json'),
        browserOk: true 
    });
    
    // 2. Send API Keys
    updateGUIKeys();
    
    // 3. Send current memories
    socket.emit('memory_data', userHistories);

    // Listen for new API keys from the Dashboard!
    socket.on('add_key', (newKey) => {
        if (newKey && !apiKeys.includes(newKey)) {
            apiKeys.push(newKey);
            updateGUIKeys();
            guiLog(`🔑 New API Key added via Dashboard! Total keys: ${apiKeys.length}`, "#25D366");
        }
    });
});

// --- PERMANENT CHAT MEMORY ---
const MEMORY_FILE = './chat_memory.json';
let userHistories = {}; 

if (fs.existsSync(MEMORY_FILE)) {
    try {
        userHistories = JSON.parse(fs.readFileSync(MEMORY_FILE));
        guiLog(`🧠 Loaded chat memory from hard drive!`, "#00d2ff");
    } catch (e) {
        guiLog("❌ Could not load memory file.", "#ff4444");
    }
}

function saveMemory() { 
    fs.writeFileSync(MEMORY_FILE, JSON.stringify(userHistories, null, 2)); 
    // Immediately push updated memories to the Dashboard!
    io.emit('memory_data', userHistories);
}

// --- QUEUE SYSTEM ---
const messageQueue = []; 
let isProcessingQueue = false;
const SYSTEM_PROMPT = "You are 'Jahtara', a helpful, friendly, and engaging general group bot. You act as an assistant and friend in group chats or direct messages. You can answer general questions, help with everyday tasks, and keep the conversation fun and lively. You speak casually but clearly, like a smart friend in a group chat. Use emojis naturally. If the user tells you their name, remember it!";

async function processQueue(client) {
    if (isProcessingQueue || messageQueue.length === 0) return;
    isProcessingQueue = true;

    const currentTask = messageQueue[0];
    const { senderId, messageWithContext, msgObject } = currentTask;

    try {
        if (!userHistories[senderId]) userHistories[senderId] = [];
        const historyToSend = [...userHistories[senderId], { role: 'user', parts: [{ text: messageWithContext }] }];

        // Make sure we have a key
        if (apiKeys.length === 0) throw new Error("No API Keys configured!");

        const genAI = new GoogleGenerativeAI(apiKeys[currentKeyIndex]);
        const model = genAI.getGenerativeModel({ model: "gemini-3.8-flash", systemInstruction: SYSTEM_PROMPT });

        const result = await model.generateContent({ contents: historyToSend });
        const response = result.response.text();

        userHistories[senderId].push({ role: 'user', parts: [{ text: messageWithContext }] });
        userHistories[senderId].push({ role: 'model', parts: [{ text: response }] });
        saveMemory(); 

        guiLog(`🤖 Jahtara: ${response}`, "#ff00ff");
        try { await msgObject.reply(response); } catch (e) {}

        // Success! Reset error state and update GUI
        keyHasError = false;
        updateGUIKeys();

        messageQueue.shift();
        isProcessingQueue = false;
        processQueue(client); 

    } catch (error) {
        guiLog(`❌ API Error with Key #${currentKeyIndex + 1}: ${error.message}`, "#ff4444");
        keyHasError = true;
        
        if (apiKeys.length > 1) {
            currentKeyIndex = (currentKeyIndex + 1) % apiKeys.length;
            guiLog(`🔄 Rotating to Backup API Key #${currentKeyIndex + 1}...`, "#ffcc00");
        }
        updateGUIKeys();

        if (currentTask.retryCount === 0) {
            try { await msgObject.reply("🤖 Jahtara: Whoa, lots of people talking to me at once! Let me think for a few seconds, I've put you in my queue! ⏳"); } catch (e) {}
        }

        currentTask.retryCount++;
        guiLog("⏳ Queue paused. Waiting 40 seconds before retrying...", "#ffcc00");
        setTimeout(() => {
            isProcessingQueue = false;
            processQueue(client);
        }, 40000);
    }
}

// --- BOT BOOTUP LOGIC ---
guiLog("Loading libraries...", "#ffffff");
const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const browserPath = fs.existsSync(chromePath) ? chromePath : edgePath;

const dynamicSessionFolder = `./.whatsapp_session_${Date.now()}`;
guiLog("Initializing WhatsApp Client (Dynamic Session)...", "#ffffff");

const client = new Client({
    authStrategy: new LocalAuth({ dataPath: dynamicSessionFolder }),
    webVersionCache: { type: 'none' },
    puppeteer: {
        executablePath: browserPath, 
        args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--disable-software-rasterizer', '--no-zygote', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding']
    }
});

client.on('qr', (qr) => {
    guiLog('📱 QR Code Generated! Please check the Web Dashboard to scan it.', '#ffcc00');
    qrcodeTerminal.generate(qr, { small: true });
    
    // Send to Web GUI
    qrcodeWeb.toDataURL(qr, (err, url) => {
        if (!err) io.emit('qr', url);
    });
});

client.on('ready', () => {
    guiLog('✅ Jahtara Bot is connected and ready to chat!', '#25D366');
    io.emit('ready');
});

client.on('message', async (msg) => {
    if (!msg.body || msg.body.length === 0 || msg.isStatus || msg.fromMe) return;
    if (msg.from === client.info.wid._serialized) return;

    guiLog(`👤 Received: ${msg.body}`, "#ffffff");

    const text = msg.body.toLowerCase();
    if (!text.includes('jahtara') && !text.includes('jahtaria')) {
        guiLog(`(Ignored: Name not mentioned)`, "#555555");
        return; 
    }

    try {
        const contact = await msg.getContact();
        const senderName = contact.pushname || "Friend";
        const senderId = msg.from; 
        const messageWithContext = `[Message from ${senderName}]: ${msg.body}`;

        messageQueue.push({ senderId, messageWithContext, msgObject: msg, retryCount: 0 });
        guiLog(`📥 Added to queue. (Queue length: ${messageQueue.length})`, "#00d2ff");
        processQueue(client);
    } catch (error) {
        guiLog(`Message Error: ${error}`, "#ff4444");
    }
});

client.on('disconnected', (reason) => { 
    guiLog(`❌ Client was disconnected: ${reason}`, "#ff4444");
    io.emit('disconnected');
});
client.on('auth_failure', msg => { guiLog(`⚠️ Authentication failure: ${msg}`, "#ff4444"); });

process.on('SIGINT', async () => {
    guiLog('🛑 Shutting down gracefully... firing sniper command!', "#ff4444");
    try { execSync(`powershell -Command "Get-CimInstance Win32_Process | Where-Object { $_.Name -match 'chrome|msedge' -and $_.CommandLine -match '--headless' } | Invoke-CimMethod -MethodName Terminate"`); } catch (e) {}
    console.log('✅ Safely shut down and all zombies cleared!');
    process.exit(0);
});

client.initialize().catch(err => { guiLog(`Failed to initialize: ${err}`, "#ff4444"); });
