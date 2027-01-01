'use strict'
const fs = require('node:fs')
const path = require('node:path')
const semver = require('semver')

// The renderer never supplies an update URL, executable path or a target directory.
function gameDirectory(home) {
    const config=JSON.parse(fs.readFileSync(path.join(home,'config.json'),'utf8'))
    const root=config.settings.launcher.dataDirectory
    if(typeof root!=='string' || !path.isAbsolute(root)) throw Error('Missing data directory')
    return path.resolve(root,'instances','create-26.4','fabric')
}
function sourceFor(info, updater, version) {
    const installer = updater.installerPath
    const files = info.files?.filter(f=>/\.exe$/i.test(f.url)) || []
    if (!semver.valid(info.version) || !semver.gt(info.version,version) ||
        files.length!==1 || typeof installer!=='string' || !path.isAbsolute(installer) ||
        !/^[a-zA-Z0-9+/]{86}==$/.test(files[0].sha512)) throw Error('Invalid NSIS release metadata')
    return {installer,sha512:files[0].sha512,version:info.version}
}
function runWorker(fork, input, send) {
    return new Promise((resolve,reject)=>{
        const child=fork(path.join(__dirname,'inline-worker.js'),[],{serviceName:'Create game update'})
        let finished=false
        child.on('message',message=>{
            if(message.progress) send(message.progress)
            if(message.result && !finished){
                finished=true
                child.postMessage('received')
                resolve(message.result)
            }
        })
        child.once('exit',code=>{
            if(!finished)reject(new Error('Game update worker exited '+code))
        })
        child.once('error',reject)
        child.postMessage(input)
    })
}
function controller({app,updater,utilityProcess,window}) {
    let pending=null, busy=null, ready=null
    let normalClose=false, requestedClose=false, automatic=false, crashed=false
    function download(info) {
        pending=sourceFor(info,updater,app.getVersion())
        ready=null
    }
    function installable() {
        return !!pending && !busy && pending.version===ready?.version &&
            normalClose && !automatic && !crashed && pending.installer===updater.installerPath
    }
    function onClose(event){
        if (busy && !automatic && !crashed) {
            // Let the worker finish the current transaction before closing normally.
            event.preventDefault()
            requestedClose=true
            return
        }
        normalClose=!automatic && !crashed
    }
    function onQuit(){ updater.autoInstallOnAppQuit=installable() }
    function forGame(){automatic=true;updater.autoInstallOnAppQuit=false}
    function onCrash(){crashed=true;updater.autoInstallOnAppQuit=false}
    async function prepare(sender,kind='update') {
        if(sender!==window()?.webContents || sender.isDestroyed() || busy) return {ok:false,reason:'busy'}
        const source=pending
        let target
        try { target=gameDirectory(app.getPath('userData')) }
        catch { return {ok:false,reason:'settings'} }
        const notify=progress=>{
            if(!sender.isDestroyed() && kind!=='play') sender.send('inlineProgress',progress)
        }
        if(kind==='play' && (!ready || ready.gameDir!==target || ready.version!==(source?.version || app.getVersion())))
            return {ok:false,reason:'changed'}
        try {
            // The pre-launch check uses the version actually installed in this open window.
            // Never reapply the running shell's bundled manifest after a successful live update.
            busy=runWorker(utilityProcess.fork.bind(utilityProcess),
                kind==='play' ? {gameDir:target,verify:ready} : {gameDir:target,source},notify)
            const result=await busy
            if(pending!==source || gameDirectory(app.getPath('userData'))!==target) {
                ready=null
                return {ok:false,reason:'changed'}
            }
            if(result.ok && kind!=='play') ready={...result,gameDir:target}
            if(!result.ok){
                ready=null
                if(result.reason==='integrity' && source && result.files?.includes('Create Launcher')) pending=null
                return result
            }
            return {ok:true,gameDir:target,version:ready.version,versions:ready.versions}
        } catch(error) {
            ready=null
            console.warn('[Create] Game update failed:', error.code || error.name)
            return {ok:false,reason:'files'}
        } finally {
            busy=null
            if(requestedClose) {
                requestedClose=false
                setImmediate(()=>window()?.close())
            }
        }
    }
    return {download,prepare,onClose,onQuit,onCrash,forGame,hasUpdate:()=>!!pending,working:()=>!!busy}
}
module.exports={controller,sourceFor,gameDirectory,runWorker}
