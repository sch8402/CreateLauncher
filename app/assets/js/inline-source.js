'use strict'

// A release is one authenticated electron-updater download. Only data is read
// from the archive. No entry point, preload or script in that download is run.
const fs = require('node:fs')
const path = require('node:path')
const {createHash} = require('node:crypto')
const {spawnSync} = require('node:child_process')
const {matches} = require('./approved-downloads')
const {required} = require('./approved-downloads')
const MiB = 1024 * 1024
const prefix = 'app/assets/'
const json = data => JSON.parse(data.toString('utf8'))
const failure = (reason = 'bundle') => { throw required(['Create Launcher'], reason) }
const safeLeaf = name => typeof name === 'string' && name.length > 0 && name.length <= 200 &&
    !/[\\/:*?"<>|\0-\x1f]|[. ]$/.test(name) && !/^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(name)
const sha = data => createHash('sha256').update(data).digest('hex').toUpperCase()
const read = (fd, pos, n) => {
    if (!Number.isSafeInteger(pos) || !Number.isSafeInteger(n) || n < 0 || n > 256 * MiB) failure()
    const buf = Buffer.allocUnsafe(n)
    if (fs.readSync(fd, buf, 0, n, pos) !== n) failure()
    return buf
}
function installerPayload(source, work, progress) {
    const {installer, sha512, version} = source
    if (process.platform !== 'win32' || !path.isAbsolute(installer) || !/\.exe$/i.test(installer) ||
        !fs.lstatSync(installer).isFile() || !/^[A-Za-z0-9+/]{86}==$/.test(sha512)) failure()
    const archive = path.join(work, 'payload.7z')
    const asar = path.join(work, 'resources.bin')
    const fd = fs.openSync(installer, 'r')
    try {
        const size = fs.fstatSync(fd).size
        const head = read(fd, 0, Math.min(4*MiB, size))
        const offset = head.indexOf(Buffer.from('377abcaf271c','hex'))
        if (head[0] !== 0x4d || head[1] !== 0x5a || offset < 32 || offset + 32 > head.length) failure('format')
        const length = Number(head.readBigUInt64LE(offset+12) + head.readBigUInt64LE(offset+20)) + 32
        if (!Number.isSafeInteger(length) || length < MiB || offset+length > size) failure('format')
        const digest = createHash('sha512')
        // Check the exact bytes copied, including the NSIS header and block map in the digest.
        const out = fs.openSync(archive, 'wx')
        try {
            for (let start = 0; start < size; start += 4*MiB) {
                const bytes = read(fd, start, Math.min(4*MiB, size-start))
                digest.update(bytes)
                const a = Math.max(0,offset-start)
                const b = Math.min(bytes.length,offset+length-start)
                if (b > a) fs.writeFileSync(out, bytes.subarray(a,b))
                progress('unpack',start+bytes.length,size)
            }
        } finally { fs.closeSync(out) }
        if (digest.digest('base64') !== sha512) failure('integrity')
    } finally { fs.closeSync(fd) }
    progress('extract',0,0)
    // Windows 10/11 ships bsdtar. Stream exactly one member into a new file.
    // No archive-controlled output filenames or shell interpolation.
    const tar = path.join(process.env.SystemRoot,'System32','tar.exe')
    const out = fs.openSync(asar,'wx')
    try {
        const res = spawnSync(tar,['-xOf',archive,'resources/app.asar'],{
            cwd:work, windowsHide:true, shell:false, timeout:120000, stdio:['ignore',out,'pipe']
        })
        if (res.error || res.status !== 0) failure('format')
    } finally { fs.closeSync(out) }
    fs.unlinkSync(archive)
    return materialize(asar, path.join(work,'assets'), version, progress)
}

function checkFiles(manifest, stock, pins) {
    if (!Array.isArray(manifest) || !manifest.length || manifest.length > 512 || !Array.isArray(stock) ||
        !stock.length || stock.length > 80 || !Array.isArray(pins)) failure()
    const ids = new Set(), names = new Set()
    for (const row of [...manifest, ...stock]) {
        if (!row || !safeLeaf(row.filename) || names.has(row.filename.toLowerCase()) ||
            !Number.isSafeInteger(row.bytes) || row.bytes < 1 || row.bytes > 256*MiB || !/^[0-9A-F]{64}$/.test(row.sha256)) failure()
        names.add(row.filename.toLowerCase())
    }
    for (const row of manifest) {
        if (!/^[a-z][a-z0-9_-]{1,63}$/.test(row.modId) || ids.has(row.modId) ||
            !row.filename.endsWith('.jar') || row.modId === 'craftguide_ko') failure()
        ids.add(row.modId)
    }
    if (!ids.has('create_companion') || !ids.has('create_server_guide') ||
        !stock.every(row => row.filename.endsWith('.zip')) ||
        !stock.some(row => row.filename === 'Create-Korean-26.4.zip')) failure()
    const remote = manifest.filter(m => m.source)
    if (remote.length !== pins.length || new Set(pins.map(r => r.modId)).size !== pins.length ||
        pins.some(p => !remote.some(r => ['modId','bytes','version','filename','sha256','sha512','source'].every(k => r[k] === p[k])))) failure()
}

// The input is already SHA-512 verified. Reject ASAR links, unpacked entries,
// paths with Windows aliases and data not part of the managed profile.
function materialize(file, dest, version, progress) {
    const fd = fs.openSync(file,'r')
    try {
        const size = fs.fstatSync(fd).size
        const info = read(fd,0,16)
        const base = 8+info.readUInt32LE(4), n = info.readUInt32LE(12)
        if (info.readUInt32LE(0)!==4 || n>16*MiB || base < n+16 || base>n+19 || base>size) failure()
        const header = json(read(fd,16,n))
        const find = key => key.split('/').reduce((p,k) => p?.files && Object.hasOwn(p.files,k) ? p.files[k] : undefined,header)
        const bytes = key => {
            const item = find(key)
            if (!item || item.link || item.files || item.unpacked || !/^\d+$/.test(item.offset) ||
                item.integrity?.algorithm !== 'SHA256' || base+Number(item.offset)+item.size>size) failure()
            const val=read(fd,base+Number(item.offset),item.size)
            if (sha(val) !== item.integrity.hash.toUpperCase()) failure('integrity')
            return val
        }
        const desc=json(bytes('package.json'))
        if (desc.name!=='createserverlauncher' || desc.version!==version || desc.createGameFormat!==1 ||
            !bytes('app/fabric-profile.json').equals(fs.readFileSync(path.join(__dirname,'..','..','fabric-profile.json')))) failure('format')
        const manifest=json(bytes(prefix+'managed-mods/manifest.json'))
        const stock=json(bytes(prefix+'js/stock-packs.json'))
        const visuals=json(bytes(prefix+'js/visuals.json'))
        checkFiles(manifest,stock,visuals.mods)
        const paths=['managed-mods/manifest.json','js/stock-packs.json','js/visuals.json','js/crash-mods.json']
        for(const mod of manifest) if(!mod.source) paths.push('managed-mods/'+mod.filename)
        const collect=(name,depth) => {
            const node=find(prefix+name)
            if (!node || !node.files || depth>12) failure()
            for(const [key,item] of Object.entries(node.files)){
                if(!safeLeaf(key) || item.link || paths.length>1500) failure()
                const child=name+'/'+key
                if(item.files) collect(child,depth+1)
                else {
                    if (!/\.(?:cfg|dat|ini|json5?|mcmeta|properties|toml|ttf|txt|zip)$/i.test(key)) failure('format')
                    paths.push(child)
                }
            }
        }
        collect('managed-config',0)
        let total=0
        const visited=new Set()
        for (const name of paths) {
            const val=bytes(prefix+name)
            total+=val.length
            if(total>768*MiB || visited.has(name.toLowerCase())) failure()
            visited.add(name.toLowerCase())
            const local=path.join(dest,name)
            if(!local.startsWith(dest+path.sep)) failure()
            fs.mkdirSync(path.dirname(local),{recursive:true})
            fs.writeFileSync(local,val,{flag:'wx'})
            progress('stage',visited.size,paths.length)
        }
        return dest
    } finally { fs.closeSync(fd) }
}

function loadContext(assets, progress) {
    const data = file => json(fs.readFileSync(path.join(assets,file)))
    const manifest=data('managed-mods/manifest.json')
    const stock=data('js/stock-packs.json')
    const pins=data('js/visuals.json').mods
    const versions=data('js/crash-mods.json')
    checkFiles(manifest,stock,pins)
    if(!versions || !Object.hasOwn(versions,'create_server_guide') ||
        !Object.values(versions).every(v=>typeof v==='string')) failure('format')
    const bundle=path.join(assets,'managed-mods'), defaults=path.join(assets,'managed-config')
    for (const row of stock) {
        if (!matches(fs.readFileSync(path.join(defaults,'resourcepacks',row.filename)),row)) throw required([row.filename],'bundle')
    }
    return {manifest,stock,versions,pins:new Map(pins.map(r=>[r.modId,r])),bundle,defaults,progress}
}
module.exports={installerPayload,loadContext,materialize,sha}
