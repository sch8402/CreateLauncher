'use strict'
const fs = require('node:fs')
const path = require('node:path')
const { randomUUID } = require('node:crypto')
const { localCopy, matches, required } = require('./approved-downloads')
const legacy = require('./retire-319')
const defaults = path.join(__dirname, '..', 'managed-config')
const files = require('./stock-packs.json')
const korean = 'create_companion:map_ko'

function writeNew(file, bytes, replace = false) {
    const tmp = file + '.' + randomUUID() + '.tmp'
    try {
        fs.writeFileSync(tmp, bytes, { flag: 'wx' })
        if (replace) fs.renameSync(tmp, file)
        else fs.copyFileSync(tmp, file, fs.constants.COPYFILE_EXCL)
    } finally {
        if (fs.existsSync(tmp)) fs.unlinkSync(tmp)
    }
}

function readList(raw, key, fallback) {
    const re = new RegExp('^' + key + ':([^\\r\\n]*)', 'gm')
    const rows = [...raw.matchAll(re)]
    let value
    try {
        value = rows.length ? JSON.parse(rows[0][1]) : fallback
        if (rows.length > 1 || !Array.isArray(value) || !value.every(id => typeof id === 'string')) throw Error()
    } catch {
        throw required(['options.txt'], 'settings')
    }
    return value
}
function replaceList(raw, key, list) {
    const re = new RegExp('^' + key + ':[^\\r\\n]*', 'm')
    const next = key + ':' + JSON.stringify(list)
    const nl = raw.includes('\r\n') ? '\r\n' : '\n'
    if (re.test(raw)) return raw.replace(re, () => next)
    return raw + (raw.endsWith('\n') ? '' : nl) + next + nl
}

function otherName(pin, dir) {
    const dot = pin.filename.lastIndexOf('.')
    for (let n = 1; n <= 50; n++) {
        const candidate = pin.filename.slice(0, dot) + ' - Create 320' + (n === 1 ? '' : '-' + n) + '.zip'
        if (!fs.existsSync(path.join(dir, candidate))) return candidate
    }
    throw required([pin.filename], 'conflict')
}

// The five bundled files and the built-in map translation survive migration. A
// previous active list is a preference, including when it contains only vanilla.
async function preparePacks(dir, installed, checkStopped, hadOptions) {
    if (!installed.has('create_companion')) throw required(['create_companion'])
    legacy.validate(dir)
    const state = path.join(dir, '.msr-bundled-pack')
    const marker = 'visual-packs-320.json'
    const options = path.join(dir, 'options.txt')
    const folder = path.join(dir, 'resourcepacks')
    fs.mkdirSync(folder, { recursive: true })
    fs.mkdirSync(state, { recursive: true })
    const raw = fs.readFileSync(options, 'utf8')
    const selected = readList(raw, 'resourcePacks', ['vanilla'])
    const incompatible = readList(raw, 'incompatibleResourcePacks', [])
    const last = legacy.record(state, marker)
    const migration = legacy.plan(state, folder)
    const fresh = !hadOptions || !/^resourcePacks:/m.test(raw)
    const shipped = [...files.map(p => 'file/' + p.filename), korean]
    const valid = last?.version === '3.1.20' && Array.isArray(last.order) &&
        last.order.length === shipped.length && last.order.every(x => typeof x === 'string') &&
        last.order.at(-1) === korean
    const old = valid ? last.order : migration.old?.order.slice(0, shipped.length) || shipped
    const staged = []
    const order = []
    for (const pin of files) {
        const found = localCopy(pin, folder)
        if (found) {
            order.push('file/' + found.name)
            continue
        }
        const data = fs.readFileSync(path.join(defaults, 'resourcepacks', pin.filename))
        if (!matches(data, pin)) throw required([pin.filename], 'bundle')
        const name = fs.existsSync(path.join(folder, pin.filename)) ? otherName(pin, folder) : pin.filename
        staged.push({ name, data })
        order.push('file/' + name)
    }
    order.push(korean)
    const remap = new Map()
    // Only redirect a missing managed file. A replacement at the same path may
    // belong to the player, who should keep both the file and its selection.
    for (let i = 0; i < files.length; i++) {
        const id = old[i]
        if (order[i] === id || !id.startsWith('file/')) continue
        const file = id.slice(5)
        if (file.endsWith('.zip') && path.basename(file) === file && !fs.existsSync(path.join(folder, file))) {
            remap.set(id, order[i])
        }
    }
    const updateList = list => list.filter(id => !migration.ids.has(id))
        .map(id => remap.get(id) || id)
        .filter((id, i, a) => !order.includes(id) || a.indexOf(id) === i)
    const active = fresh ? ['vanilla', ...order] : updateList(selected)
    // Older launcher profiles without a selectable map pack used a bundled
    // translation. Never opt back in if this user already had a pack receipt.
    if (!fresh && !valid && !migration.old && !last && !fs.existsSync(path.join(state, marker)) &&
        !fs.existsSync(path.join(state, 'visual-packs-319.json')) &&
        !fs.existsSync(path.join(state, 'retire-319.pending')) && !active.includes(korean)) active.push(korean)
    const compat = updateList(incompatible)
    if (fresh) {
        for (const id of readList(fs.readFileSync(path.join(defaults, 'options.txt'), 'utf8'), 'incompatibleResourcePacks', [])) {
            const name = order[shipped.indexOf(id)]
            if (name && active.includes(name) && !compat.includes(name)) compat.push(name)
        }
    }
    let next = raw
    if (!/^resourcePacks:/m.test(raw) || JSON.stringify(active) !== JSON.stringify(selected)) next = replaceList(next, 'resourcePacks', active)
    if (JSON.stringify(compat) !== JSON.stringify(incompatible)) next = replaceList(next, 'incompatibleResourcePacks', compat)
    const update = !valid || order.some((id, i) => id !== old[i])
    if (staged.length || migration.moves.length || next !== raw || update) {
        checkStopped()
        legacy.validate(dir)
        if (fs.readFileSync(options, 'utf8') !== raw) throw required(['options.txt'], 'settings')
        for (const item of staged) writeNew(path.join(folder, item.name), item.data)
        if (next !== raw) {
            const backup = path.join(state, 'options-before-visual-packs-320.txt')
            if (!fs.existsSync(backup)) fs.copyFileSync(options, backup, fs.constants.COPYFILE_EXCL)
            if (fs.readFileSync(options, 'utf8') !== raw) throw required(['options.txt'], 'settings')
            writeNew(options, next, true)
        }
        legacy.retire(state, migration.moves)
    }
    if (fs.readFileSync(options, 'utf8') !== next) throw required(['options.txt'], 'settings')
    for (const [i, pin] of files.entries()) {
        const dest = path.join(folder, order[i].slice(5))
        if (!fs.existsSync(dest) || !matches(fs.readFileSync(dest), pin)) throw required([pin.filename])
    }
    if (update) writeNew(path.join(state, marker), JSON.stringify({version:'3.1.20', order}, null, 2), true)
    legacy.finish(state)
}
module.exports = { preparePacks }

