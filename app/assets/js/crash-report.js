'use strict'
const fs = require('node:fs')
const path = require('node:path')
const https = require('node:https')
const { details } = require('./crash-diagnostics')
const { readLocalNative } = require('./crash-native-local')
const { activity, parseTrace } = require('./crash-file')
let mods = require('./crash-mods.json')
let gameVersion = require('../../../package.json').version
function setInstalledGame(version, versions) {
    if (!/^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(version) ||
        !versions || !Object.hasOwn(versions,'create_server_guide') ||
        !Object.values(versions).every(v=>typeof v==='string')) throw Error('Invalid game release')
    gameVersion = version
    mods = Object.freeze({...versions})
}
const endpoint = 'https://sch8402.duckdns.org/create-api/v1/offline/reports/crash'
const week = 7 * 86400000
const knownFrames = [
    ['einstein.subtle_effects.', 'subtle_effects'],
    ['xaero.map.', 'xaeroworldmap'], ['xaero.common.', 'xaerominimap'],
    ['com.simibubi.create.', 'create'], ['com.vanillaraid.', 'vanillaraid'],
    ['net.p3pp3rf1y.sophisticatedbackpacks.', 'sophisticatedbackpacks'],
    ['net.p3pp3rf1y.sophisticatedcore.', 'sophisticatedcore'],
    ['net.caffeinemc.mods.sodium.', 'sodium'], ['net.irisshaders.iris.', 'iris'],
    ['mezz.jei.', 'jei'], ['snownee.jade.', 'jade'], ['de.maxhenkel.voicechat.', 'voicechat']
]

// Only constant codes and identifiers from the bundled catalog can leave this parser.
function diagnose(text) {
    const trace = text.split(/^A detailed walkthrough|^-- System Details --/m, 1)[0]
    const rules = [
        [/6s timeout reached when waiting for VK semaphore/i, 'vk_timeout_6s'],
        [/VK_ERROR_DEVICE_LOST|GpuDeviceLossException/, 'gpu_lost'],
        [/OutOfMemoryError|VK_ERROR_OUT_OF_DEVICE_MEMORY/, 'memory'],
        [/MixinApplyError|MixinTransformerError|InvalidInjectionException/, 'mixin'],
        [/NoClassDefFoundError|NoSuchMethodError|ClassNotFoundException/, 'linkage'],
        [/NullPointerException/, 'null_pointer'], [/IndexOutOfBoundsException/, 'index'],
        [/StackOverflowError/, 'stack'], [/IllegalStateException/, 'state'],
        [/EXCEPTION_ACCESS_VIOLATION|SIGSEGV/, 'native'],
        [/Description: Render Frame/, 'render'], [/Exception|Error:/, 'other']
    ]
    const reason = rules.find(([rx]) => rx.test(trace))?.[1] || 'unknown'
    const stage = /END_RENDER_PASS GUI before blur/.test(trace) ? 'gui_before_blur'
        : /Description: Render Frame/.test(trace) ? 'render'
            : /Description: (?:Initializing game|Loading)/.test(trace) ? 'startup' : 'unknown'
    const related = new Set()
    for (const line of trace.split('\n')) {
        if (!/^\s*at |^Caused by: |^Mixin apply .*failed/.test(line)) continue
        const frame = line.trim().replace(/^at (?:[^/ ]+\/\/)?/, '')
        const id = knownFrames.find(([prefix]) => frame.startsWith(prefix))?.[1]
            || line.match(/\$([a-z0-9_-]+)\$|from mod ([a-z0-9_-]+)/)?.slice(1).find(Boolean)
        if (id && Object.hasOwn(mods, id)) related.add(id)
        if (related.size === 3) break
    }
    return { reason, stage, related: [...related].map(id => ({ id, version: mods[id] })) }
}

function readPart(file, start, tail = false, size = 128 * 1024) {
    const stat = fs.lstatSync(file)
    if (!stat.isFile() || stat.mtimeMs < start) return ''
    const buf = Buffer.alloc(Math.min(stat.size, size))
    const fd = fs.openSync(file, 'r')
    try {
        const count = fs.readSync(fd, buf, 0, buf.length, tail ? stat.size - buf.length : 0)
        return buf.toString('utf8', 0, count)
    } finally { fs.closeSync(fd) }
}

function enrich(session, info, text = '') {
    let log = ''
    try {
        log = readPart(path.join(session.dir, 'logs', 'latest.log'), session.start, true, 1024 * 1024)
    } catch { /* a startup failure may not create latest.log */ }
    return { ...info, details: details(text, log, info.at, session.start) }
}

