'use strict'
// This file is a local UI input only. Never merge its result into report info.
const fs = require('node:fs')
const path = require('node:path')
const MAX_BYTES = 64 * 1024
const MAX_AGE = 7 * 86400000

function classify(text, pid) {
    // Require matching HotSpot header, process, native fault module, active thread and stack.
    // Ignore arbitrary later text (environment, command line, heap, compiled methods, etc.).
    const lines = text.slice(0,MAX_BYTES).split(/\r?\n/, 200)
    const header = lines.slice(0,32)
    if (!header.includes('# A fatal error has been detected by the Java Runtime Environment:')) return
    const fault = header.find(line => /^#\s+EXCEPTION_ACCESS_VIOLATION \(0x[cC]0000005\) at pc=0x[\da-fA-F]+, pid=\d+, tid=\d+\s*$/.test(line))
    if (!fault || Number(fault.match(/pid=(\d+)/)[1]) !== pid) return
    const problem = header.indexOf('# Problematic frame:')
    if (problem < 0 || !/^#\s+C\s+\[nvoglv64\.dll\+0x[a-f0-9]+\]\s*$/i.test(header[problem+1])) return
    const thread = lines.findIndex(line => /^Current thread \(0x[\da-fA-F]+\):\s+JavaThread "Render thread"\s+\[_thread_in_native,/.test(line))
    const stack = lines.findIndex(line => /^Java frames: \(/.test(line))
    if (thread <= problem || stack <= thread) return
    const frames = []
    for (let i=stack+1; i<lines.length && frames.length<48; i++) {
        if (i === stack+1 && /^v\s+~RuntimeStub::nep_invoker_blob\b/.test(lines[i])) continue
        const frame = lines[i].match(/^(?:J\s+\d+\s+(?:c[12]\s+)?|j\s+)([a-zA-Z0-9_.$]+)\(/)
        if (!frame) break
        frames.push(frame[1])
    }
    const binding = frames.indexOf('com.mojang.renderpearl.backend.vulkan.VulkanRenderPass.pushDescriptors')
    if (binding < 0 || binding > 4) return
    // Only a fixed code escapes the parser. A frame indicates context, not fault ownership.
    for (const name of frames.slice(binding + 1)) {
        if (name === 'net.minecraft.client.gui.render.GuiRenderer.executeDraw') return 'nv_vk_ui'
        if (name.startsWith('xaero.hud.minimap.radar.icon.creator.')) return 'nv_vk_radar'
    }
    return 'nv_vk_draw'
}

function readLocalNative({dir,start,pid}, now = Date.now()) {
    if (typeof dir !== 'string' || !path.isAbsolute(dir) || !Number.isSafeInteger(pid) || pid < 1 ||
        !Number.isSafeInteger(start) || start > now || now-start > MAX_AGE) return
    try {
        const file = path.join(dir,'hs_err_pid' + pid + '.log')
        const stat = fs.lstatSync(file)
        if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1 || stat.size < 1 ||
            stat.mtimeMs < start || stat.mtimeMs > now+1000) return
        const fd = fs.openSync(file, 'r')
        try {
            const check = fs.fstatSync(fd)
            if (!check.isFile() || stat.dev !== check.dev || stat.ino !== check.ino ||
                stat.size !== check.size || stat.mtimeMs !== check.mtimeMs) return
            const buf = Buffer.alloc(Math.min(MAX_BYTES,stat.size))
            const n = fs.readSync(fd,buf,0,buf.length,0)
            return classify(buf.toString('utf8',0,n),pid)
        } finally { fs.closeSync(fd) }
    } catch { /* A missing or incomplete optional file must not interrupt the existing diagnosis. */ }
}

module.exports = { readLocalNative }
