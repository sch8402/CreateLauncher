'use strict'
// Explicit offline batch replay for previously saved JVM files. No uploader or launcher imports.
const fs = require('node:fs')
const path = require('node:path')
const { readLocalNative } = require('../../app/assets/js/crash-native-local')
const dir = process.argv[2]
if (!dir || !path.isAbsolute(dir)) throw new Error('Pass the local test game directory')
const counts = {files:0,nv_vk_ui:0,nv_vk_radar:0,nv_vk_draw:0,unclassified:0}
for (const name of fs.readdirSync(dir)) {
    const match = name.match(/^hs_err_pid(\d+)\.log$/)
    if (!match) continue
    counts.files++
    try {
        // Reconstruct a bounded test window around each archived file, not the current launch.
        const ts = Math.trunc(fs.lstatSync(path.join(dir,name)).mtimeMs)
        const code = readLocalNative({dir,pid:Number(match[1]),start:ts-60000},ts+1000)
        counts[code || 'unclassified']++
    } catch { counts.unclassified++ }
}
console.log(JSON.stringify(counts))
