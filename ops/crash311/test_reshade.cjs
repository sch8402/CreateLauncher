'use strict'
const assert = require('node:assert/strict')
const { spawnSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const { gameEnvironment } = require('../../app/assets/js/reshade')
const key = 'DISABLE_VK_LAYER_reshade_1'
const capture = 'DISABLE_VULKAN_OW_OBS_CAPTURE_V2'
const overlay = 'DISABLE_VULKAN_OW_OVERLAY_LAYER_V2'
const profile = 'create-26.4'
const before = Object.freeze({ HOME: 'kept', VK_LOADER_LAYERS_DISABLE: 'unrelated', DISABLE_VK_LAYER_RESHADE_1: '' })
const env = gameEnvironment(profile, true, 'win32', before)
assert.deepEqual(env, { HOME: 'kept', VK_LOADER_LAYERS_DISABLE: 'unrelated', [key]: '1', [capture]:'1' })
assert.equal(env[overlay], undefined)
assert.equal(before[capture], undefined)
assert.equal(before[key], undefined)
assert.equal(before.DISABLE_VK_LAYER_RESHADE_1, '')
for (const [id, fabric, platform] of [[profile,false,'win32'],['other',true,'win32'],[profile,true,'linux'],[profile,true,'darwin']]) {
    assert.equal(gameEnvironment(id, fabric, platform, before), before)
}
const keep = Object.freeze({ CREATE_ALLOW_RESHADE: '1', [overlay]:'0', [capture.toLowerCase()]:'0', [capture]:'0' })
assert.deepEqual(gameEnvironment(profile, true, 'win32', keep), { CREATE_ALLOW_RESHADE:'1', [overlay]:'0', [capture]:'1' })
assert.equal(keep[capture.toLowerCase()], '0')
assert.equal(keep[capture], '0')
assert.deepEqual(gameEnvironment(profile, true, 'win32', env),env)
const launch = fs.readFileSync(path.resolve(__dirname, '../../app/assets/js/processbuilder.js'),'utf8')
assert.equal((launch.match(/env: gameEnvironment\(this\.server\.rawServer\.id, this\.useFabricProfile\)/g)||[]).length, 1)
assert.match(launch,/if\(windows\)\s*\{[^{}]+?try\s*\{\s*child = child_process.spawn\([^{}]+\{\s*env: gameEnvironment\(/)
const original = process.env[key]
const originalCapture=process.env[capture]
const child = spawnSync(process.execPath, ['-e', 'process.stdout.write(JSON.stringify([process.env.'+key+', process.env.'+capture+', process.env.'+overlay+']))'],
    {env: gameEnvironment(profile, true, 'win32', {...process.env, CREATE_ALLOW_RESHADE:'0'}), encoding:'utf8', windowsHide:true})
assert.equal(child.status, 0, child.stderr)
assert.deepEqual(JSON.parse(child.stdout), ['1','1',process.env[overlay]??null])
assert.equal(process.env[key], original)
assert.equal(process.env[capture], originalCapture)
console.log('PASS Create-only Vulkan capture setting, unchanged overlay, ReShade opt-in and parent')
