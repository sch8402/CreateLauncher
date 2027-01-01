const fs = require('fs')
const path = require('path')
const { createHash } = require('crypto')
const AdmZip = require('adm-zip')
const { parseFabricMetadata } = require('./fabric-metadata')

const legacy = require('./retire-319')
const localBundle = path.join(__dirname, '..', 'managed-mods')

// Exact 3.1.15 builds and the local map preview. Back them up before replacement.
const previousPayloads = new Map([
    ['create_companion', '3803AB0695C13D52D8547D1536D6C8047A44A3C1CD6A6B5B3B28E17B0E5059F8'],
    ['create_server_guide', '8DC324AE73A144D95DAC96F788C2B79C5F412BB281CF090D9664D8B58FF74160'],
    ['create_trade', 'AF4CC1AD501C1C08B118C63B67FEE8DB061C9260376D11F5D9CB3AA7D78FDD44'],
    ['vanillaraid', '66753041CD3F00CC904F2876505743336E9CC783CAD84571A7407FFD9113C92B'],
])

const legacyHashes = new Set([
    // Exact managed 3.1.21 files. A lost receipt must not strand these versions.
    '633984295A46DA4335A6260459FDA8A82C799C0E4C4B542FCD2BD6A23CE26226',
    'C49257DF420417FC8A7E02D0A22B06D31C572495D33547277E558363C6674220',
    '87BE023EE95E71FFEFE48FB3B481BE2D6DA40DBDEDDFAE3D4429BA31AA3E783F',
    'CB7E71CE824CDDC9272212B358AA8E3B30FBC4CD2F2D882974B34C93B795FFEC',
    'F7898B689CDA14F1E0A05A9AE5934B0FCD9B97B785350C2DD4B3DC55F8FC7238',
    'E6D47F7875D1B40DFC89B3235E14CEBA014EE6561BF32FA014BFB85D06B60DEF', // 3.1.20 create_server_guide
    '8346845DB4D2FA580D7A26FD959C29C883BD765795A5B3303F81BCE745E6C1D4', // 3.1.19 create_server_guide
    'C0FA0E42EDE10E63AF37DD1E8EFF027306CF83E7F76206415F9F7D512E8FCB67', // 3.1.18 create_companion
    '2120A0F1C0080EA7F830D4DFE652F92DD813CFC6F53ABD3C51BA07BAFA1E5F6A', // 3.1.18 create_server_guide
    'D44A149731D25F718E504226C95A83986BD6C293110124EAF13C9DC1EC3C6C3D', // 3.1.18 vanillaraid
    '5FCB6E70C1BB4AD3FA12F8B38F77C1CC856DCB82418B7A7FB485285CA7E60969', // 3.1.18 vanillareforge
    'EEF0C4014C723F5F5F6564E4FA491AF5BC75171EF219E3E2DDF8DB4FD70D5BBB', // 3.1.18 wildevents
    '9A1CB6566A36E5DB03DC988413B7F5546986E9F320274EB7FEFCC80A4779D558', // 3.1.17 create_nickname
    'AED9E71A9E271FFC50EB5EA5DA680B756B015D4DE92B6CF012F76038DA1CEE72', // 3.1.17 create_server_guide
    '714E2C31A093D5B387495394C14915B15E4797AF9578E6F6D74362E54757ECE5', // 3.1.17 vanillareforge
    // Recognize verified 3.1.16 releases even when installed.json is missing.
    'F61E30DE32CFAD700B8552B9308B2F8391F3B577A963CFE20AA7B53152C5F086', // create_server_guide
    'F0D7A67C9A309940E0D1DA8C885BAB3666481A1D98701929D6F85141AC7A552E', // vanillareforge
    'E6A385760260C5E99E6F26BBD5A4D7AD9852E5877B370FB3B95762A589517693',
    '4BBCCF3D5E921BE899965D4B2D332216C8DD439A56DB2DA7A8A8A6955725BE12',
    '6D812FE54ECBBDB2540E14489AC9AB50AB975B462554A6233D674B54A879D8A3',
    'FC66BF24E6DBCB2A19099578EE54A0B0F236EB94BDEDCF9A8FBEDA63372954CB',
    'F712C1CFF93B5809F01F2DB90A0EAF8A431818376FFF1D8C1E60E8D442DA9765',
    '4D7965B2170FBD5A876A86CF33CD314AAA258DC08B724730D395310823C4F80C',
    '551DCD144E65B79CDE98A83FDB7D711C36AB71089996C1BFBA4D9631D3DD31AE',
    '50487AA143DD6C37E34251C7900DB0674356FB6472A0FEEACBD680DDDAB7B36D',
    'FD160F6C23CDAA05B13E5ABD64FDE378B8680E507EACEC77D077E599F12AAC36',
    '6DA96879FF9DC2E8A9E31B1D8A5D27A5947315E2C9972EA98845D7B3960648E3',
    'AC70426D906EDDF7D99744BEC33F01A35EBC1526A12B01E084500BD0941F273C',
    '9E07363CE3C4BDC72B02666178FEA6907D4B9A49D0F181A4A4116C97A4D0609E',
    '145A81F5D36D58FA14DB3C730A0A87814BDB4D9ED3D158E9972BB0D2E80AC9E8',
    'AF7CB91D3042A80F39F831D462236A8929E0694413C23D5F6D697D73D5DB96C1',
    'B4F331BEE9446C6BC37421A37D9109C205DC6CD0E13C0151E7125D2689446331',
    '44685FA2080B878E65DCECDDD687269075385B5DBB57BC79274E32EACE7DD701',
    'A6C41D413ABF85A63D73516EE65229E529B9DF3BBD05294B9BCE8122752A554B',
    'CA8C5EC59E3468F92B203188BFFF0194399A3A7E233000D9828530099D106F07',
    '7F4F070074A700607C6970CCE11C0A9E569ED9976287520446585AA20D5554EA',
    'BC6D7CDE0891D95E3CB8C44F74653FB95310D3C86B09EDE6D37AAFB4F8AD219C',
    '58B85A933FF76D4B22BD1DA45E9D2756E85C5B5C44F06EB756A54ABE4FBCAF97',
    'EFDD27D6A4939735B71BD8C44882C9EC83F9BBBA66A7883C18EEBB2589F117A3',
    'E258CE62847D9DD49EE78B757E79D896C99635D531728BF107C4F4A41B12ACDB',
    '50554ECA29258A0AFC0DF431FCC516B3373A78CFC24FEA95AA346A64E5722DFD',
    '7561F79EAA5CFC69FEE6237DB7E086C35B91A7396ABCF02DFFA68FBB5A21F157',
    '043E0B9742ED349750FDE9BB2FB7872B67EB5FE49583FD5207FA64318FEDF6C5',
    'A12FDFA9057B51AF1ED3A20E8EC14B761B36885D13E435E42A656E082317A912',
    'ED919EF0AEA4742DDC0B89DC13245AEC139B3FA6E014DEA0260D535C3AB38BFD',
    'E2E4A83F60D2267FDAAE444CCA2AFC5612EF2B77FBBE3FC669CED6A9B5AA0828'
])

