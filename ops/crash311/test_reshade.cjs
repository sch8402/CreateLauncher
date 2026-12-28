'use strict'
const assert = require('node:assert/strict')
const { spawnSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const { gameEnvironment } = require('../../app/assets/js/reshade')
const key = 'DISABLE_VK_LAYER_reshade_1'
const profile = 'create-26.4'
const before = Object.freeze({ HOME: 'kept', VK_LOADER_LAYERS_DISABLE: 'unrelated', DISABLE_VK_LAYER_RESHADE_1: '' })
const env = gameEnvironment(profile, true, 'win32', before)
assert.deepEqual(env, { HOME: 'kept', VK_LOADER_LAYERS_DISABLE: 'unrelated', [key]: '1' })
assert.equal(before[key], undefined)
assert.equal(before.DISABLE_VK_LAYER_RESHADE_1, '')
for (const [id, fabric, platform] of [[profile,false,'win32'],['other',true,'win32'],[profile,true,'linux'],[profile,true,'darwin']]) {
    assert.equal(gameEnvironment(id, fabric, platform, before), before)
}
const keep = Object.freeze({ CREATE_ALLOW_RESHADE: '1' })
assert.equal(gameEnvironment(profile, true, 'win32', keep), keep)
const launch = fs.readFileSync(path.resolve(__dirname, '../../app/assets/js/processbuilder.js'),'utf8')
assert.equal((launch.match(/env: gameEnvironment\(this\.server\.rawServer\.id, this\.useFabricProfile\)/g)||[]).length, 1)
assert.match(launch,/if\(windows\)\s*\{[^{}]+?try\s*\{\s*child = child_process.spawn\([^{}]+\{\s*env: gameEnvironment\(/)
const original = process.env[key]
const child = spawnSync(process.execPath, ['-e', 'process.stdout.write(process.env.' + key + ' || "")'],
    {env: gameEnvironment(profile, true, 'win32', {...process.env, CREATE_ALLOW_RESHADE:'0'}), encoding:'utf8', windowsHide:true})
assert.equal(child.status, 0, child.stderr)
assert.equal(child.stdout, '1')
assert.equal(process.env[key], original)
console.log('PASS ReShade scope, opt-in, inherited environment and child launch')
