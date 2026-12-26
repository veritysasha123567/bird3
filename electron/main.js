const { app, BrowserWindow, Menu, net, protocol } = require('electron');
const path = require('path');
const { pathToFileURL } = require('url');

const ROOT = path.join(__dirname, '..', 'out');

// A custom scheme keeps the absolute /_next/ paths of the static export working and gives localStorage a stable origin.
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

function createWindow() {
  const win = new BrowserWindow({ width: 1280, height: 720, backgroundColor: '#6fb4e8', title: 'Bird Game 3' });
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.code === 'F11') {
      win.setFullScreen(!win.isFullScreen());
      event.preventDefault();
    }
  });
  win.loadURL('app://game/index.html');
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  protocol.handle('app', (request) => {
    const file = path.join(ROOT, decodeURIComponent(new URL(request.url).pathname));
    if (!file.startsWith(ROOT + path.sep)) return new Response('forbidden', { status: 403 });
    return net.fetch(pathToFileURL(file).toString());
  });
  createWindow();
});
app.on('window-all-closed', () => app.quit());
