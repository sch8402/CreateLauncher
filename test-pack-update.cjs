const fs = require('fs')
const path = require('path')
const os = require('os')
const assert = require('node:assert/strict')
const { createHash } = require('crypto')
const AdmZip = require('adm-zip')

const root = fs.mkdtempSync(
    path.join(os.tmpdir(), 'create-update-test-')
)

const js = path.join(root, 'js')
const bundle = path.join(root, 'managed-mods')
const game = path.join(root, 'instance')
const mods = path.join(game, 'mods')

fs.mkdirSync(js, { recursive: true })
fs.mkdirSync(bundle, { recursive: true })
fs.mkdirSync(mods, { recursive: true })

function hash(file) {
    return createHash('sha256')
        .update(fs.readFileSync(file))
        .digest('hex').toUpperCase()
}

function jar(dir, filename, id, version) {
    const file = path.join(dir, filename)
    const zip = new AdmZip()

    zip.addFile('fabric.mod.json', Buffer.from(JSON.stringify({
        schemaVersion: 1,
        id,
        version
    })))

    zip.writeZip(file)

    return {
        filename,
        modId: id,
        bytes: fs.statSync(file).size,
        sha256: hash(file)
    }
}

function manifest(items) {
    fs.writeFileSync(
        path.join(bundle, 'manifest.json'),
        JSON.stringify(items)
    )
}

function pass(name) {
    console.log('[PASS]', name)
}

