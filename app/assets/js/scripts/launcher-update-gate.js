'use strict'
let launcherUpdateState = isDev ? 'current' : 'checking'
let launcherUpdateVersion = ''
let launcherPlayAllowed = false
let launcherLaunchInProgress = false
let inlineProgress = null
let inlineIssue = null
let inlineRunning = false
let inlinePending = false
let inlineRetryDownload = true
let inlineProfile = null
let inlineStage = ''
const inlineStages = {
    checking:'업데이트 확인 중', downloading:'업데이트 다운로드', prepare:'설치 준비 중',
    unpack:'다운로드 파일 확인', extract:'게임 파일 압축 해제 중', stage:'게임 파일 준비',
    download:'필수 파일 준비', install:'게임 파일 설치', verify:'설치 확인',
    waiting:'게임 종료 후 업데이트', current:'게임 최신 버전', error:'업데이트를 마치지 못했어요'
}
const inlineErrors = {
    running:'마인크래프트를 닫고 다시 시도하세요.',
    busy:'진행 중인 작업이 끝나면 다시 시도하세요.',
    network:'인터넷 연결을 확인하고 다시 시도하세요.',
    download:'받지 못한 파일이 있어요.',
    settings:'게임 설정을 읽을 수 없어요.',
    integrity:'누락되거나 손상된 파일을 복구하세요.',
    bundle:'필수 게임 파일을 확인할 수 없어요.',
    conflict:'이름이 같은 개인 파일을 다른 폴더에 보관해 주세요.',
    space:'저장 공간을 확보한 뒤 다시 시도하세요.',
    files:'게임 파일과 저장 공간을 확인하세요.',
    format:'이 업데이트에는 새 런처 설치 파일이 필요해요.',
    older:'더 최근에 설치한 게임 파일을 보호했어요. 최신 런처를 확인하세요.',
    changed:'게임 폴더가 변경됐어요. 다시 확인하세요.'
}
function isLauncherUpdateBlocking(){
    return launcherUpdateState !== 'current' || inlineRunning
}
function inlineBusy(){
    return !!proc || launcherLaunchInProgress || gameFileWorkActive || settingsDistributionApply.disabled
}
function inlineStatus(stage, progress=null){
    launcherUpdateState=stage
    inlineProgress=progress
    renderLauncherUpdateState()
}
function updateSettingsStatus(){
    if(isDev) return
    if(launcherUpdateState==='current' && launcherUpdateReady){
        settingsUpdateTitle.textContent='게임 v'+inlineProfile.version+' 설치 완료'
        settingsUpdateButtonStatus('창을 닫으면 런처도 업데이트됩니다',true)
    }else if(launcherUpdateState==='error'){
        settingsUpdateTitle.textContent=inlineErrors[inlineIssue?.reason] || inlineErrors.files
        settingsUpdateButtonStatus('다시 시도',false,retryInline)
    }else if(launcherUpdateState!=='current'){
        settingsUpdateTitle.textContent=inlineStages[launcherUpdateState] || '게임 준비 중'
        settingsUpdateButtonStatus('진행 중',true)
    }
}
function renderLauncherUpdateState(){
    const play=document.getElementById('launch_button')
    const panel=document.getElementById('launcherUpdatePanel')
    if(!play || !panel) return
    const blocked=isLauncherUpdateBlocking()
    const busy=inlineBusy()
    play.disabled=blocked || !launcherPlayAllowed || busy
    if(inlinePending && !busy && !inlineRunning){
        inlinePending=false
        queueMicrotask(applyInlineUpdate)
    }
    panel.hidden=!blocked || launcherLaunchInProgress || gameFileWorkActive
    if(panel.hidden){
        if(!blocked) inlineStage='current'
        return
    }
    const issue=launcherUpdateState==='error'
    const action=document.getElementById('launcherUpdateAction')
    const detail=document.getElementById('launcherUpdateMessage')
    const title=document.getElementById('launcherUpdateTitle')
    const bar=document.getElementById('launcherUpdateBar')
    const percent=document.getElementById('launcherUpdatePercent')
    const info=inlineProgress
    const known=info && Number.isFinite(info.total) && info.total>0 && Number.isFinite(info.done)
    const value=known ? Math.min(100,Math.max(0,Math.floor(100*info.done/info.total))) : null
    title.textContent=inlineStages[launcherUpdateState] || '게임 업데이트'
    if(launcherUpdateVersion && !issue)title.textContent+='  ·  v'+launcherUpdateVersion
    panel.dataset.phase=launcherUpdateState
    panel.setAttribute('aria-busy',String(!issue))
    action.hidden=!issue
    bar.hidden=issue
    if(value==null)bar.removeAttribute('value')
    else bar.value=value
    percent.textContent=value==null?'':value+'%'
    action.textContent='다시 시도'
    action.disabled=!issue || busy
    action.onclick=retryInline
    const names=inlineIssue?.files?.join(', ') || ''
    const explanation=issue?(inlineErrors[inlineIssue?.reason] || inlineErrors.files):''
    detail.textContent=explanation + (issue && names ? ' '+names : '')
    detail.title=detail.textContent
    detail.hidden=!issue
    if(inlineStage!==launcherUpdateState){
        inlineStage=launcherUpdateState
        updateSettingsStatus()
    }
}
function inlineFailed(error,download=false){
    clearUpdateCheckTimeout()
    inlineIssue=error || {reason:'files'}
    inlinePending=false
    inlineRetryDownload=download
    if(download)launcherUpdateReady=false
    inlineStatus('error')
}
function retryInline(){
    if(launcherUpdateState!=='error' || inlineRunning || inlineBusy())return
    inlineIssue=null
    if(inlineRetryDownload){
        inlineStatus('checking')
        ipcRenderer.send('autoUpdateAction','checkForUpdate')
    }else applyInlineUpdate()
}
async function applyInlineUpdate(){
    if(inlineRunning)return
    if(inlineBusy()){
        inlinePending=true
        inlineStatus('waiting')
        return
    }
    inlinePending=false
    inlineRunning=true
    inlineIssue=null
    inlineStatus('prepare')
    let result
    try {
        result=await ipcRenderer.invoke('prepareCreateGame','update')
    } catch { result={ok:false,reason:'files'} }
    inlineRunning=false
    if(!result?.ok){
        inlineFailed(result,result?.reason==='integrity' && result.files?.includes('Create Launcher'))
        return
    }
    try {
        require('./assets/js/crash-report').setInstalledGame(result.version,result.versions)
    } catch {
        inlineFailed({reason:'format'})
        return
    }
    inlineProfile=result
    const label=document.getElementById('guildLauncherVersion')
    label.textContent='v'+result.version
    label.title=launcherUpdateReady ? '게임 적용 완료. 창을 닫으면 런처 본체도 업데이트됩니다.' : ''
    inlineStatus('current')
    if(!launcherUpdateReady)populateSettingsUpdateInformation(null,true)
    updateSettingsStatus()
}
ipcRenderer.on('inlineProgress',(_,info)=>{
    if(inlineRunning && Object.hasOwn(inlineStages,info.stage))inlineStatus(info.stage,info)
})
ipcRenderer.on('autoUpdateNotification',(_,event,info)=>{
    switch(event){
        case 'ready':
            clearInterval(updateCheckListener)
            updateCheckListener=setInterval(()=>{
                if(!launcherUpdateReady && !isLauncherUpdateBlocking() && !inlineBusy())
                    ipcRenderer.send('autoUpdateAction','checkForUpdate')
            },1800000)
            ipcRenderer.send('autoUpdateAction','checkForUpdate')
            break
        case 'checking-for-update':
            if(launcherUpdateReady || inlineRunning)return
            inlineIssue=null
            inlineStatus('checking')
            clearUpdateCheckTimeout()
            updateCheckTimeout=setTimeout(()=>{
                if(launcherUpdateState==='checking')inlineFailed({reason:'network'},true)
            },30000)
            break
        case 'update-available':
            clearUpdateCheckTimeout()
            launcherUpdateVersion=info.version
            populateSettingsUpdateInformation(info)
            inlineStatus('downloading')
            break
        case 'download-progress':
            if(!inlineRunning&&!launcherUpdateReady)inlineStatus('downloading',{done:info.transferred,total:info.total})
            break
        case 'update-downloaded':
            clearUpdateCheckTimeout()
            launcherUpdateVersion=info.version
            launcherUpdateReady=true
            applyInlineUpdate()
            break
        case 'update-not-available':
            clearUpdateCheckTimeout()
            if(launcherUpdateReady || inlineRunning)return
            launcherUpdateVersion=remote.app.getVersion()
            // A routine version poll should not rewrite files in a prepared profile.
            if(inlineProfile?.version===launcherUpdateVersion && !inlineIssue){
                inlineStatus('current')
                populateSettingsUpdateInformation(null,true)
                return
            }
            applyInlineUpdate()
            break
        case 'realerror':
            if(!launcherUpdateReady && !inlineRunning)inlineFailed({reason:'network'},true)
            break
    }
})
