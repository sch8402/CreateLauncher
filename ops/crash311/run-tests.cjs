'use strict'

const assert = require('node:assert/strict')
const { spawnSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '../..')
const major = fs.readFileSync(path.join(root, '.nvmrc'), 'utf8').trim()
assert.match(major, /^\d+$/, '.nvmrc must contain a Node.js major version')
assert.equal(process.versions.node.split('.')[0], major,
    `Use Node.js ${major}.x for this launcher (running ${process.version})`)
assert.equal(require('../../package.json').engines.node, major + '.x',
    'package.json must agree with .nvmrc')
assert.equal(require('../../package-lock.json').packages[''].engines.node, major + '.x',
    'package-lock.json must agree with .nvmrc')

// Run each suite in its own process. An absent suite must also stop packaging.
for (const suite of ['test_native.cjs', 'test_diagnostics.cjs', 'test_321.cjs', 'test_client.cjs', 'test_help.cjs', 'test_reshade.cjs', 'test_machines.cjs']) {
    console.log(`[Node ${process.version}] ${suite}`)
    const { error, status } = spawnSync(process.execPath, [path.join(__dirname, suite)], {
        cwd: root, stdio: 'inherit'
    })
    if (error) throw error
    if (status !== 0) process.exit(status ?? 1)
}