function findCrash(session, abnormal, evidence) {
    const { dir, start } = session
    const folder = path.join(dir, 'crash-reports')
    let file, at = 0
    try {
        if (!fs.lstatSync(folder).isDirectory()) throw new Error('Invalid report directory')
        for (const name of fs.readdirSync(folder)) {
            if (!/^crash-\d{4}-\d\d-\d\d_\d\d\.\d\d\.\d\d-client\.txt$/.test(name)) continue
            const candidate = path.join(folder, name)
            const stat = fs.lstatSync(candidate)
            if (stat.isFile() && stat.nlink === 1 && stat.mtimeMs >= start &&
                stat.mtimeMs <= Date.now()+5000 && stat.mtimeMs > at) {
                file = candidate
                at = Math.trunc(stat.mtimeMs)
            }
        }
    } catch { /* some profiles have no reports */ }
    if (file) {
        const text = readPart(file, start, false, 512 * 1024)
        if (text.startsWith('---- Minecraft Crash Report ----')) {
            evidence.source = 'Minecraft 크래시 보고서'
            const full = Buffer.byteLength(text) >= 512 * 1024
                ? text + '\n' + readPart(file, start, true) : text
            const context = activity(full,session.run,start,at)
            const info = enrich(session, { ...diagnose(text), at }, full)
            if (context.skip) evidence.skip = true
            else if (session.managed) {
                const trace = parseTrace(text,context.state)
                if (trace) info.diagnostic = trace
            }
            return info
        }
    }
    if (!abnormal) return null
    // Ignore ordinary disconnects and normal client shutdown. No chat or log text is serialized.
    for (const name of ['latest.log', 'launcher-startup.log']) {
        try {
            const text = readPart(path.join(dir, 'logs', name), start, true)
            const lines = text.split(/\r?\n/).filter(line => !/\[CHAT\]|\[Not Secure\]|System chat:/i.test(line))
            const fatal = lines.findLastIndex(line => /\/FATAL\]|Reported exception thrown!|Encountered an unexpected exception|Exception in thread "|Minecraft has crashed|A fatal error has been detected|---- Minecraft Crash Report ----/.test(line))
            const end = fatal >= 0 ? lines.slice(fatal) : lines.slice(-80)
            const trace = end.filter(line => /^\s*(?:at |Caused by:|[\w.$]+(?:Error|Exception):|TOP_OF_PIPE|BOTTOM_OF_PIPE)|\/FATAL\]|EXCEPTION_ACCESS_VIOLATION|VK_ERROR_DEVICE_LOST|6s timeout reached when waiting for VK semaphore|Exception in thread "/.test(line))
            // Do not blame a recovered exception (e.g. a microphone failure) from a prior log block.
            if (fatal < 0 && end.some(line => /^\[\d\d:\d\d:\d\d\]/.test(line)) &&
                !trace.some(line => /6s timeout reached when waiting for VK semaphore|EXCEPTION_ACCESS_VIOLATION/.test(line))) continue
            const info = diagnose(trace.join('\n'))
            if (info.reason !== 'unknown') {
                evidence.source = name
                return enrich(session, { ...info, at: Date.now() })
            }
        } catch { /* optional logs */ }
    }
    return enrich(session, { ...diagnose(''), at: Date.now() })
}

function upload(payload, signal) {
    const body = JSON.stringify(payload)
    return new Promise(resolve => {
        const request = https.request(endpoint, { method: 'PUT', signal, headers: {
            'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body)
        } }, res => {
            let content = ''
            res.setEncoding('utf8')
            res.on('error', () => resolve(false))
            res.on('aborted', () => resolve(false))
            res.on('data', chunk => {
                content += chunk
                if (content.length > 2048) { resolve(false); res.destroy() }
            })
            res.on('end', () => {
                if (payload.diagnostic && [400,413].includes(res.statusCode) && !signal.aborted) {
                    const {diagnostic, ...summary} = payload
                    return resolve(upload(summary,signal).then(ok => ok ? 'summary' : false))
                }
                try {
                    const receipt = JSON.parse(content)
                    if (![200,201].includes(res.statusCode) || receipt.ok !== true) return resolve(false)
                    resolve(payload.diagnostic && receipt.diagnostic !== true ? 'summary' : true)
                } catch { resolve(false) }
            })
        })
        request.on('error', () => resolve(false))
        request.setTimeout(6000, () => request.destroy())
        request.end(body)
    })
}

