'use strict'

const fs = require('node:fs')
const path = require('node:path')

const legacy = [
    '-XX:+UnlockExperimentalVMOptions',
    '-XX:+UseG1GC',
    '-XX:G1NewSizePercent=20',
    '-XX:G1ReservePercent=20',
    '-XX:MaxGCPauseMillis=50',
    '-XX:G1HeapRegionSize=32M'
]

// Apply at launch only. Leave saved profiles, user-selected flags, heap and alternate VMs intact.
// With no forced region or minimum nursery size G1 can resize the young generation to the goal.
function frameOptions(original, id, fabric, executable, env = process.env) {
    if (!fabric || id !== 'create-26.4' || !Array.isArray(original) ||
        original.length !== legacy.length || legacy.some((x,i) => original[i] !== x)) return original
    if (!executable || typeof executable !== 'string' || !path.isAbsolute(executable)) return original
    if (env._JAVA_OPTIONS || env.JAVA_TOOL_OPTIONS || env.JDK_JAVA_OPTIONS) return original
    try {
        const home = path.dirname(path.dirname(executable))
        const release = path.join(home, 'release')
        const stat = fs.statSync(release)
        if (!stat.isFile() || stat.size > 65536) return original
        const info = fs.readFileSync(release, 'utf8')
        if (!/^JAVA_VERSION="25(?:\.\d+)*"\r?$/m.test(info) ||
            !/^JVM_VARIANT="hotspot"\r?$/mi.test(info) ||
            !/^OS_ARCH="(?:x86_64|amd64)"\r?$/mi.test(info) ||
            !/^OS_NAME="Windows"\r?$/mi.test(info)) return original
        return ['-XX:+UseG1GC', '-XX:MaxGCPauseMillis=18']
    } catch {
        return original
    }
}

module.exports = { frameOptions }
