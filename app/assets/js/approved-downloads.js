'use strict'

// Only the exact approved Modrinth artifacts may be fetched by this launcher.
const fs = require('node:fs')
const path = require('node:path')
const https = require('node:https')
const { createHash, randomUUID } = require('node:crypto')
const { mods } = require('./visuals.json')
const pins = new Map(mods.map(spec => [spec.modId, spec]))

function matches(data, pin) {
    return data.length === pin.bytes &&
        createHash('sha256').update(data).digest('hex').toUpperCase() === pin.sha256 &&
        createHash('sha512').update(data).digest('hex') === pin.sha512
}

function download(pin) {
    return new Promise((resolve, reject) => {
        const req = https.get(pin.source, {
            headers: { 'User-Agent': 'CreateLauncher/3.1.22 (https://github.com/sch8402/CreateLauncher)' }
        }, res => {
            res.once('error', fail)
            res.once('aborted', () => fail(new Error('Interrupted transfer')))
            const length = res.headers['content-length']
            if (res.statusCode !== 200 || (length != null && Number(length) !== pin.bytes)) {
                return fail(new Error('Unexpected Modrinth response'))
            }
            const chunks = []
            let size = 0
            res.on('data', chunk => {
                size += chunk.length
                if (size > pin.bytes) return fail(new Error('Oversized download'))
                chunks.push(chunk)
            })
            res.once('end', () => {
                clearTimeout(timer)
                const data = Buffer.concat(chunks)
                if (!matches(data, pin)) return fail(new Error('Checksum mismatch'))
                resolve(data)
            })
        })
        const timer = setTimeout(() => fail(new Error('Modrinth timeout')), 12000)
        function fail(error) {
            clearTimeout(timer)
            reject(error)
            req.destroy()
        }
        req.once('error', fail)
    })
}

function localCopy(pin, dir) {
    if (!fs.existsSync(dir)) return
    const ext = path.extname(pin.filename)
    const names = fs.readdirSync(dir).filter(name => path.extname(name).toLowerCase() === ext)
    if (names.includes(pin.filename)) names.unshift(pin.filename)
    for (const name of new Set(names)) {
        const file = path.join(dir, name)
        const stat = fs.lstatSync(file)
        if (!stat.isFile() || stat.size !== pin.bytes) continue
        const data = fs.readFileSync(file)
        if (matches(data, pin)) return { data, name }
    }
}

const active = new Map()

function required(names, reason = 'download') {
    const error = new Error('Required Create files: ' + names.join(', '))
    error.code = 'CREATE_FILES'
    error.files = [...new Set(names)]
    error.reason = reason
    return error
}

function assertSource(pin) {
    const url = new URL(pin.source)
    if (url.origin !== 'https://cdn.modrinth.com' || url.username || url.password ||
        !url.pathname.startsWith('/data/') || !/^[A-F0-9]{64}$/.test(pin.sha256) ||
        path.basename(pin.filename) !== pin.filename) throw new Error('Invalid managed download')
}

// The welcome screen can only populate this cache. It never changes an installed game.
async function obtain(pin, dir, cache) {
    assertSource(pin)
    const local = localCopy(pin, dir)
    if (local) return local.data
    const file = path.join(cache, pin.sha256 + '.bin')
    if (fs.existsSync(file)) {
        const stat = fs.lstatSync(file)
        if (stat.isFile() && stat.size === pin.bytes) {
            const bytes = fs.readFileSync(file)
            if (matches(bytes, pin)) return bytes
        }
    }
    for (let i = 0; i < 3; i++) {
        if (i) await new Promise(resolve => setTimeout(resolve, 450 * i))
        let data
        try {
            data = await download(pin)
        } catch (err) {
            console.warn('[Create] Download attempt', i + 1, pin.filename, err.message)
            if (i === 2) throw err
            continue
        }
        fs.mkdirSync(cache, { recursive: true })
        const part = file + '.' + randomUUID() + '.part'
        fs.writeFileSync(part, data, { flag: 'wx' })
        try {
            fs.renameSync(part, file)
        } finally {
            if (fs.existsSync(part)) fs.unlinkSync(part)
        }
        return data
    }
}

async function fetchFiles(gameDir, specs, progress) {
    let ready = 0
    if (specs.length) progress?.('download', ready, specs.length)
    const cache = path.join(gameDir, '.msr-bundled-pack', 'downloads-319')
    const pending = specs.map(pin => {
        const key = path.resolve(cache, pin.sha256)
        if (!active.has(key)) {
            const dir = path.join(gameDir, 'mods')
            const task = obtain(pin, dir, cache).finally(() => active.delete(key))
            active.set(key, task)
        }
        return active.get(key).then(bytes => {
            progress?.('download', ++ready, specs.length)
            return bytes
        })
    })
    const all = await Promise.allSettled(pending)
    const missing = specs.filter((p, i) => all[i].status === 'rejected' || !matches(all[i].value, p))
    if (missing.length) throw required(missing.map(p => p.filename))
    return new Map(specs.map((p, i) => [p.modId, all[i].value]))
}

function preload(gameDir, context) {
    return fetchFiles(gameDir, [...(context?.pins || pins).values()], context?.progress)
}

async function resolveMods(requested, dir, preloaded, approved = pins) {
    const ids = new Set(requested.map(row => row.modId))
    if (ids.size !== requested.length) throw new Error('Duplicate managed mod')
    const remote = requested.filter(row => row.source || approved.has(row.modId))
    for (const row of remote) {
        const pin = approved.get(row.modId)
        if (!pin || ['modId', 'version', 'filename', 'source', 'sha256', 'sha512', 'bytes']
            .some(key => row[key] !== pin[key]) || (pin.requires || []).some(id => !ids.has(id))) {
            throw new Error('Invalid external mod manifest: ' + row.modId)
        }
    }
    const resolved = preloaded || await fetchFiles(path.dirname(dir), remote)
    const missing = remote.filter(row => !resolved.has(row.modId) || !matches(resolved.get(row.modId), row))
    if (missing.length) throw required(missing.map(row => row.filename))
    return resolved
}

module.exports = { resolveMods, localCopy, preload, fetchFiles, required, matches }