try {
    // Copy the production installer into an isolated test directory.
    for (const name of [
        'bundled-fabric-pack.js',
        'fabric-metadata.js'
    ]) {
        fs.copyFileSync(
            path.resolve('app/assets/js', name),
            path.join(js, name)
        )
    }

    // Resolve dependencies from the launcher project.
    process.env.NODE_PATH = path.resolve('node_modules')
    require('module').Module._initPaths()

    const { prepareBundledFabricPack: install } =
        require(path.join(js, 'bundled-fabric-pack.js'))

    const v1 = jar(bundle, 'test-guide-1.jar', 'test_guide', '1.0.0')
    const extra = jar(bundle, 'test-extra.jar', 'test_extra', '1.0.0')

    manifest([v1, extra])
    install(game)

    assert.equal(hash(path.join(mods, v1.filename)), v1.sha256)
    pass('Fresh installation')

    const state = path.join(game, '.msr-bundled-pack', 'installed.json')

    assert.equal(JSON.parse(fs.readFileSync(state, 'utf8')).length, 2)
    pass('Installed manifest')

    install(game)
    pass('Reinstallation')

    const personal = jar(mods, 'personal.jar', 'personal_mod', '1.0.0')

    const v2 = jar(bundle, 'test-guide-1.jar', 'test_guide', '1.1.0')

    manifest([v2, extra])
    install(game)

    assert.equal(hash(path.join(mods, v2.filename)), v2.sha256)
    pass('Same filename update')

    const v3 = jar(bundle, 'test-guide-2.jar', 'test_guide', '2.0.0')

    manifest([v3, extra])
    install(game)

    assert.ok(!fs.existsSync(path.join(mods, v2.filename)))
    assert.equal(hash(path.join(mods, v3.filename)), v3.sha256)
    pass('New filename update')

    manifest([v3])
    install(game)

    assert.ok(!fs.existsSync(path.join(mods, extra.filename)))
    pass('Removed official mod cleanup')

    assert.equal(
        hash(path.join(mods, personal.filename)),
        personal.sha256
    )
    pass('Personal mod preserved')

    const modified = jar(mods, v3.filename, 'test_guide', '9.9.9')

    assert.throws(
        () => install(game),
        /Unrecognized existing MOD/
    )

    assert.equal(
        hash(path.join(mods, modified.filename)),
        modified.sha256
    )
    pass('Modified mod protected')

    // Restore the official version before fault injection.
    fs.copyFileSync(
        path.join(bundle, v3.filename),
        path.join(mods, v3.filename)
    )

    const v4 = jar(bundle, v3.filename, 'test_guide', '3.0.0')
    manifest([v4])

    const previousState = fs.readFileSync(state, 'utf8')
    const originalLink = fs.linkSync

    // Simulate a failure while installing the new JAR.
    try {
        fs.linkSync = () => {
            throw new Error('SIMULATED INSTALL FAILURE')
        }

        assert.throws(
            () => install(game),
            /SIMULATED INSTALL FAILURE/
        )
    } finally {
        fs.linkSync = originalLink
    }

    assert.equal(hash(path.join(mods, v3.filename)), v3.sha256)
    assert.equal(fs.readFileSync(state, 'utf8'), previousState)
    pass('Installation failure rollback')

    // Simulate a failure while committing the installed manifest.
    const originalRename = fs.renameSync

    try {
        fs.renameSync = function(src, dst) {
            if (src === state + '.tmp' && dst === state) {
                throw new Error('SIMULATED MANIFEST FAILURE')
            }
            return originalRename.apply(this, arguments)
        }

        assert.throws(
            () => install(game),
            /SIMULATED MANIFEST FAILURE/
        )
    } finally {
        fs.renameSync = originalRename
    }

    assert.equal(hash(path.join(mods, v3.filename)), v3.sha256)
    assert.equal(fs.readFileSync(state, 'utf8'), previousState)
    pass('Manifest failure rollback')

    install(game)

    assert.equal(hash(path.join(mods, v4.filename)), v4.sha256)
    assert.equal(hash(path.join(mods, personal.filename)), personal.sha256)
    pass('Successful retry after rollback')

    // Crash recovery tests
    const { spawnSync } = require('child_process')
    const childFile = path.join(root, 'crash-worker.cjs')

    fs.writeFileSync(childFile, `
        const fs = require('fs')
        const path = require('path')

        const installer = process.argv[2]
        const game = process.argv[3]
        const stage = process.argv[4]

        const unlink = fs.unlinkSync
        const link = fs.linkSync
        const rename = fs.renameSync

        fs.unlinkSync = function(file) {
            if (stage === 'before-remove' &&
                path.dirname(file) === path.join(game, 'mods')) {
                process.kill(process.pid, 'SIGKILL')
            }

            const result = unlink.apply(this, arguments)

            if (stage === 'after-remove' &&
                path.dirname(file) === path.join(game, 'mods')) {
                process.kill(process.pid, 'SIGKILL')
            }

            return result
        }

        fs.linkSync = function(src, dst) {
            const result = link.apply(this, arguments)

            if (stage === 'after-install' &&
                path.dirname(dst) === path.join(game, 'mods')) {
                process.kill(process.pid, 'SIGKILL')
            }

            return result
        }

        fs.renameSync = function(src, dst) {
            const result = rename.apply(this, arguments)

            if (stage === 'after-manifest' &&
                path.basename(dst) === 'installed.json') {
                process.kill(process.pid, 'SIGKILL')
            }

            return result
        }

        require(installer).prepareBundledFabricPack(game)
    `)

    let current = v4

    for (const stage of [
        'before-remove',
        'after-remove',
        'after-install',
        'after-manifest'
    ]) {
        const next = jar(
            bundle,
            current.filename,
            'test_guide',
            'crash-test-' + stage
        )

        manifest([next])

        const child = spawnSync(process.execPath, [
            childFile,
            path.join(js, 'bundled-fabric-pack.js'),
            game,
            stage
        ], {
            env: {
                ...process.env,
                NODE_PATH: path.resolve('node_modules')
            },
            encoding: 'utf8',
            timeout: 30000,
            windowsHide: true
        })

        if (child.error) throw child.error

        assert.notEqual(child.status, 0)

        const pending = path.join(
            game,
            '.msr-bundled-pack',
            'pending.json'
        )

        assert.ok(
            fs.existsSync(pending),
            'Missing recovery journal: ' + stage
        )

        install(game)

        assert.equal(
            hash(path.join(mods, next.filename)),
            next.sha256
        )

        assert.equal(
            hash(path.join(mods, personal.filename)),
            personal.sha256
        )

        assert.ok(!fs.existsSync(pending))

        const saved = JSON.parse(
            fs.readFileSync(state, 'utf8')
        )

        assert.equal(saved.length, 1)
        assert.equal(saved[0].sha256, next.sha256)

        pass('Crash recovery: ' + stage)

        current = next
    }

    console.log('ALL UPDATE TESTS PASSED')
} finally {
    fs.rmSync(root, { recursive: true, force: true })
}


