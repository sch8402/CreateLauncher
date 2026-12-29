const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { EventEmitter } = require('node:events')
const assert = require('node:assert/strict')
const {createReporter,diagnose}=require('../../app/assets/js/crash-report')
const {describe,preferGL}=require('../../app/assets/js/crash-help')
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'create-help-'))
const latest=path.join(dir,'logs','latest.log')
const user={gameDir:dir,authUser:{displayName:'Example'},launcherVersion:require('../../package.json').version,server:{rawServer:{id:'create-26.4'}},useFabricProfile:true}
const crash=path.join(dir,'crash-reports','crash-2026-12-21_21.03.41-client.txt')
const timeout='java.lang.IllegalStateException: 6s timeout reached when waiting for VK semaphore'
let sent=0
let delivery=true
const r=createReporter(dir,async()=>{sent++;return delivery})
function start(){
    const child=Object.assign(new EventEmitter(),{pid:process.pid})
    r.watch(child,user,'4G')
    return child
}
function fresh(file,content){
    fs.writeFileSync(file,content)
    fs.utimesSync(file,new Date(),new Date(Date.now()+10))
}
async function run(){
    fs.mkdirSync(path.dirname(latest))
    fs.mkdirSync(path.dirname(crash))
    user.useFabricProfile=false
    let child=start()
    fresh(latest,'[10:23:00] [main/ERROR]: microphone\njava.lang.NullPointerException: earlier\n[10:24:00] [Render thread/ERROR]: Reported exception thrown!\nCaused by: '+timeout)
    child.emit('close',1)
    assert.equal(child.crashOutcome.info.reason,'vk_timeout_6s')
    assert.equal(child.crashOutcome.source,'latest.log')
    assert.equal(child.crashOutcome.delivery,undefined)
    assert.equal(sent,0)
    child=start()
    fresh(latest,'[10:23:00] [main/ERROR]: microphone\njava.lang.NullPointerException: earlier\n[10:23:01] [main/INFO]: back to game')
    child.emit('close',1)
    assert.equal(child.crashOutcome.info.reason,'unknown')
    assert(!describe(child.crashOutcome.info).allowGL)
    child=start()
    child.emit('close',0)
    assert(!child.crashOutcome)
    user.useFabricProfile=true
    for(const ok of [true,false]){
        delivery=ok
        child=start()
        fresh(crash,'---- Minecraft Crash Report ----\n'+timeout+'\nGraphics Device: AMD Radeon RX 6800\nGraphics Backend: Vulkan')
        child.emit('close',1)
        assert.equal(await child.crashOutcome.delivery,ok)
        assert.equal(child.crashOutcome.info.details.gpu,'AMD Radeon RX 6800')
        assert(describe(child.crashOutcome.info).allowGL)
    }
    assert.equal(sent,2)
    for (const ex of ['OutOfMemoryError','MixinApplyError','NullPointerException','NoClassDefFoundError','StackOverflowError','IndexOutOfBoundsException']) {
        const result=describe(diagnose('java.lang.'+ex+': PRIVATE'))
        assert(!result.allowGL && !result.reason.includes('PRIVATE') && result.advice)
    }
    const options=path.join(dir,'options.txt')
    const before='lang:ko_kr\r\npreferredGraphicsBackend:"default"\r\nmaxFps:120\r\n'
    fs.writeFileSync(options,before)
    assert(preferGL(dir))
    assert.equal(fs.readFileSync(options,'utf8'),before.replace('default','opengl'))
    assert.equal(fs.readFileSync(path.join(dir,fs.readdirSync(dir).find(n=>n.startsWith('options.txt.before-opengl-'))),'utf8'),before)
    assert(!preferGL(dir))
    fs.writeFileSync(options,'invalid')
    assert.throws(()=>preferGL(dir))
    assert.equal(fs.readFileSync(options,'utf8'),'invalid')
    console.log('Crash source, local profile, reported status, fallback and graphics settings passed')
}
run().finally(()=>fs.rmSync(dir,{recursive:true,force:true}))

