// The bridge for Assimilis Desktop's own local windows (the character, the quick box, the address page). It offers a
// few named actions and nothing else: no Node, no file system, no shell. The World window never gets this preload.
const { contextBridge, ipcRenderer } = require('electron');

const listen = (channel) => (fn) => {
  const handler = (_e, value) => { try { fn(value); } catch (_) {} };
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
};

contextBridge.exposeInMainWorld('assimilisDesktop', {
  ask: (text, opts) => ipcRenderer.invoke('assimilis:ask', String(text || ''), { voice: !!(opts && opts.voice) }),
  doTask: (text) => ipcRenderer.invoke('assimilis:do', String(text || '')),
  overlayInteractive: (on) => ipcRenderer.send('assimilis:overlay-interactive', !!on),
  onOverlayShow: listen('overlay:show'),
  onOverlayClear: listen('overlay:clear'),
  onOverlaySteps: listen('overlay:steps'),
  onOverlayPick: listen('overlay:pick'),
  onVoiceStart: listen('voice:start'),
  onInk: listen('voice:ink'),
  onVoicePlay: listen('voice:play'),
  onVoiceSay: listen('voice:say'),
  onVoiceHush: listen('voice:hush'),
  voiceResult: (kind, result) => ipcRenderer.send('assimilis:voice-result', String(kind || ''), String(result || '')),
  speaking: (on) => ipcRenderer.send('assimilis:speaking', !!on),
  onBuddySpeaking: listen('buddy:speaking'),
  onMood: listen('buddy:mood'),
  openLink: (url) => ipcRenderer.send('assimilis:open-link', String(url || '')),
  wakeHeard: () => ipcRenderer.send('assimilis:wake-heard'),
  wakeReady: (ok, err) => ipcRenderer.send('assimilis:wake-ready', !!ok, String(err || '')),
  onWakePause: listen('wake:pause'),
  onDictate: listen('wake:dictate'),
  dictated: (text) => ipcRenderer.send('assimilis:dictated', String(text || '')),
  onInkDone: listen('voice:ink-done'),
  onAgents: listen('overlay:agents'),
  quizScore: (title, right, total) => ipcRenderer.send('assimilis:quiz', String(title || ''), Number(right) || 0, Number(total) || 0),
  openAgent: (id) => ipcRenderer.send('assimilis:agent-open', String(id || '')),
  onVoiceStop: listen('voice:stop'),
  voiceAudio: (b64, mime) => ipcRenderer.send('assimilis:voice-audio', String(b64 || ''), String(mime || '')),
  voiceSilence: () => ipcRenderer.send('assimilis:voice-silence'),
  areaPicked: (rect) => ipcRenderer.send('assimilis:area', rect || null),
  stop: () => ipcRenderer.invoke('assimilis:stop'),
  transcribe: (base64, mime) => ipcRenderer.invoke('assimilis:transcribe', String(base64 || ''), String(mime || '')),
  settings: () => ipcRenderer.invoke('assimilis:settings'),
  saveBrain: (v) => ipcRenderer.invoke('assimilis:save-brain', JSON.parse(JSON.stringify(v || {}))),
  testBrain: () => ipcRenderer.invoke('assimilis:test-brain'),
  saveJarvis: (v) => ipcRenderer.invoke('assimilis:save-jarvis', Object.assign({}, v || {})),
  testSound: () => ipcRenderer.send('assimilis:test-sound'),
  setOrigin: (origin) => ipcRenderer.invoke('assimilis:set-origin', String(origin || '')),
  setShortcuts: (keys) => ipcRenderer.invoke('assimilis:set-shortcuts', Object.assign({}, keys || {})),
  openWorld: () => ipcRenderer.send('assimilis:open-world'),
  openQuick: (listenNow) => ipcRenderer.send('assimilis:quick', !!listenNow),
  hideQuick: () => ipcRenderer.send('assimilis:hide-quick'),
  setQuickHeight: (h) => ipcRenderer.send('assimilis:quick-height', Number(h) || 0),
  drag: (dx, dy) => ipcRenderer.send('assimilis:drag', Number(dx) || 0, Number(dy) || 0),
  dragEnd: () => ipcRenderer.send('assimilis:drag-end'),
  onQuickOpen: listen('quick:open'),
  onThinking: listen('buddy:thinking'),
  onReact: listen('buddy:react'),
  onSize: listen('buddy:size'),
  onVisible: listen('buddy:visible'),
  welcomeState: () => ipcRenderer.invoke('assimilis:welcome-state'),
  welcomeSet: (patch) => ipcRenderer.send('assimilis:welcome-set', Object.assign({}, patch || {})),
  welcomePane: (name) => ipcRenderer.send('assimilis:welcome-pane', String(name || '')),
  welcomeHear: () => ipcRenderer.send('assimilis:welcome-hear'),
  welcomeTour: () => ipcRenderer.invoke('assimilis:welcome-tour'),
  welcomeDone: () => ipcRenderer.send('assimilis:welcome-done')
});
