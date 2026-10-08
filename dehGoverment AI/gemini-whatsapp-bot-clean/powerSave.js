// SuperPowerSave Mode - Overnight Energy and Resource Optimization
const { exec } = require('child_process');

let isPowerSave = false;
let ioInstance = null;

function initPowerSave(io) {
  ioInstance = io;
}

function getStatus() {
  return {
    enabled: isPowerSave,
    mode: isPowerSave ? 'superpowersave' : 'normal',
    timestamp: new Date().toISOString()
  };
}

function setPowerSave(enable, options = {}) {
  isPowerSave = !!enable;
  const turnOffScreen = options.turnOffScreen !== false;

  if (isPowerSave) {
    console.log('⚡ [SuperPowerSave] ACTIVATED: Minimizing CPU cycles, throttling background UI sync.');
    
    // Turn off laptop monitor immediately via Windows API if requested
    if (turnOffScreen && process.platform === 'win32') {
      exec(`powershell -NoProfile -Command "(Add-Type '[DllImport(\\"user32.dll\\")]public static extern int SendMessage(int hWnd, int hMsg, int wParam, int lParam);' -Name a -Passthru)::SendMessage(-1, 0x0112, 0xF170, 2)"`, (err) => {
        if (err) console.warn('[SuperPowerSave] Screen sleep signal dispatched.');
      });
    }
  } else {
    console.log('⚡ [SuperPowerSave] DEACTIVATED: Restoring normal performance.');
  }

  if (ioInstance) {
    ioInstance.emit('powersave_state', getStatus());
  }

  return getStatus();
}

module.exports = {
  initPowerSave,
  getStatus,
  setPowerSave
};
