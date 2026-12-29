'use strict'
// Retirement data contains no download locations. An arbitrary ZIP or JAR with a
// familiar name is never sufficient evidence that the launcher installed it.
const fs = require('node:fs')
const path = require('node:path')
const { randomUUID, createHash } = require('node:crypto')
const [mod, ...packs] = [
    {
        "filename": "punchy-3.2d-fabric-26.4-26.4.1.jar",
        "sha256": "70D7B040A0C1AF2A0A99EF9F66A024536EE78F3C12C16152031D098304C2C7E3",
        "bytes": 4536086
    },
    {
        "filename": "Drigo 3D Lantern's x Punchy.zip",
        "sha256": "779AF72745F9124FB91219FC0E03866CC1E8497B5457B5772F432B8B279487DB",
        "bytes": 5841542
    },
    {
        "filename": "Punched Backpacks.zip",
        "sha256": "B262126DFA415A8D58DC2D6579B847ECD0469D09B90569AED3554986A35A8651",
        "bytes": 53719
    }
]
const builtin = 'punchy:punchy'
const previous = 'visual-packs-319.json'
const done = 'visual-packs-320.json'
const pending = 'retire-319.pending'

function stat(file) {
    try { return fs.lstatSync(file) } catch (err) {
        if (err.code !== 'ENOENT') throw err
    }
}
function matches(file, spec) {
    const s = stat(file)
    return s?.isFile() && s.size === spec.bytes &&
        createHash('sha256').update(fs.readFileSync(file)).digest('hex').toUpperCase() === spec.sha256
}
function record(state, name) {
    const f = path.join(state, name)
    if (!stat(f)?.isFile()) return null
    try { return JSON.parse(fs.readFileSync(f, 'utf8')) } catch (err) {
        if (!(err instanceof SyntaxError)) throw err
        return null
    }
}
function known(state) {
    const old = record(state, previous)
    if (old?.version === '3.1.19' && Array.isArray(old.order) && old.order.length === 9 &&
        old.order.every(id => typeof id === 'string') && old.order[5] === 'create_companion:map_ko' &&
        old.order[8] === builtin) return old
    return null
}
function directory(dir) {
    const s = stat(dir)
    if (s && (!s.isDirectory() || s.isSymbolicLink())) throw Error('Unexpected managed directory: ' + path.basename(dir))
}
function validate(game) {
    for (const leaf of ['mods', 'resourcepacks', '.msr-bundled-pack']) directory(path.join(game, leaf))
    const opt = stat(path.join(game, 'options.txt'))
    if (opt && !opt.isFile()) throw Error('Unexpected options.txt')
}
// Remember the old receipt before the JAR transaction commits. If preparation stops
// between the mod and pack steps, the next PLAY can resume even without a pack index.
function remember(state, rows) {
    const proof = rows.some(row => row.modId === 'punchy' && row.filename === mod.filename &&
        row.sha256.toUpperCase() === mod.sha256)
    const file = path.join(state, pending)
    if (proof && !stat(path.join(state, done)) && !stat(file)) fs.writeFileSync(file, '319', { flag: 'wx' })
    return proof || (!stat(path.join(state, done)) && !!(known(state) || stat(file)?.isFile()))
}
function isRetiredMod(row, digest, proof) {
    return proof && row.modId === 'punchy' && row.filename === mod.filename &&
        digest === mod.sha256 && stat(row.file)?.isFile()
}
function originalName(spec, id) {
    const stock = 'file/' + spec.filename
    if (id === stock) return spec.filename
    const prefix = stock.slice(0, -4) + ' - Create 319'
    if (id?.startsWith(prefix) && /^(?:-(?:[2-9]|[1-4][0-9]|50))?\.zip$/.test(id.slice(prefix.length))) return id.slice(5)
}
function plan(state, folder) {
    const ids = new Set()
    const moves = []
    const old = known(state)
    const certified = stat(path.join(state, pending))?.isFile()
    const cache = path.join(state, 'downloads-319')
    if (stat(path.join(state, done))) return { ids, moves, old: null }
    directory(cache)
    if (old || certified) {
        ids.add(builtin)
        packs.forEach((pin, idx) => {
            const name = old ? originalName(pin, old.order[6 + idx]) : pin.filename
            if (!name) return
            const file = path.join(folder, name)
            if (stat(file)) {
                if (!matches(file, pin)) return
                moves.push({ file, pin })
            }
            ids.add('file/' + name)
        })
    }
    for (const pin of [mod, ...packs]) {
        const file = path.join(cache, pin.sha256 + '.bin')
        if (matches(file, pin)) moves.push({ file, pin })
    }
    return { ids, moves, old }
}
function retire(state, moves) {
    if (!moves.length) return
    const backup = path.join(state, 'retired-319-' + randomUUID())
    fs.mkdirSync(backup)
    for (const { file, pin } of moves) {
        directory(path.dirname(file))
        if (!matches(file, pin)) throw Error('Resource changed during update: ' + path.basename(file))
        fs.renameSync(file, path.join(backup, path.basename(file)))
    }
}
function finish(state) {
    const file = path.join(state, pending)
    if (stat(file)?.isFile() && fs.readFileSync(file, 'utf8') === '319') fs.unlinkSync(file)
}
module.exports = { validate, record, remember, isRetiredMod, plan, retire, finish }

