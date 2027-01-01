'use strict'

// Each Vulkan manifest declares its own per-process switch. Keep the regular
// Overwolf overlay, OBS Studio and the launcher's environment untouched.
function gameEnvironment(profileId, fabric, platform = process.platform, parent = process.env) {
    if (platform !== 'win32' || !fabric || profileId !== 'create-26.4') return parent
    const switches = ['DISABLE_VULKAN_OW_OBS_CAPTURE_V2']
    if (parent.CREATE_ALLOW_RESHADE !== '1') switches.push('DISABLE_VK_LAYER_reshade_1')
    const env = { ...parent }
    // Windows environment keys are case-insensitive, unlike normal JS objects.
    for (const key of switches) {
        for (const existing of Object.keys(env)) {
            if (existing.toLowerCase() === key.toLowerCase()) delete env[existing]
        }
        env[key] = '1'
    }
    return env
}

module.exports = { gameEnvironment }
