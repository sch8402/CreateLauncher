'use strict'
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const semver = require('semver')
const {randomUUID} = require('node:crypto')
const {installerPayload, loadContext, sha} = require('./inline-source')
const {prepareManagedFabricPack} = require('./managed-fabric-pack')
const {checkGameStopped} = require('./bundled-fabric-pack')
const {required, localCopy} = require('./approved-downloads')
const pkg = require('../../../package.json')

function checkDirectory(dir) {
    if (!path.isAbsolute(dir) || path.resolve(dir)!==dir ||
        !dir.endsWith(path.sep + path.join('instances','create-26.4','fabric'))) throw Error('Invalid Fabric instance')
    for (const key of ['','mods','config','resourcepacks','.msr-bundled-pack','shaderpacks','fonts']) {
        const stat=fs.lstatSync(path.join(dir,key),{throwIfNoEntry:false})
        if (stat && !stat.isDirectory()) throw Error('Unsafe profile path')
    }
}
function inspect(gameDir, context) {
    const {manifest,stock,progress}=context
    let checked=0
    const total=manifest.length+stock.length
    progress('verify',0,total)
    for (const row of manifest) {
        const dest=path.join(gameDir,'mods',row.filename)
        const info=fs.lstatSync(dest,{throwIfNoEntry:false})
        if (!info?.isFile() || info.size!==row.bytes || sha(fs.readFileSync(dest))!==row.sha256)
            throw required([row.filename],'integrity')
        progress('verify',++checked,total)
    }
    for (const row of stock) {
        const packs=path.join(gameDir,'resourcepacks')
        if(!fs.existsSync(packs) || !localCopy(row,packs)) throw required([row.filename],'integrity')
        progress('verify',++checked,total)
    }
}
function failure(err) {
    return {ok:false,reason:/Close Minecraft/.test(err.message)?'running':err.reason ||
        (err.code==='ENOSPC'?'space':'files'),files:(err.files||[]).map(x=>path.basename(x))}
}

async function prepare({gameDir,source,verify},progress=()=>{}) {
    checkDirectory(gameDir)
    if (verify) {
        checkGameStopped()
        const state=path.join(gameDir,'.msr-bundled-pack')
        if (verify.gameDir!==gameDir || fs.existsSync(path.join(state,'pending.json')) ||
            JSON.parse(fs.readFileSync(path.join(state,'game-release-v1.json'),'utf8')).version!==verify.version)
            throw required(['Create Launcher'],'changed')
        inspect(gameDir,{...verify,progress})
        require('./splash-settings').ensureSplashSetting(gameDir)
        return {ok:true,version:verify.version}
    }
    const version=source?.version || pkg.version
    if (!semver.valid(version) || (source && !semver.gt(version,pkg.version))) throw required(['Create Launcher'],'format')
    const state=path.join(gameDir,'.msr-bundled-pack')
    const marker=path.join(state,'game-release-v1.json')
    const previous=fs.existsSync(marker) ? JSON.parse(fs.readFileSync(marker,'utf8')) : null
    // After a power loss / delayed installer never revert an already upgraded instance.
    if (previous && semver.gt(previous.version,version)) throw required(['Create Launcher'],'older')
    progress('prepare',0,0)
    checkGameStopped()
    const work=source ? fs.mkdtempSync(path.join(os.tmpdir(),'create-game-')) : null
    try {
        const assets=source ? installerPayload(source,work,progress) : path.join(__dirname,'..')
        const ctx=loadContext(assets,progress)
        await prepareManagedFabricPack(gameDir,{id:'create-26.4'},ctx)
        inspect(gameDir,ctx)
        const markerData=JSON.stringify({version,manifest:sha(fs.readFileSync(path.join(ctx.bundle,'manifest.json')))})
        if (!previous || fs.readFileSync(marker,'utf8')!==markerData) {
            const tmp=marker+'.'+randomUUID()+'.tmp'
            try {
                fs.writeFileSync(tmp,markerData,{flag:'wx'})
                fs.renameSync(tmp,marker)
            } finally { if (fs.existsSync(tmp)) fs.unlinkSync(tmp) }
        }
        return {ok:true,version,versions:ctx.versions,manifest:ctx.manifest,stock:ctx.stock}
    } finally {
        if (work) {
            try { fs.rmSync(work,{recursive:true,force:true,maxRetries:2}) }
            catch { console.warn('[Create] Could not remove temporary game data') }
        }
    }
}

// This utility process is isolated from the UI. Its only input is the main
// process, which supplies the verified updater path, never a renderer URL.
if (process.parentPort) {
    process.parentPort.once('message',async ({data})=>{
        let last=''
        const send=(stage,done,total)=>{
            const key=stage+'-'+(total ? Math.floor(done*100/total) : '-')
            if(last!==key)process.parentPort.postMessage({progress:{stage,done,total}})
            last=key
        }
        let result
        try { result=await prepare(data,send) }
        catch (err) {
            console.warn('[Create] Update did not complete:',err.code || err.reason || err.name)
            result=failure(err)
        }
        // Electron's utility port keeps the event loop alive. Finish only once
        // the parent has the result, including after an unsuccessful check.
        const timer=setTimeout(()=>process.exit(0),5000)
        process.parentPort.once('message',({data:ack})=>{
            if(ack==='received'){
                clearTimeout(timer)
                process.exit(0)
            }
        })
        process.parentPort.postMessage({result})
    })
}
module.exports={prepare,failure,inspect,checkDirectory}
