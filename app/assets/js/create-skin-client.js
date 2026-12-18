const https = require('node:https');
const crypto = require('node:crypto');

const API = 'https://sch8402.duckdns.org/create-api';

function download(url, limit = 256 * 1024) {
    return new Promise((resolve, reject) => {
        const req = https.get(url, response => {
            if (response.statusCode === 404 ||
                response.statusCode === 204) {
                response.resume();
                resolve(null);
                return;
            }

            if (response.statusCode !== 200) {
                response.resume();
                reject(new Error('HTTP ' + response.statusCode));
                return;
            }

            const chunks = [];
            let size = 0;

            response.on('data', chunk => {
                size += chunk.length;

                if (size > limit) {
                    req.destroy(new Error('Response too large'));
                    return;
                }

                chunks.push(chunk);
            });

            response.on('end', () => resolve(Buffer.concat(chunks)));
            response.on('error', reject);
        });

        req.setTimeout(10000, () => {
            req.destroy(new Error('Request timeout'));
        });

        req.on('error', reject);
    });
}

async function json(url) {
    const data = await download(url, 65536);
    return data ? JSON.parse(data.toString('utf8')) : null;
}

async function texture(url) {
    if (!/^https?:\/\/textures\.minecraft\.net\/texture\/[a-f0-9]{32,64}$/i.test(url || '')) {
        return null;
    }

    return download(url.replace(/^http:/, 'https:'));
}

async function original(name) {
    const profile = await json(
        'https://api.mojang.com/users/profiles/minecraft/' + name
    );

    if (!profile || !/^[a-f0-9]{32}$/i.test(profile.id)) {
        return null;
    }

    const session = await json(
        'https://sessionserver.mojang.com/session/minecraft/profile/' +
        profile.id
    );

    const property = session?.properties?.find(
        item => item.name === 'textures'
    );

    if (!property) return null;

    const textures = JSON.parse(
        Buffer.from(property.value, 'base64').toString('utf8')
    ).textures || {};

    const [skin, cape] = await Promise.all([
        texture(textures.SKIN?.url),
        texture(textures.CAPE?.url).catch(() => null)
    ]);

    return {
        skin,
        cape,
        model: textures.SKIN?.metadata?.model === 'slim'
            ? 'slim' : 'wide',
        source: 'mojang'
    };
}

async function resolveSkin(name) {
    if (!/^[A-Za-z0-9_]{1,16}$/.test(name || '')) {
        return null;
    }

    const [record, vanilla] = await Promise.all([
        json(API + '/v1/skins/' + name).catch(() => null),
        original(name).catch(() => null)
    ]);

    if (record && /^[a-f0-9]{64}$/.test(record.hash) &&
        ['slim', 'wide'].includes(record.model)) {

        try {
            const skin = await download(
                API + '/v1/textures/' + record.hash + '.png'
            );

            if (skin &&
                crypto.createHash('sha256').update(skin).digest('hex') === record.hash) {

                return {
                    skin,
                    cape: vanilla?.cape || null,
                    model: record.model,
                    source: 'custom'
                };
            }
        } catch (_) {
            // Fall back to Mojang skin.
        }
    }

    return vanilla;
}

module.exports = { resolveSkin };