function digest(file) {
    return createHash('sha256')
        .update(fs.readFileSync(file))
        .digest('hex').toUpperCase()
}

function modId(file) {
    const entry = new AdmZip(file).getEntry('fabric.mod.json')
    return entry
        ? parseFabricMetadata(entry.getData().toString('utf8')).id
        : null
}

function verify(file, item) {
    if (fs.statSync(file).size !== item.bytes ||
        digest(file) !== item.sha256 ||
        modId(file) !== item.modId) {
        throw new Error('Bundled MOD integrity failure: ' + item.filename)
    }
}

function recover(mods, backup, plan) {
    const installed = path.join(path.dirname(backup), 'installed.json')

    if (plan.previousManifest !== undefined &&
        plan.previousManifest !== null &&
        typeof plan.previousManifest !== 'string') {
        throw new Error('Invalid previous manifest.')
    }

    for (const item of plan.install) {
        const staged = path.join(backup, 'install-' + item.filename)
        if (fs.existsSync(staged)) fs.unlinkSync(staged)
    }
    for (const item of plan.install) {
        const destination = path.join(mods, item.filename)
        if (fs.existsSync(destination)) {
            const actual = digest(destination)

            if (actual === item.sha256) {
                fs.unlinkSync(destination)
                continue
            }

            const original = plan.remove.find(row =>
                row.filename === item.filename &&
                row.sha256 === actual
            )

            if (!original) {
                throw new Error('Modified MOD during recovery.')
            }
        }
    }

    for (const item of plan.remove) {
        const saved = path.join(backup, item.filename)
        const destination = path.join(mods, item.filename)

        if (digest(saved) !== item.sha256) {
            throw new Error('Invalid MOD backup.')
        }

        if (fs.existsSync(destination)) {
            if (digest(destination) !== item.sha256) {
                throw new Error('MOD recovery conflict.')
            }
        } else {
            fs.copyFileSync(saved, destination, fs.constants.COPYFILE_EXCL)
        }
    }
}

function restoreInstalledManifest(backup, plan) {
    if (plan.previousManifest === undefined) return

    const installed = path.join(path.dirname(backup), 'installed.json')

    if (plan.previousManifest === null) {
        if (fs.existsSync(installed)) fs.unlinkSync(installed)
    } else {
        JSON.parse(plan.previousManifest)
        const temporary = installed + '.restore.tmp'
        fs.writeFileSync(temporary, plan.previousManifest)
        fs.renameSync(temporary, installed)
    }
}

