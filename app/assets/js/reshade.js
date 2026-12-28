'use strict'

// Vulkan implicit layer switch from the ReShade manifest. Only the Java child
// receives it. Preserve an explicit operator opt-in and the parent environment.
function gameEnvironment(profileId, fabric, platform = process.platform, parent = process.env) {
    if (platform !== 'win32' || !fabric || profileId !== 'create-26.4' ||
        parent.CREATE_ALLOW_RESHADE === '1') return parent
    const key = 'DISABLE_VK_LAYER_reshade_1'
    const env = { ...parent }
    // Windows environment keys are case-insensitive, unlike normal JS objects.
    for (const existing of Object.keys(env)) {
        if (existing.toLowerCase() === key.toLowerCase()) delete env[existing]
    }
    env[key] = '1'
    return env
}

module.exports = { gameEnvironment }
