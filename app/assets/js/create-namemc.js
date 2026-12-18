const { BrowserWindow, ipcMain, session } = require('electron')

const START_URL =
    'https://ko.namemc.com/minecraft-skins/trending/monthly'

let active = false

function allowed(value) {
    try {
        const url = new URL(value)

        return url.protocol === 'https:' &&
            !url.username &&
            !url.password &&
            (
                url.hostname === 'namemc.com' ||
                url.hostname.endsWith('.namemc.com') ||
                url.hostname === 'textures.minecraft.net'
            )
    } catch {
        return false
    }
}

function registerNameMC(getMainWindow) {
    ipcMain.handle('create-skin:namemc', async event => {
        const parent = getMainWindow()

        if (!parent || event.sender !== parent.webContents) {
            throw new Error('Unauthorized request')
        }

        if (active) return null

        active = true

        try {
            return await new Promise((resolve, reject) => {
                const isolated = session.fromPartition(
                    'create-namemc-' + Date.now()
                )

                isolated.setPermissionRequestHandler(
                    (_, permission, callback) => callback(false)
                )

                isolated.setPermissionCheckHandler(() => false)

                const browser = new BrowserWindow({
                    parent,
                    modal: true,
                    title: 'Create Launcher - NameMC',
                    width: 1100,
                    height: 760,
                    autoHideMenuBar: true,
                    webPreferences: {
                        session: isolated,
                        nodeIntegration: false,
                        contextIsolation: true,
                        sandbox: true,
                        webSecurity: true,
                        devTools: false
                    }
                })

                let finished = false

                function finish(result, error) {
                    if (finished) return
                    finished = true

                    isolated.removeListener(
                        'will-download', onDownload
                    )

                    if (!browser.isDestroyed()) browser.destroy()

                    if (error) reject(error)
                    else resolve(result)
                }

                async function onDownload(e, item, contents) {
                    e.preventDefault()

                    if (contents !== browser.webContents) return

                    try {
                        const url = item.getURL()

                        if (!allowed(url)) {
                            throw new Error('Unsupported download URL')
                        }

                        const response = await isolated.fetch(url, {
                            redirect: 'error',
                            signal: AbortSignal.timeout(15000)
                        })

                        if (!response.ok) {
                            throw new Error('Skin download failed')
                        }

                        const reader = response.body.getReader()
                        const chunks = []
                        let size = 0

                        try {
                            while (true) {
                                const { done, value } = await reader.read()
                                if (done) break

                                size += value.byteLength

                                if (size > 256 * 1024) {
                                    throw new Error('Skin exceeds 256KiB')
                                }

                                chunks.push(Buffer.from(value))
                            }
                        } finally {
                            await reader.cancel().catch(() => {})
                        }

                        const png = Buffer.concat(chunks)

                        const signature = Buffer.from([
                            137, 80, 78, 71, 13, 10, 26, 10
                        ])

                        if (png.length < 24 ||
                            !png.subarray(0, 8).equals(signature) ||
                            png.toString('ascii', 12, 16) !== 'IHDR' ||
                            png.readUInt32BE(16) !== 64 ||
                            ![32, 64].includes(png.readUInt32BE(20))) {
                            throw new Error('Invalid Minecraft skin PNG')
                        }

                        finish(png.toString('base64'))
                    } catch (error) {
                        finish(null, error)
                    }
                }

                isolated.on('will-download', onDownload)

                browser.webContents.on('will-navigate', (e, url) => {
                    if (!allowed(url)) e.preventDefault()
                })

                browser.webContents.on('will-redirect', (e, url) => {
                    if (!allowed(url)) e.preventDefault()
                })

                browser.webContents.setWindowOpenHandler(
                    () => ({ action: 'deny' })
                )

                browser.on('closed', () => finish(null))

                browser.loadURL(START_URL).catch(error => {
                    finish(null, error)
                })
            })
        } finally {
            active = false
        }
    })
}

module.exports = { registerNameMC }
