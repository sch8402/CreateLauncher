'use strict'
const fs = require('node:fs')
const path = require('node:path')
const { randomUUID } = require('node:crypto')
const { resourcePacks, fetchFiles, localCopy, matches, required } = require('./punchy')
const defaults = path.join(__dirname, '..', 'managed-config')
const files = require('./stock-packs.json')
const korean = 'create_companion:map_ko'
const animations = 'punchy:punchy'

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
        const candidate = pin.filename.slice(0, dot) + ' - Create 319' + (n === 1 ? '' : '-' + n) + '.zip'
        if (!fs.existsSync(path.join(dir, candidate))) return candidate
    }
    throw required([pin.filename], 'conflict')
}

// First launch applies the complete, tested order. On later launches preserve manual
// opt-outs and pack ordering, including when an active file was renamed or repaired.
async function preparePacks(dir, installed, checkStopped, preloaded) {
    const state = path.join(dir, '.msr-bundled-pack')
    const record = path.join(state, 'visual-packs-319.json')
    const options = path.join(dir, 'options.txt')
    const folder = path.join(dir, 'resourcepacks')
    const need = new Set(['create_companion','punchy',...resourcePacks.flatMap(p => p.requires)])
    const absent = [...need].filter(key => !installed.has(key))
    if (absent.length) throw required(absent)
    const incoming = preloaded || await fetchFiles(dir, resourcePacks)
    fs.mkdirSync(folder, { recursive: true })
    fs.mkdirSync(state, { recursive: true })
    const raw = fs.readFileSync(options, 'utf8')
    const selected = readList(raw, 'resourcePacks', ['vanilla'])
    const incompatible = readList(raw, 'incompatibleResourcePacks', [])
    let last
    try { last = JSON.parse(fs.readFileSync(record, 'utf8')) } catch (err) {
        if (err.code !== 'ENOENT' && !(err instanceof SyntaxError)) throw err
    }
    const first = last?.version !== '3.1.19' || !Array.isArray(last?.order) ||
        last.order.length !== files.length + resourcePacks.length + 2 || !last.order.every(x=>typeof x === 'string') ||
        !/^resourcePacks:/m.test(raw)
    const staged = []
    const chosen = []
    const all = [...files, ...resourcePacks]
    for (const pin of all) {
        let data = pin.packId ? incoming.get(pin.packId) : null
        if (pin.packId && (!data || !matches(data, pin))) throw required([pin.filename])
        const found = localCopy(pin, folder)
        if (found) {
            chosen.push('file/' + found.name)
            continue
        }
        if (!data) data = fs.readFileSync(path.join(defaults, 'resourcepacks', pin.filename))
        if (!matches(data, pin)) throw required([pin.filename], 'bundle')
        // Preserve any unrecognised personal ZIP, even under an official filename.
        const name = fs.existsSync(path.join(folder, pin.filename)) ? otherName(pin, folder) : pin.filename
        staged.push({ name, data })
        chosen.push('file/' + name)
    }
    const order = [...chosen.slice(0,files.length), korean, ...chosen.slice(files.length), animations]
    const shipped = [...files.map(p=>'file/'+p.filename),korean,...resourcePacks.map(p=>'file/'+p.filename),animations]
    const old = first ? shipped : last.order
    const remap = new Map(old.map((k,i)=>[k,order[i]]))
    const ours = new Set([...shipped, ...order])
    const dedup = list => list.filter((s, i) => !ours.has(s) || list.indexOf(s) === i)
    let active
    if (first) {
        const others = selected.filter(id => !ours.has(id) && id !== 'vanilla')
        const pos = selected.findIndex(id => ours.has(id))
        const before = pos < 0 ? others.length : selected.slice(0,pos).filter(id => id !== 'vanilla').length
        active = ['vanilla', ...others.slice(0,before), ...order, ...others.slice(before)]
    } else {
        active = order.some((x,i)=>x !== old[i]) ? dedup(selected.map(k=>remap.get(k) || k)) : selected
    }
    let next = raw
    if (!/^resourcePacks:/m.test(raw) || JSON.stringify(active) !== JSON.stringify(selected)) {
        next = replaceList(next,'resourcePacks',active)
    }
    const defaultsList = readList(fs.readFileSync(path.join(defaults,'options.txt'),'utf8'), 'incompatibleResourcePacks', [])
    const compat = first ? [...incompatible] : incompatible.map(k=>remap.get(k) || k)
    for (const key of defaultsList) {
        const id = order[shipped.indexOf(key)]
        if (id && active.includes(id) && !compat.includes(id)) compat.push(id)
    }
    if (JSON.stringify(compat) !== JSON.stringify(incompatible)) next = replaceList(next, 'incompatibleResourcePacks', compat)
    const update = first || order.some((x,i)=>x !== old[i])
    if (staged.length || next !== raw || update) {
        checkStopped()
        if (fs.readFileSync(options, 'utf8') !== raw) throw required(['options.txt'], 'settings')
        for (const item of staged) writeNew(path.join(folder,item.name),item.data)
        if (next !== raw) {
            const backup = path.join(state, 'options-before-visual-packs-319.txt')
            if (!fs.existsSync(backup)) fs.copyFileSync(options, backup, fs.constants.COPYFILE_EXCL)
            if (fs.readFileSync(options, 'utf8') !== raw) throw required(['options.txt'], 'settings')
            writeNew(options, next, true)
        }
    }
    const actual = readList(fs.readFileSync(options,'utf8'), 'resourcePacks', [])
    if (JSON.stringify(actual) !== JSON.stringify(active) || first && !order.every(s=>actual.includes(s))) {
        throw required(['options.txt'],'settings')
    }
    for (const [i,pin] of all.entries()) {
        const dest = path.join(folder,chosen[i].slice(5))
        if (!fs.existsSync(dest) || !matches(fs.readFileSync(dest),pin)) throw required([pin.filename])
    }
    if (update) writeNew(record, JSON.stringify({version:'3.1.19', order}, null, 2), true)
}
module.exports = { preparePacks }
