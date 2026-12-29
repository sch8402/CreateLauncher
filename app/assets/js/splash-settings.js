'use strict'

const fs = require('node:fs')
const path = require('node:path')
const { randomUUID } = require('node:crypto')
const toml = require('toml')

// Patch one boolean without reserializing the player's TOML, comments or newline style.
function patched(raw) {
    const bom = raw.startsWith('\uFEFF') ? '\uFEFF' : ''
    const src = raw.slice(bom.length)
    const config = toml.parse(src)
    if (config.splashes?.splashEffects === false) return raw
    const nl = src.includes('\r\n') ? '\r\n' : '\n'
    const lines = src.split(nl)
    const section = /^[ \t]*\[[ \t]*(?:splashes|"splashes"|'splashes')[ \t]*\][ \t]*(?:#.*)?$/
    const key = /^([ \t]*(?:splashEffects|"splashEffects"|'splashEffects')[ \t]*=[ \t]*)true([ \t]*(?:#.*)?)$/
    const start = lines.findIndex(s => section.test(s))
    if (start === -1) {
        if (config.splashes !== undefined) throw new Error('Unexpected splashes format')
        if (lines.at(-1) !== '') lines.push('')
        lines.push('[splashes]', 'splashEffects = false', '')
    } else {
        let found = false
        for (let i = start + 1; i < lines.length; i++) {
            if (/^\s*\[/.test(lines[i])) break
            if (!key.test(lines[i])) continue
            lines[i] = lines[i].replace(key, '$1false$2')
            found = true
            break
        }
        if (!found) lines.splice(start + 1, 0, 'splashEffects = false')
    }
    const updated = lines.join(nl)
    const after = toml.parse(updated)
    if (!config.splashes) config.splashes = Object.create(null)
    config.splashes.splashEffects = false
    if (JSON.stringify(after) !== JSON.stringify(config) &&
        !require('node:util').isDeepStrictEqual(JSON.parse(JSON.stringify(after)), JSON.parse(JSON.stringify(config)))) {
        throw new Error('Unexpected TOML change')
    }
    return bom + updated
}

function ensureSplashSetting(gameDir) {
    let folder = gameDir
    try {
        for (const item of ['config', 'subtle_effects']) {
            folder = path.join(folder, item)
            if (!fs.existsSync(folder)) fs.mkdirSync(folder)
            if (!fs.lstatSync(folder).isDirectory()) throw new Error('Linked config directory')
        }
        const file = path.join(folder, 'entities.toml')
        const stat = fs.lstatSync(file, {throwIfNoEntry:false})
        if (stat && (!stat.isFile() || stat.nlink !== 1 || stat.size > 1048576)) throw new Error('Unsafe config file')
        const bytes = stat ? fs.readFileSync(file) : Buffer.alloc(0)
        const raw = bytes.toString('utf8')
        if (!Buffer.from(raw).equals(bytes)) throw new Error('Invalid configuration encoding')
        const output = patched(raw)
        if (output === raw) return
        const tmp = file + '.' + randomUUID() + '.tmp'
        try {
            fs.writeFileSync(tmp,output,{flag:'wx',mode:0o600,flush:true})
            if (stat ? !fs.readFileSync(file).equals(bytes) : fs.existsSync(file)) throw new Error('Concurrent edit')
            fs.renameSync(tmp, file)
        } finally { fs.rmSync(tmp,{force:true}) }
    } catch {
        throw new Error('물보라 설정을 바꿀 수 없습니다. config/subtle_effects/entities.toml 파일의 형식과 쓰기 권한을 확인해 주세요.')
    }
}
module.exports = { ensureSplashSetting, patched }
