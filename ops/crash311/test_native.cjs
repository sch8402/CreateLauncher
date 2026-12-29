'use strict'
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { EventEmitter } = require('node:events')
const { readLocalNative } = require('../../app/assets/js/crash-native-local')
const { createReporter } = require('../../app/assets/js/crash-report')
const { describe,show } = require('../../app/assets/js/crash-help')
const dir = fs.mkdtempSync(path.join(os.tmpdir(),'diag-native314-'))
const pid = 2147483646
const now = Date.now()
const session = {dir,pid,start:now-10000}
const file = path.join(dir,'hs_err_pid'+pid+'.log')
const marker = path.join(dir,'crash-session-v3.json')
const opts = path.join(dir,'options.txt')
const user = {gameDir:dir,authUser:{displayName:'TestOnly'},launcherVersion:require('../../package.json').version,server:{rawServer:{id:'create-26.4'}},useFabricProfile:true}
const log = path.join(dir,'logs','launcher-startup.log')
const receipt = []
const reporter = createReporter(dir,async data => {receipt.push(data);return true})
const header = [
    '#',
    '# A fatal error has been detected by the Java Runtime Environment:',
    '#',
    '#  EXCEPTION_ACCESS_VIOLATION (0xc0000005) at pc=0x12, pid='+pid+', tid=77',
    '#',
    '# Problematic frame:',
    '# C  [nvoglv64.dll+0xecef70]',
    'Command Line: PRIVATE Bearer PRIVATE C:\\Users\\PRIVATE 192.168.11.75',
    'Current thread (0xf):  JavaThread "Render thread"  [_thread_in_native, id=77]',
    'Native frames: (J=compiled Java code, j=interpreted)',
    'Java frames: (J=compiled Java code, j=interpreted)',
    'v  ~RuntimeStub::nep_invoker_blob 0x2',
    'J 133 c2 com.mojang.renderpearl.backend.vulkan.VulkanRenderPass.pushDescriptors()V (743 bytes)'
].join('\r\n')
const ui = 'J 228 c2 net.minecraft.client.gui.render.GuiRenderer.executeDraw(Lnet/minecraft/client/gui/render/GuiRenderer$Draw;)V'
const radar = 'j  xaero.hud.minimap.radar.icon.creator.render.form.model.RadarIconModelPrerenderer.render()V'
const good = header+'\r\n'+ui+'\r\n\r\n[CHAT] PRIVATE'
const fresh = (data,when = Date.now()+10) => {
    fs.writeFileSync(file,data)
    fs.utimesSync(file,new Date(),new Date(when))
}
const read = () => readLocalNative(session)
function launch() {
    const child = Object.assign(new EventEmitter(),{pid})
    reporter.watch(child,user,'4G')
    return child
}
function inspectModal(result) {
    const elements = {}
    let retries = 0
    const element = ()=>({children:[],replaceChildren(){this.children=[]},append(...x){this.children.push(...x)},
        close(){this.open=false},showModal(){this.open=true}})
    const doc = {getElementById(id){return elements[id]??=element()},createElement:element}
    // Exercise the release entry point as well as the dialog. Its record stays on the local PC.
    const landing = fs.readFileSync(path.join(__dirname,'../../app/assets/js/scripts/landing.js'),'utf8')
    const entry = landing.match(/^function showGameFailure\(outcome, code\)\{[\s\S]*?^\}/m)?.[0]
    assert(entry)
    const local = []
    const ctx = {
        toggleLaunchArea(){}, appendLaunchRecord(value){local.push(value)},
        document:doc, launchSelectedProfile:()=>retries++, settingsDistributionApply:{disabled:false},
        proc:null, gameFileWorkActive:false, launcherLaunchInProgress:false, isLauncherUpdateBlocking:()=>false,
        path, crashGameDir:()=>result.dir, showLaunchFailure(){throw Error('unexpected fallback')},
        require(id){assert.equal(id,'./assets/js/crash-help');return {describe,show}}
    }
    require('node:vm').runInNewContext(entry,ctx)
    ctx.showGameFailure(result,result.code)
    assert.deepEqual(local,['게임 종료 · '+elements.gameFailureTitle.textContent])
    assert(!local[0].includes('PRIVATE'))
    assert.equal(elements.gameFailure.open,true)
    assert.equal(elements.gameFailureGL.hidden,true)
    assert.match(elements.gameFailureTitle.textContent,/Vulkan/)
    assert.match(elements.gameFailureReason.textContent,/미니맵 아이콘/)
    assert.match(elements.gameFailureReason.textContent,/아직 확인되지/)
    assert(!JSON.stringify(elements).includes('PRIVATE'))
    elements.gameFailureGL.onclick()
    assert.equal(retries,0)
    elements.gameFailureRetry.onclick()
    assert.equal(retries,1)
    assert.equal(elements.gameFailure.open,false)
}
async function run(){
    assert.equal(read(),undefined)
    fs.writeFileSync(opts,'preferredGraphicsBackend:"vulkan"\r\nmaxFps:125\r\n')
    fresh(good)
    assert.equal(read(),'nv_vk_ui')
    assert.equal(readLocalNative({...session,pid:pid-1}),undefined)
    assert.equal(readLocalNative({...session,pid:'../../file'}),undefined)
    assert.equal(readLocalNative({...session,start:now-8*86400000}),undefined)
    fresh(good,session.start-1000)
    assert.equal(read(),undefined)
    fresh(good,Date.now()+60000)
    assert.equal(read(),undefined)
    for (const bad of [good.replace(String(pid),'788'),good.replace('Render thread','Server thread'),
        good.replace('nvoglv64.dll','other.dll'),good.replace('pushDescriptors','other'),
        good.replace('EXCEPTION_ACCESS_VIOLATION','OutOfMemoryError'),good.replace('Java frames:','Command Line:'),
        good.replace('Problematic frame:','Other:'),good.replace('v  ~RuntimeStub','[CHAT] ~RuntimeStub'),
        good.slice(0,119),'[CHAT] '+good.replace(/\r\n/g,' '),'x'.repeat(65536)+good,'']) {
        fresh(bad)
        assert.equal(read(),undefined)
    }
    fresh(header+'\n\n'+ui)
    assert.equal(read(),'nv_vk_draw')
    fresh(header+'\n'+radar)
    assert.equal(read(),'nv_vk_radar')
    fs.linkSync(file,path.join(dir,'alternate-file'))
    assert.equal(read(),undefined)
    fs.unlinkSync(path.join(dir,'alternate-file'))
    assert(!describe({reason:'native'},'other').allowGL)
    for (const choice of [false,true]) {
        user.useFabricProfile = choice === true
        const child=launch()
        fresh(header+'\n'+radar)
        child.emit('close',1)
        assert.equal(child.crashOutcome.localNative,'nv_vk_radar')
        assert.equal(child.crashOutcome.info.reason,'unknown')
        inspectModal(child.crashOutcome)
        assert.equal(await child.crashOutcome.delivery, choice ? true : undefined)
        assert.equal(receipt.length,choice ? 1 : 0)
        assert.equal(fs.existsSync(marker),false)
    }
    const normal=launch()
    fresh(good)
    normal.emit('close',0)
    assert(!normal.crashOutcome)
    assert.equal(receipt.length,1)
    launch()
    fresh(good)
    const resumed=reporter.resume(dir)
    assert.equal(resumed.localNative,'nv_vk_ui')
    assert(!resumed.delivery)
    assert.equal(receipt.length,1)
    assert(!reporter.resume(dir))
    fs.mkdirSync(path.dirname(log))
    const after = launch()
    fresh(good)
    fs.writeFileSync(log,'EXCEPTION_ACCESS_VIOLATION')
    fs.utimesSync(log,new Date(),new Date(Date.now()+5))
    after.emit('close',1)
    assert.equal(after.crashOutcome.localNative,'nv_vk_ui')
    assert.equal(after.crashOutcome.info.reason,'native')
    assert.equal(await after.crashOutcome.delivery,true)
    assert.equal(receipt.length,2)
    const baseline=launch()
    fs.utimesSync(file,1,1)
    fs.utimesSync(log,new Date(),new Date(Date.now()+10))
    baseline.emit('close',1)
    assert.equal(await baseline.crashOutcome.delivery,true)
    assert.deepEqual({...receipt[1],at:0},{...receipt[2],at:0})
    assert(!JSON.stringify(receipt).match(/PRIVATE|Bearer|192\.168\.|C:\\|nvoglv|ecef70|RadarIcon|VulkanRenderPass|localNative|nv_vk_|hs_err|2147483646|NVIDIA|이 PC/))
    assert.equal(fs.readFileSync(opts,'utf8'),'preferredGraphicsBackend:"vulkan"\r\nmaxFps:125\r\n')
    console.log('Local JVM checks passed: identity, frame boundaries, profile restriction, detached, UI, graphics unchanged and identical payload.')
}
run().finally(()=>fs.rmSync(dir,{recursive:true,force:true}))