function createReporter(home, send = upload) {
    // Ignore consent and pending-session files from earlier editions. Never upload past runs.
    const marker = path.join(home, 'crash-session-v3.json')
    const read = file => { try { return JSON.parse(fs.readFileSync(file, 'utf8')) } catch { return null } }
    const clear = () => fs.rmSync(marker, { force: true })
    function finish(session, abnormal, code) {
        if (!session || !Number.isSafeInteger(session.start) || Date.now()-session.start > week) return null
        const latest = read(marker)
        const marked = latest?.start === session.start && latest?.pid === session.pid && latest?.run === session.run
        const permitted = marked && session.managed === true && session.start <= Date.now() &&
            session.version === gameVersion && session.name &&
            /^[a-zA-Z0-9_]{1,16}$/.test(session.name) && /^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(session.version)
        if (marked) clear()
        const evidence = {}
        let info
        try { info = findCrash(session, abnormal, evidence) } catch { /* unreadable or incomplete */ }
        // Keep the local JVM finding entirely outside the automatic summary.
        // The detached resume path has no exit code. A fresh PID-matched fatal file is required.
        const localNative = (abnormal || code === undefined) &&
            (!info || info.reason === 'native' || info.reason === 'unknown') ? readLocalNative(session) : undefined
        if (!info && !abnormal && !localNative) return null
        const result = {info:info || {reason:'unknown'}, dir:session.dir, source:evidence.source, code}
        if (localNative) {
            result.localNative = localNative
            result.source = 'Java 오류 기록 · 이 PC에서만 분석'
        }
        if (!info || !permitted || evidence.skip) return result
        const memory = Number.isInteger(session.memory) && session.memory > 0 && session.memory <= 262144
            ? session.memory : null
        const payload = { name: session.name, version: session.version, memory, ...info }
        const signal = AbortSignal.timeout(9000)
        try {
            result.delivery = Promise.resolve(send(payload, signal)).then(ok => {
                result.fileSent = ok === true && !!payload.diagnostic && !signal.aborted
                return (ok === true || ok === 'summary') && !signal.aborted
            }, () => false)
        } catch { result.delivery = Promise.resolve(false) }
        return result
    }
    function resume(currentDir) {
        try {
            const session = read(marker)
            if (!session || !Number.isInteger(session.pid) || session.pid < 1) return
            if (currentDir && session.dir && path.resolve(session.dir) !== path.resolve(currentDir)) return
            if (!session.dir) session.dir = currentDir
            if (!session.dir) return
            try { process.kill(session.pid, 0); return } catch (error) {
                if (error.code !== 'ESRCH') return
            }
            // Detached launch: a new crash report is required; stale logs alone are insufficient.
            return finish(session, false)
        } catch { /* startup must keep working */ }
    }

    function prepare(args, directory) {
        if (args.some(arg => String(arg).startsWith('-Dfabric.addMods='))) return
        const jar = path.join(directory, 'create-diagnostics.jar')
        fs.mkdirSync(directory, {recursive:true})
        fs.writeFileSync(jar, fs.readFileSync(path.join(__dirname, 'create-diagnostics.jar')), {flag:'wx'})
        const run = require('node:crypto').randomBytes(16).toString('hex')
        args.unshift('-Dfabric.addMods=' + jar, '-Dcreate.diagnostics.run=' + run)
        return run
    }
    function watch(child, builder, ram, run) {
        if (!child.pid) return
        const session = {start:Date.now(), pid:child.pid, dir:builder.gameDir}
        const enabled = builder.useFabricProfile === true && builder.server?.rawServer?.id === 'create-26.4'
        if (enabled) {
            session.managed = true
            session.run = run
            const units = /^(\d+)([MG])$/i.exec(ram)
            session.name = builder.authUser.displayName.trim()
            session.version = builder.launcherVersion
            session.memory = units ? Number(units[1]) * (units[2].toUpperCase() === 'G' ? 1024 : 1) : null
        }
        try {
            const local = {start:session.start, pid:session.pid}
            fs.writeFileSync(marker, JSON.stringify(enabled ? session : local), { mode:0o600 })
        } catch { /* local feedback still works if the session can't be persisted */ }
        child.once('close', (code, signal) => {
            try { child.crashOutcome = finish(session, code !== 0 || Boolean(signal), code) }
            catch { /* let the launcher fall back to an unknown-cause message */ }
        })
    }

    return { prepare, watch, resume }
}
let singleton
function reporter() {
    if (!singleton) singleton = createReporter(require('./configmanager').getLauncherDirectory())
    return singleton
}
module.exports = { reporter, createReporter, diagnose, setInstalledGame }

