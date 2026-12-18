const fs = require('fs-extra')
const path = require('path')
const { prepareBundledFabricPack } = require('./bundled-fabric-pack')

function approvedPack() {
    return null
}

async function prepareManagedFabricPack(gameDir, server) {
    if (server.id !== 'create-26.4') {
        throw new Error('Invalid Create server profile.')
    }

    prepareBundledFabricPack(gameDir)

    const source = path.join(__dirname, '..', 'managed-config')

    fs.copySync(source, gameDir, {
        overwrite: false,
        errorOnExist: false
    })

    const font = path.join(gameDir, 'fonts', 'galmuri11.ttf')
    const config = path.join(gameDir, 'config', 'ModernUI', 'client.toml')

    if (fs.existsSync(font) && fs.existsSync(config)) {
        const fontPath = font.replace(/\\/g, '/')

        let text = fs.readFileSync(config, 'utf8')

        text = text.replace(
            /^(\s*)fontRegistrationList\s*=.*$/m,
            (_, indent) => indent + 'fontRegistrationList = [' +
                JSON.stringify(fontPath) + ']'
        )

        fs.writeFileSync(config, text, 'utf8')
    }

    console.log('[Create] Modpack and configuration ready.')
}

module.exports = { approvedPack, prepareManagedFabricPack }
