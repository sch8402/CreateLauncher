const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { EventEmitter } = require('node:events')
const { createReporter, diagnose } = require('../../app/assets/js/crash-report')
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crash311-'))
const crash = path.join(dir,'crash-reports','crash-2026-12-21_20.59.59-client.txt')
const text = '---- Minecraft Crash Report ----\nDescription: Render Frame\njava.lang.IllegalStateException: 6s timeout reached when waiting for VK semaphore\n TOP_OF_PIPE = END_RENDER_PASS GUI before blur\n\tat knot//xaero.map.CrashHandler.test()\nC:\\Users\\PRIVATE\n192.168.0.1\n[CHAT] PRIVATE\nBearer PRIVATE'
const user = {gameDir:dir,authUser:{displayName:'Sample_1'},launcherVersion:require('../../package.json').version,server:{rawServer:{id:'create-26.4'}},useFabricProfile:true}
const reports = []
const reporter = createReporter(dir, async data => { reports.push(data); return true })
function launch() {
    const child = Object.assign(new EventEmitter(), {pid:process.pid})
    reporter.watch(child,user,'6G')
    return child
}
function writeReport() {
    fs.writeFileSync(crash, text)
    const date = new Date(Date.now()+5)
    fs.utimesSync(crash, date, date)
}
async function main() {
    fs.mkdirSync(path.dirname(crash))
    const args = []
    // Local-only launches never upload. Old pending reports are not resumed by the managed reporter.
    fs.writeFileSync(path.join(dir,'crash-session-v2.json'),JSON.stringify({start:Date.now(),dir,pid:2147483646}))
    user.useFabricProfile=false
    let child=launch()
    writeReport()
    child.emit('close',1)
    assert.equal(reports.length,0)
    assert.equal(reporter.resume(dir),undefined)
    user.useFabricProfile=true
    reporter.prepare(args,dir)
    assert(args[0].startsWith('-Dfabric.addMods='))
    assert(fs.existsSync(path.join(dir,'create-diagnostics.jar')))
    fs.utimesSync(crash,1,1)
    launch().emit('close',0)
    assert.equal(reports.length,0)
    child = launch()
    writeReport()
    child.emit('close',1)
    assert.equal(reports[0].details.logState,'missing')
    assert(!JSON.stringify(reports[0]).includes('PRIVATE'))
    assert.equal(reports[0].diagnostic.errors[0].code,'vk_wait')
    assert.deepEqual({...reports[0], details:undefined,diagnostic:undefined}, {details:undefined,diagnostic:undefined,name:'Sample_1',version:user.launcherVersion,at:Math.trunc(fs.statSync(crash).mtimeMs),memory:6144,
        reason:'vk_timeout_6s',stage:'gui_before_blur',related:[{id:'xaeroworldmap',version:'1.47.5'}]})
    child = launch()
    fs.rmSync(path.join(dir,'crash-session-v3.json'))
    child.emit('close',1)
    assert.equal(reports.length,1)
    launch()
    writeReport()
    const marker = path.join(dir,'crash-session-v3.json')
    const saved = JSON.parse(fs.readFileSync(marker))
    await reporter.resume()
    assert.equal(reports.length,1)
    fs.writeFileSync(marker,JSON.stringify({...saved, pid:2147483646}))
    await reporter.resume()
    await reporter.resume()
    assert.equal(reports.length,2)
    assert.equal(diagnose('java.lang.OutOfMemoryError: PRIVATE').reason,'memory')
    assert.equal(diagnose('java.lang.RuntimeException\nCaused by: VK_ERROR_DEVICE_LOST').reason,'gpu_lost')
    assert.equal(diagnose('at knot//test.entry$not_a_bundled_mod$test').related.length,0)
    fs.utimesSync(crash,1,1)
    fs.mkdirSync(path.join(dir,'logs'))
    child=launch()
    const latest=path.join(dir,'logs','latest.log')
    fs.writeFileSync(latest,'[CHAT] OutOfMemoryError PRIVATE\njava.lang.NoSuchMethodError: PRIVATE')
    fs.utimesSync(latest,new Date(),new Date(Date.now()+10))
    child.emit('close',1)
    assert.equal(reports[2].reason,'linkage')
    console.log('Client checks passed')
}
main().finally(()=>fs.rmSync(dir,{recursive:true,force:true}))
