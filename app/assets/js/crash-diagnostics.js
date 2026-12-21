'use strict'

// No free-form log message, screen title, device path or stack trace is serialized.
const codes = [
    [/timeout whilst waiting for submit completion|timeout reached when waiting for VK semaphore/i, 'vk_wait'],
    [/VK_ERROR_DEVICE_LOST|GpuDeviceLossException/, 'gpu_lost'],
    [/outofmemoryerror|out.of.(?:device |video )?memory/i, 'memory'],
    [/xaero\.map|xaeroworldmap|xaero.s world map/i, 'map'],
    [/shadow atlas|glyph|create_font_compat|create_text_outline|ModernUI.*text/i, 'font'],
    [/vulkan|renderpearl|\bVK_ERROR_\w+/, 'vulkan'],
    [/GL_INVALID|OpenGL error/i, 'gl'],
    [/TextureUploader|failed to (?:upload|load) texture|texture atlas/i, 'texture'],
    [/shader|pipeline compilation/i, 'shader'],
    [/Mixin.*(?:fail|error)|InvalidInjection/i, 'mixin'],
    [/packet|netty|connection reset|disconnect|timed out/i, 'network'],
    [/failed to (?:load|reload).*resource|resource pack/i, 'resources'],
    [/Exception|Caused by:/, 'exception']
]
const screens = new Set('unknown loading world chat inventory enchant xaero pause container craft title settings guide disconnected other'.split(' '))
const dimensions = new Set(['overworld','nether','end','keep','raid_realm'])
const limit = 60

function eventsFromLog(raw, at, start) {
    if (!raw) return { logState:'missing', events:[] }
    const lines = raw.split(/\r?\n/)
    const results = new Map()
    let found = false
    const time = new Date(at)
    // Interpret clock-only lines against the local crash date, including midnight.
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i]
        if (line.length > 8192 || /\[CHAT\]|\[Not Secure\]|System chat:|whispers to/i.test(line)) continue
        const match = /^\[(\d\d):(\d\d):(\d\d)\] \[[^\]\r\n]{1,120}\/(INFO|WARN|ERROR|FATAL)\](?: \[[^\]]+\])?: (.*)$/.exec(line)
        if (!match) continue
        const stamp = new Date(time)
        stamp.setHours(+match[1], +match[2], +match[3], 0)
        if (stamp - at > 43200000) stamp.setDate(stamp.getDate()-1)
        const age = Math.floor((at - stamp) / 1000)
        if (age < 0 || age > 30 || stamp.getTime()+999 < start) continue
        found = true
        const level = match[4]
        if (level === 'INFO') continue
        let context = match[5]
        for (let j=i+1; j<Math.min(i+7,lines.length); j++) {
            if (!/^(?:\s+at |Caused by: |[\w.$]+(?:Exception|Error):)/.test(lines[j])) break
            context += '\n'+lines[j].slice(0,512)
        }
        const type = codes.find(([pattern]) => pattern.test(context))?.[1] || 'other'
        const key = age + '/' + level + '/' + type
        const item = results.get(key) || [age, level, type, 0]
        item[3] = Math.min(item[3]+1,9999)
        results.set(key,item)
    }
    const events = [...results.values()].sort((a,b)=>b[0]-a[0])
    return { logState:!found ? 'no_window' : events.length > limit ? 'limited' : 'ok', events:events.slice(-limit) }
}

function graphics(text) {
    const value = key => text.match(new RegExp('^\\s*'+key+': ([^\\r\\n]{1,250})','m'))?.[1]?.trim() || ''
    const model = value('Graphics Device')
    const gpu = model.match(/^(?:AMD Radeon (?:RX )?\d{3,4}(?:M|S|G| XT| XTX| GRE)?|NVIDIA (?:GeForce )?(?:GTX|RTX|GT) \d{3,4}(?: Ti)?(?: SUPER)?(?: Laptop GPU)?|Intel(?:\(R\))? Arc(?:\(TM\))? [AB]\d{3,4}M?)\b/i)?.[0] || null
    const vendor = value('Graphics Drivers')
    const driver = vendor.match(/(?:AMD proprietary driver|NVIDIA|Intel(?: Corporation)?|Mesa)\s+(\d{1,5}(?:\.\d{1,5}){1,4})\b/i)?.[1] ||
        value('Graphics card #0 versionInfo').match(/^\d{1,5}(?:\.\d{1,5}){1,4}$/)?.[0] || null
    const api = value('Graphics Backend').toLowerCase()
    return {gpu,driver,backend:['vulkan','opengl'].includes(api) ? api : null}
}

function details(text, raw, at, start) {
    const marker = text.trimEnd().match(/(?:^|\n)CreateDiagnostics2 (\d{13}) ([a-z_]{1,20}) (-|[a-z_]+,-?\d{1,8},-?\d{1,5},-?\d{1,8}) (\d{1,5}) (\d{1,4}) (\d{1,5})$/)
    const valid = marker && +marker[1] >= start && Math.abs(+marker[1]-at) < 60000
    const stamp = valid ? +marker[1] : at
    let position = null, frames = null, screen = 'unknown'
    if (valid) {
        if (screens.has(marker[2])) screen = marker[2]
        const [dim, ...xyz] = marker[3].split(',')
        if (dimensions.has(dim) && Math.abs(+xyz[0]) <= 30000000 && Math.abs(+xyz[2]) <= 30000000 && Math.abs(+xyz[1])<=4096) {
            position = [dim,...xyz.map(Number)]
        }
        frames = [+marker[4],+marker[5],+marker[6]]
    }
    return {screen, position, frames, ...graphics(text), ...eventsFromLog(raw, stamp, start)}
}
module.exports = {details, eventsFromLog, graphics}


