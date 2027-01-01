const fs = require('fs-extra')
const path = require('path')
const { prepareBundledFabricPack, checkGameStopped } = require('./bundled-fabric-pack')

function approvedPack() {
    return null
}

async function prepareManagedFabricPack(gameDir, server, context = {}) {
    if (server.id !== 'create-26.4') {
        throw new Error('Invalid Create server profile.')
    }

    // A partial download cannot change the existing working set or start a JVM.
    require('./retire-319').validate(gameDir)
    const hadOptions = fs.existsSync(path.join(gameDir, 'options.txt'))
    const preloaded = await require('./approved-downloads').preload(gameDir, context)
    checkGameStopped()
    const installed = await prepareBundledFabricPack(gameDir, preloaded, context)

    const source = context.defaults || path.join(__dirname, '..', 'managed-config')

    fs.copySync(source, gameDir, {
        overwrite: false,
        errorOnExist: false
    })

    await require('./visual-packs').preparePacks(gameDir, installed, checkGameStopped, hadOptions, context)
    checkGameStopped()
    require('./splash-settings').ensureSplashSetting(gameDir)

    const font = path.join(gameDir, 'fonts', 'galmuri11.ttf')
    const config = path.join(gameDir, 'config', 'ModernUI', 'client.toml')

    if (fs.existsSync(font) && fs.existsSync(config)) {
        const fontPath = font.replace(/\\/g, '/')

        let text = fs.readFileSync(config, 'utf8')

        text = text.replace(
            /^(\s*)fontRegistrationList\s*=.*$/m,
            (_, indent) => indent + 'fontRegistrationList = [' +
                JSON.stringify(fontPath) + ']'
        )

        fs.writeFileSync(config, text, 'utf8')
    }

    const ORE_IDS=["create:zinc_ore", "create:deepslate_zinc_ore"]
    const ORE_SETTINGS={"GLOWING_ORE_MASTER": "2", "GLOWING_ORE_MODDED": "true", "RP_MODE": "1"}
    function update318(gameDir) {
        const Zip = require('adm-zip')
        const state = path.join(gameDir,'.msr-bundled-pack','backup318')
        fs.mkdirSync(state,{recursive:true})
        function put(file,data) {
            if (fs.existsSync(file)) {
                if (fs.readFileSync(file).equals(Buffer.from(data))) return
                const save=path.join(state,path.basename(file))
                if (!fs.existsSync(save)) fs.copyFileSync(file,save)
            }
            const temp=file+'.318.tmp'
            fs.writeFileSync(temp,data)
            fs.renameSync(temp,file)
        }
        function settings(file,opts,sep) {
            let t=fs.existsSync(file)?fs.readFileSync(file,'utf8'):''
            for(const [key,value] of Object.entries(opts)){
                const re=new RegExp('^[ \\t]*'+key+'[ \\t]*=.*$','gm')
                const line=key+sep+value
                t=re.test(t)?t.replace(re,line):t.trimEnd()+'\n'+line+'\n'
            }
            put(file,t)
        }
        const mui=path.join(gameDir,'config','ModernUI','text.toml')
        if(!fs.existsSync(mui)){fs.mkdirSync(path.dirname(mui),{recursive:true}); put(mui,'[text]\nuseTextShadersInWorld = false\n')}
        const mark=path.join(state,'font.done')
        if(fs.existsSync(mui)&&!fs.existsSync(mark)){
            const t=fs.readFileSync(mui,'utf8')
            if(/^[ \t]*useTextShadersInWorld\s*=/m.test(t)){
                put(mui,t.replace(/^([ \t]*useTextShadersInWorld[ \t]*=[ \t]*)true\b/m,'$1false'))
                put(mark,'040')
            }
        }
        const base=path.join(gameDir,'shaderpacks','ComplementaryReimagined_r5.10.1.zip')
        const done=path.join(state,'ore.done')
        if(fs.existsSync(done))return
        const key='shaders/block.properties'
        const file=fs.existsSync(base)?base:path.join(base.slice(0,-4),key)
        if(!fs.existsSync(file))return
        const zip=file===base?new Zip(fs.readFileSync(file)):null
        const raw=zip?zip.readFile(key):fs.readFileSync(file)
        if(!raw)throw Error('Missing block.properties')
        const text=raw.toString('latin1')
        const re=/^[ \t]*block\.10024[ \t]*=[ \t]*/gm
        const rows=[...text.matchAll(re)]
        if(rows.length!==1)throw Error('Expected one block.10024 entry, found '+rows.length)
        const start=rows[0].index+rows[0][0].length
        const tail=text.slice(start)
        const row=tail.replace(/\\[ \t]*\r?\n/g,' ').split(/[\r\n]/,1)[0].split(/#|\/\//,1)[0]
        const ids=new Set(row.split(/[ \t,;]+/).filter(Boolean))
        const extra=ORE_IDS.filter(id=>!ids.has(id))
        const prefix=extra.length?extra.join(' ')+(tail.length&&!/^[\r\n]/.test(tail)?' ':''):''
        const data=Buffer.from(text.slice(0,start)+prefix+tail,'latin1')
        if(!data.equals(raw)){
            if(zip){
                zip.updateFile(key,data)
                const bytes=zip.toBuffer()
                if(!new Zip(bytes).readFile(key).equals(data))throw Error('ZIP verification')
                put(file,bytes)
            }else put(file,data)
        }
        settings((zip?base:base.slice(0,-4))+'.txt',ORE_SETTINGS,'=')
        put(done,'318')
    }
    try {update318(gameDir)} catch(err){ console.warn('[Create] 318 settings',err) }
    if (context.progress) {
        const total = installed.size * 2 + 1
        context.progress('install', total, total)
    }
    console.log('[Create] Modpack and configuration ready.')
}

module.exports = { approvedPack, prepareManagedFabricPack }
