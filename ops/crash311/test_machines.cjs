'use strict'
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const assert = require('node:assert/strict')
const root = path.resolve(__dirname,'../..')
const read = key => fs.readFileSync(path.join(root,key),'utf8')
const { machineArguments } = require('../../app/assets/js/machine-gate')
const js='app/assets/js/'
const game='create-26.4'
const key='-Dcreate.flywheel.vulkan.machines='
const orig=Object.freeze(['-Xmx4G',key+'false','-Dother=true',key+'true','KnotClient','--version','26.4'])
const clean=['-Xmx4G','-Dother=true','KnotClient','--version','26.4']
for(const opt of [true,false,undefined,0,'true']){
    const res=machineArguments(orig,game,true,opt)
    assert.deepEqual(res,[key+(opt===true),...clean])
}
assert.equal(machineArguments(orig,game,false,false),orig)
assert.equal(machineArguments(orig,'other',true,false),orig)
// Use the real config loader and migrate an old file entirely in memory.
// No Electron, user accounts, private paths, or installed settings are needed by CI.
let state
const fakeFs = {
    existsSync: file => path.basename(file)==='config.json' && !!state,
    ensureDirSync(){},
    readFileSync() { return state },
    writeFileSync(file,body) { assert.equal(path.basename(file),'config.json');state=body }
}
function load(){
    const context={ exports:{}, require(id){
        if(id==='helios-core')return {LoggerUtil:{ getLogger(){return {info(){},error(e){throw e}}}}}
        if(id==='@electron/remote')return {app:{getPath(){return path.join(root,'virtual-user')}}}
        if(id==='fs-extra')return fakeFs
        assert.ok(['os','path'].includes(id))
        return require(id)
    },process:{platform:'win32',env:{}},console}
    vm.runInNewContext(read(js+'configmanager.js'),context)
    context.exports.load()
    return context.exports
}
const initial=load()
assert.equal(initial.getMachineAcceleration(),true)
const previous=JSON.parse(state)
delete previous.settings.game.machineAcceleration
previous.settings.game.resWidth=1536
state=JSON.stringify(previous)
const migrated=load()
assert.equal(migrated.getMachineAcceleration(),true)
migrated.setMachineAcceleration(false)
migrated.save()
assert.equal(load().getMachineAcceleration(),false)
assert.equal(JSON.parse(state).settings.game.resWidth,1536)
const panel=read('app/settings.ejs')
assert.equal(panel.match(/cValue="MachineAcceleration"/g).length,1)
assert.ok(panel.indexOf('id="settingsTabMinecraft"') < panel.indexOf('cValue="MachineAcceleration"') &&
    panel.indexOf('cValue="MachineAcceleration"') < panel.indexOf('id="settingsTabMods"'))
assert.ok(read(js+'processbuilder.js').includes('args = machineArguments(args, this.server.rawServer.id, this.useFabricProfile, ConfigManager.getMachineAcceleration())'))
for(const lang of ['en_US','ko_KR'])assert.match(read('app/assets/lang/'+lang+'.toml'),/machineAccelerationTitle = ".+Vulkan.+"/)
assert.equal(require('../../app/assets/js/crash-mods.json').create_flywheel_vulkan, '0.3.0')
console.log('PASS launcher machine opt-out, settings migration, re-open, startup argument and profile scope')
