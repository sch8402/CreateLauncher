let launcherUpdateState = isDev ? 'current' : 'checking'
let launcherUpdateVersion = ''
let launcherUpdatePercent = 0
let launcherPlayAllowed = false
let launcherLaunchInProgress = false

function isLauncherUpdateBlocking(){
    return launcherUpdateState !== 'current'
}

function renderLauncherUpdateState(){
    const play = document.getElementById('launch_button')
    const panel = document.getElementById('launcherUpdatePanel')
    const message = document.getElementById('launcherUpdateMessage')
    const action = document.getElementById('launcherUpdateAction')

    if(!play || !panel || !message || !action) return

    const blocked = isLauncherUpdateBlocking()

    play.disabled = blocked || !launcherPlayAllowed ||
        !!proc || launcherLaunchInProgress || gameFileWorkActive ||
        settingsDistributionApply.disabled

    panel.hidden = !blocked
    action.disabled = true
    action.onclick = null

    switch(launcherUpdateState){
        case 'checking':
            message.textContent = '런처 업데이트를 확인하고 있습니다.'
            action.textContent = '업데이트 확인 중...'
            break

        case 'downloading':
            message.textContent =
                '새로운 런처 v' + launcherUpdateVersion +
                ' 업데이트가 있습니다.'
            action.textContent =
                '다운로드 중... ' + launcherUpdatePercent + '%'
            break

        case 'ready':
            message.textContent =
                'v' + launcherUpdateVersion +
                ' 업데이트가 필요합니다.'
            action.textContent = '업데이트 및 재시작'
            action.disabled = false
            action.onclick = () => {
                if(proc || launcherLaunchInProgress || gameFileWorkActive || settingsDistributionApply.disabled) return
                launcherUpdateState = 'installing'
                renderLauncherUpdateState()
                ipcRenderer.send('autoUpdateAction', 'installUpdateNow')
            }
            break

        case 'installing':
            message.textContent = '런처 업데이트를 설치하고 있습니다.'
            action.textContent = '설치 중...'
            break

        case 'error':
            message.textContent = '런처 업데이트 확인 또는 다운로드에 실패했습니다.'
            action.textContent = '업데이트 다시 시도'
            action.disabled = false
            action.onclick = () => {
                launcherUpdateState = 'checking'
                renderLauncherUpdateState()
                ipcRenderer.send('autoUpdateAction', 'checkForUpdate')
            }
            break
    }
}

ipcRenderer.on('autoUpdateNotification', (_, event, info) => {
    switch(event){
        case 'checking-for-update':
            if(launcherUpdateState !== 'ready'){
                launcherUpdateState = 'checking'
            }
            break

        case 'update-available':
            launcherUpdateVersion = info.version
            launcherUpdatePercent = 0
            launcherUpdateState = 'downloading'
            break

        case 'download-progress':
            launcherUpdatePercent = Math.min(
                100, Math.max(0, Math.floor(info.percent || 0))
            )
            launcherUpdateState = 'downloading'
            break

        case 'update-downloaded':
            launcherUpdateVersion = info.version
            launcherUpdateState = 'ready'
            break

        case 'update-not-available':
            if(launcherUpdateState !== 'ready'){
                launcherUpdateState = 'current'
            }
            break

        case 'install-blocked':
            launcherUpdateState = 'ready'
            renderLauncherUpdateState()
            document.getElementById('launcherUpdateMessage').textContent =
                '게임 종료 후 업데이트해 주세요.'
            return

        case 'realerror':
            if(launcherUpdateReady){
                launcherUpdateState = 'ready'
                break
            }
            launcherUpdateState = 'error'
            break
    }

    renderLauncherUpdateState()
})

if(isDev && process.env.CREATE_UPDATE_TEST){
    window.addEventListener('load', () => {
        setTimeout(() => {
            launcherUpdateVersion = '3.1.2'
            launcherUpdatePercent = 45
            launcherUpdateState = process.env.CREATE_UPDATE_TEST
            renderLauncherUpdateState()

            const action = document.getElementById('launcherUpdateAction')
            if(action){
                action.onclick = () => {
                    console.log('UI TEST ONLY')
                }
            }
        }, 3000)
    })
}