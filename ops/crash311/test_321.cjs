'use strict'
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const { EventEmitter } = require('node:events')
const { createReporter } = require('../../app/assets/js/crash-report')
const { patched } = require('../../app/assets/js/splash-settings')
const temp = fs.mkdtempSync(path.join(require('node:os').tmpdir(),'client-321-'))
const fixture = '[other]\r\nsplashEffects = true\r\n[splashes]\r\n  splashEffects  = true # note\r\nwaterSplashBubbles = true\r\n'
assert.equal(patched(fixture),fixture.replace('true # note','false # note'))
for (const s of ['', fixture, '[splashes]\nsecondarySplash = true\n']) {
    const result=patched(s)
    assert.equal(require('toml').parse(result).splashes.splashEffects,false)
    assert.equal(patched(result),result)
}
const folder=path.join(temp,'crash-reports')
fs.mkdirSync(folder)
const file=path.join(folder,'crash-2026-12-29_22.51.48-client.txt')
const client={gameDir:temp,authUser:{displayName:'Example'},server:{rawServer:{id:'create-26.4'}},
    launcherVersion:require('../../package.json').version,useFabricProfile:true}
const run='9'.repeat(32)
const report='---- Minecraft Crash Report ----\nDescription: Render Frame\n'+
    'java.lang.RuntimeException: Source format is missing element mc_Entity RG16_UINT offset:28 as required by destination format\n'+
    '\tat knot//net.caffeinemc.mods.sodium.client.render.vertex.serializers.generated.VertexSerializerFactory.createMemoryTransferList(VertexSerializerFactory.java:177)\n'+
    'Caused by: java.lang.IllegalStateException: C:\\Users\\PRIVATE token=SECRET\n'+
    '\tat java.base/java.lang.Thread.run(Thread.java:71)\n[CHAT] PRIVATE\n-- System Details --\nGraphics Backend: Vulkan\n'+
    'Graphics Device: NVIDIA GeForce GTX 1660\nCommand Line: bearer SECRET 192.168.0.123\n'
async function trial(scope,stamp,signalRun,reply){
    const sent=[]
    const reporter=createReporter(temp,async data=>{sent.push(data);return reply})
    const c=Object.assign(new EventEmitter(),{pid:process.pid})
    reporter.watch(c,client,'4G',run)
    const at=stamp||Date.now()+5
    fs.writeFileSync(file,report+'CreateEntry1 '+signalRun+' '+scope+' 0 -1 85 1 -1\nCreateDiagnostics2 '+at+' world overworld,10,68,-22 42 0 17\n')
    fs.utimesSync(file,new Date(at),new Date(at))
    c.emit('close',1)
    await c.crashOutcome.delivery
    return {sent,outcome:c.crashOutcome}
}
async function main(){
    const {sent,outcome}=await trial('create',0,run,true)
    assert.equal(sent.length,1)
    assert.equal(outcome.fileSent,true)
    const d=sent[0].diagnostic
    assert.deepEqual(sent[0].details.position,['overworld',10,68,-22])
    assert.deepEqual(d.state,[0,null,85,1,null])
    assert.equal(d.errors[0].code,'entity_vertex')
    assert.equal(d.errors[0].frames[0][1],177)
    assert.equal(d.errors[1].type,'java.lang.IllegalStateException')
    assert.doesNotMatch(JSON.stringify(sent),/SECRET|PRIVATE|192\.168|CHAT|Users|99999999999/)
    assert.equal((await trial('other',0,run,true)).sent.length,0)
    assert.equal((await trial('create',0,'8'.repeat(32),true)).sent.length,0)
    assert(!((await trial('create',10,run,true)).sent[0]?.diagnostic))
    const summary=await trial('create',0,run,'summary')
    assert(!summary.outcome.fileSent && await summary.outcome.delivery)
    assert.equal(await (await trial('create',0,run,false)).outcome.delivery,false)
    console.log('321: splash policy, session, code, state, privacy and delivery passed')
}
main().finally(()=>fs.rmSync(temp,{force:true,recursive:true}))