function checkGameStopped() {
    const { execFileSync } = require('child_process')
    const script = "$ErrorActionPreference='Stop'; Get-CimInstance Win32_Process -Filter \"Name='java.exe' OR Name='javaw.exe'\" | Where-Object { $_.CommandLine -match 'KnotClient|net\\.minecraft\\.client\\.main\\.Main' } | Select-Object -ExpandProperty ProcessId"
    const result = execFileSync('powershell.exe', [
        '-NoProfile', '-NonInteractive', '-Command', script
    ], { encoding: 'utf8', windowsHide: true, timeout: 15000 }).trim()

    if (result) {
        throw new Error('Close Minecraft before updating Create MODs.')
    }
}

function readInstalledManifest(file) {
    if (!fs.existsSync(file)) return []

    const rows = JSON.parse(fs.readFileSync(file, 'utf8'))

    if (!Array.isArray(rows)) {
        throw new Error('Invalid installed MOD manifest.')
    }

    for (const row of rows) {
        if (!row ||
            typeof row.filename !== 'string' ||
            path.basename(row.filename) !== row.filename ||
            !/^[a-zA-Z0-9_.+ -]+\.jar$/i.test(row.filename) ||
            typeof row.modId !== 'string' ||
            !/^[a-f0-9]{64}$/i.test(row.sha256)) {
            throw new Error('Invalid installed MOD record.')
        }
    }

    return rows
}

function saveInstalledManifest(file, pack) {
    const temporary = file + '.tmp'

    const rows = pack.map(item => ({
        filename: item.filename,
        modId: item.modId,
        sha256: item.sha256
    }))

    fs.writeFileSync(temporary, JSON.stringify(rows, null, 2))
    fs.renameSync(temporary, file)
}

function prepareBundledFabricPack(gameDir, preloaded, context = {}) {
    const bundle = context.bundle || localBundle
    const pack = JSON.parse(fs.readFileSync(
        path.join(bundle, 'manifest.json'), 'utf8'
    ))

    const mods = path.join(gameDir, 'mods')
    const state = path.join(gameDir, '.msr-bundled-pack')
    const pending = path.join(state, 'pending.json')

    fs.mkdirSync(mods, { recursive: true })
    fs.mkdirSync(state, { recursive: true })

    if (fs.existsSync(pending)) {
        checkGameStopped()
        const plan = JSON.parse(fs.readFileSync(pending, 'utf8'))

        if (!/^backup-[a-z0-9]+$/i.test(plan.directory)) {
            throw new Error('Invalid recovery directory.')
        }

        for (const row of [...plan.install, ...plan.remove]) {
            if (path.basename(row.filename) !== row.filename ||
                !/^[a-f0-9]{64}$/i.test(row.sha256)) {
                throw new Error('Invalid recovery record.')
            }
        }

        recover(mods, path.join(state, plan.directory), plan)
        restoreInstalledManifest(path.join(state, plan.directory), plan)
        fs.unlinkSync(pending)
    }

    const remote = pack.filter(item => item.source)
    let done = 0
    context.progress?.('install', 0, pack.length * 2 + 1)
    for (const item of pack) {
        if (!item.source) verify(path.join(bundle, item.filename), item)
        context.progress?.('install', ++done, pack.length * 2 + 1)
    }
    const { resolveMods } = require('./approved-downloads')
    return resolveMods(pack, mods, preloaded, context.pins).then(data => {
        installPack(mods, state, pack, data, bundle, context.progress)
        return new Set(pack.map(row => row.modId))
    })
}

