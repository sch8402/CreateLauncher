'use strict'

// The uploader never gets the original message, paths or file. This parser only
// emits known failure codes, JVM symbols, line numbers and a few fixed states.
const prefixes = [
    'java.', 'javax.', 'jdk.', 'sun.', 'net.minecraft.', 'net.fabricmc.', 'net.caffeinemc.',
    'net.irisshaders.', 'net.neoforged.', 'net.p3pp3rf1y.', 'org.lwjgl.', 'org.spongepowered.',
    'org.joml.', 'com.mojang.', 'com.google.', 'com.simibubi.', 'com.llamalad7.',
    'com.vanillaraid.', 'einstein.subtle_effects.', 'it.unimi.', 'io.netty.', 'kr.createserver.',
    'mezz.jei.', 'snownee.jade.', 'de.maxhenkel.', 'xaero.', 'dev.engine_room.',
    'vanillaraid.', 'vanillareforge.', 'wildevents.', 'create.diagnostics.'
]
const rules = [
    ['entity_vertex', /Source format is missing element mc_Entity RG16_UINT offset:28 as required by destination format/],
    ['vertex_format', /Source format is missing element .* as required by destination format/],
    ['vk_wait', /6s timeout reached when waiting for VK semaphore/],
    ['gpu_lost', /VK_ERROR_DEVICE_LOST|GpuDeviceLossException/],
    ['video_memory', /VK_ERROR_OUT_OF_DEVICE_MEMORY/],
    ['heap', /Java heap space/],
    ['gc_limit', /GC overhead limit exceeded/],
    ['direct_memory', /Direct buffer memory|direct buffer memory/],
    ['mixin', /MixinApplyError|MixinTransformerError|InvalidInjectionException|Mixin transformation of /],
    ['null', /NullPointerException/], ['index', /IndexOutOfBoundsException/],
    ['missing_method', /NoSuchMethodError/], ['class_missing', /ClassNotFoundException|NoClassDefFoundError/],
    ['stack', /StackOverflowError/], ['linkage', /LinkageError/], ['compile', /shader compilation failed|failed to compile shader/i]
]
function safeSymbol(value) {
    return value.length <= 210 && prefixes.some(p=>value.startsWith(p)) &&
        !/password|bearer|access_token|client_secret|sessionid|apikey/i.test(value)
}
function activity(text, run, start, at) {
    // This suffix is appended by our probe, after the ordinary crash sections.
    const end = text.trimEnd().split(/\r?\n/).slice(-2)
    const m = /^CreateEntry1 ([0-9a-f]{32}) (create|startup|other) (-1|\d{1,4}) (-1|\d{1,4}) (-1|\d{1,4}) (-1|0|1) (-1|\d{1,4})$/.exec(end[0])
    if (!m) return { state:null }
    const stamp = Number(/^CreateDiagnostics2 (\d{13}) /.exec(end[1])?.[1])
    if (m[1] !== run || m[2] === 'other' || !Number.isSafeInteger(stamp) ||
        stamp < start || Math.abs(stamp-at) >= 60000) return { skip:true }
    const state = m.slice(3).map(v => v === '-1' || Number(v)>5000 ? null : Number(v))
    return { state:m[2]==='create' ? state : null }
}

function parseTrace(text, state) {
    const errors = []
    const header = text.split(/^A detailed walkthrough|^-- [^\r\n]{1,128} --/m,1)[0]
    let current, truncated = false, remaining = 52
    for (const line of header.split(/\r?\n/)) {
        if (line.length > 4096) { truncated = true; continue }
        const cause = /^(?:Caused by:\s+)?([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)+)(?::|$)/.exec(line)
        if (cause && /(?:Exception|Error|Throwable)$/.test(cause[1])) {
            if (errors.length===6) { truncated=true; break }
            const type = safeSymbol(cause[1]) ? cause[1] : 'unknown'
            const code = rules.find(([,pattern])=>pattern.test(line))?.[0] || 'unclassified'
            current = { type, code, frames:[] }
            errors.push(current)
            continue
        }
        if (!current || !/^\s+at /.test(line)) continue
        // A name is a code symbol only. No arguments, source filenames, module paths or free text.
        const match = /^\s+at (?:[A-Za-z0-9_.@+-]+\/{1,2})?([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)+\.(?:[\w$]+|<init>|<clinit>))\((?:[\w$-]+\.(?:java|kt|scala)(?::(\d{1,6}))?|Native Method|Unknown Source)\)$/.exec(line)
        if (!match || !safeSymbol(match[1]) || !remaining || current.frames.length >= 36) {
            truncated = true
            continue
        }
        const method = match[1].replace(/\$[a-z]{6}\$/g, '$$uid$$')
        current.frames.push([method, Number(match[2] || 0)])
        remaining--
    }
    return errors.length ? {errors, state, truncated} : null
}
module.exports = {parseTrace, activity}
