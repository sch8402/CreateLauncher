const { app, ipcMain, safeStorage } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

function directory() {
    const dir = path.join(app.getPath('userData'), 'skin-credentials');
    fs.mkdirSync(dir, { recursive: true });
    return dir;
}

function tokenFile(name) {
    if (typeof name !== 'string' ||
        !/^[A-Za-z0-9_]{1,16}$/.test(name)) {
        throw new Error('Invalid player name');
    }

    return path.join(directory(), name.toLowerCase() + '.bin');
}

function registerSkinCredentials() {
    ipcMain.handle('create-skin:storage-available', () => {
        return safeStorage.isEncryptionAvailable();
    });

    ipcMain.handle('create-skin:save-token', (event, name, token) => {
        if (!safeStorage.isEncryptionAvailable()) {
            throw new Error('Encryption unavailable');
        }

        if (typeof token !== 'string' ||
            !/^[A-Za-z0-9_-]{43}$/.test(token)) {
            throw new Error('Invalid token');
        }

        const file = tokenFile(name);
        const encrypted = safeStorage.encryptString(token);

        fs.writeFileSync(file, encrypted);
        return true;
    });

    ipcMain.handle('create-skin:load-token', (event, name) => {
        if (!safeStorage.isEncryptionAvailable()) {
            return null;
        }

        const file = tokenFile(name);

        if (!fs.existsSync(file)) {
            return null;
        }

        return safeStorage.decryptString(fs.readFileSync(file));
    });

    ipcMain.handle('create-skin:forget-token', (event, name) => {
        fs.rmSync(tokenFile(name), { force: true });
        return true;
    });
}

module.exports = { registerSkinCredentials };
