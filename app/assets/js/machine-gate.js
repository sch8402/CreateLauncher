'use strict'

// Only this pack uses the gate. The game's default is to check locally, never to
// bypass the check. "Off" must also win over stale user JVM arguments.
function machineArguments(args, profileId, fabric, enabled) {
    if (profileId !== 'create-26.4' || !fabric) return args
    const key = '-Dcreate.flywheel.vulkan.machines'
    const filtered = args.filter(a => typeof a !== 'string' || (a !== key && !a.startsWith(key + '=')))
    return [key + '=' + String(enabled === true), ...filtered]
}
module.exports = { machineArguments }