function installPack(mods, state, requested, downloads, bundle, progress) {
    const pending = path.join(state, 'pending.json')
    const installedManifest = path.join(state, 'installed.json')
    const pack = requested
    const unavailable = pack.filter(row => row.source && !downloads?.has(row.modId))
    if (unavailable.length) throw require('./approved-downloads').required(unavailable.map(row => row.filename))
    const previous = readInstalledManifest(installedManifest)
    const proof = legacy.remember(state, previous)

    const previouslyManaged = (row, sha256) =>
        previous.some(item =>
            item.filename === row.filename &&
            item.modId === row.modId &&
            item.sha256.toUpperCase() === sha256
        )

    const existing = fs.readdirSync(mods)
        .filter(name => name.toLowerCase().endsWith('.jar'))
        .map(filename => {
            const file = path.join(mods, filename)
            const expected = pack.find(r => r.filename === filename)
            const tracked = expected && previous.some(r => r.filename === filename && r.modId === expected.modId)
            let id
            try { id = modId(file) } catch (err) {
                if (!tracked || !fs.lstatSync(file).isFile()) throw require('./approved-downloads').required([filename], 'conflict')
            }
            // A damaged known JAR is backed up in the same transaction as the replacement.
            if (tracked && !id) return { filename, modId: expected.modId, file, repair: true }
            if (id && tracked && id === expected.modId && !previouslyManaged({filename,modId:id},digest(file))) {
                const zip = new AdmZip(file)
                let broken = false
                try { broken = !zip.test() } catch { broken = true }
                if (broken) return { filename, modId: id, file, repair: true }
            }
            return { filename, modId: id, file }
        })

    const remove = []
    const install = []

    let processed = pack.length
    for (const item of pack) {
        const matching = existing.filter(row => row.modId === item.modId)

        let present = false

        for (const row of matching) {
            const sha256 = digest(row.file)

            if (row.filename === item.filename &&
                sha256 === item.sha256) {
                present = true
                continue
            }

            if (!row.repair && sha256 !== item.sha256 &&
                !legacyHashes.has(sha256) &&
                previousPayloads.get(row.modId) !== sha256 &&
                !previouslyManaged(row, sha256)) {
                throw require('./approved-downloads').required([row.filename], 'conflict')
            }

            remove.push({ filename: row.filename, sha256 })
        }

        if (!present) {
            const destination = path.join(mods, item.filename)

            if (fs.existsSync(destination) &&
                !remove.some(row => row.filename === item.filename)) {
                throw require('./approved-downloads').required([item.filename], 'conflict')
            }

            install.push(item)
        }
        progress?.('install', ++processed, pack.length * 2 + 1)
    }

    const currentIds = new Set(requested.map(item => item.modId))

    for (const row of existing) {
        if (currentIds.has(row.modId)) continue

        const sha256 = digest(row.file)

        // Retire the exact 3.1.11 bundle even if installed.json was lost.
        const retiredHeads = row.modId === 'chat_heads' &&
            sha256 === '04DF2075B67AE87EAC5D2068837B5CFB465004B0A904A2692A7D2DA19D702C48'
        const bundledFaces = row.modId === 'create_skin_faces' &&
            sha256 === '78E0AE83AC3D6E17451F6C1018ADC65266AC555CD523379494B4C46B42638E5F'
        const retired = row.modId === 'punchy' ? legacy.isRetiredMod(row, sha256, proof) : previouslyManaged(row, sha256)
        if (retiredHeads || bundledFaces || retired) {
            remove.push({
                filename: row.filename,
                sha256
            })
        }
    }

    if (!remove.length && !install.length) {
        saveInstalledManifest(installedManifest, pack)
        return
    }

    checkGameStopped()
    const backup = fs.mkdtempSync(path.join(state, 'backup-'))

    for (const item of remove) {
        const saved = path.join(backup, item.filename)

        fs.copyFileSync(path.join(mods, item.filename), saved)

        if (digest(saved) !== item.sha256) {
            throw new Error('MOD backup verification failed.')
        }
    }

    for (const item of install) {
        const staged = path.join(backup, 'new-' + item.filename)
        if (item.source) {
            fs.writeFileSync(staged, downloads.get(item.modId), { flag: 'wx' })
        } else {
            fs.copyFileSync(path.join(bundle, item.filename), staged)
        }
        verify(staged, item)
    }

    const plan = {
        directory: path.basename(backup),
        previousManifest: fs.existsSync(installedManifest)
            ? fs.readFileSync(installedManifest, 'utf8')
            : null,
        remove,
        install
    }

    checkGameStopped()
    fs.writeFileSync(pending, JSON.stringify(plan), { flag: 'wx' })

    try {
        for (const item of remove) {
            fs.unlinkSync(path.join(mods, item.filename))
        }

        for (const item of install) {
            const temporary = path.join(backup, 'install-' + item.filename)
            const destination = path.join(mods, item.filename)

            fs.copyFileSync(
                path.join(backup, 'new-' + item.filename),
                temporary,
                fs.constants.COPYFILE_EXCL
            )

            verify(temporary, item)

            fs.linkSync(temporary, destination)
            fs.unlinkSync(temporary)
        }

        for (const item of pack) {
            verify(path.join(mods, item.filename), item)
        }
        saveInstalledManifest(installedManifest, pack)
    } catch (error) {
        recover(mods, backup, plan)
        restoreInstalledManifest(backup, plan)
        fs.unlinkSync(pending)
        throw error
    }

    fs.unlinkSync(pending)
    console.log('Create bundled Fabric pack installed.')
}

module.exports = { prepareBundledFabricPack, checkGameStopped }
