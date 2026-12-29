'use strict'
const fs = require('node:fs')
const path = require('node:path')
const repair = '런처에서 게임 파일을 검사하고, 직접 추가한 모드가 있다면 하나씩 끄고 다시 실행하세요.'
const unknown = '다시 실행하기 전에 logs 폴더의 latest.log와 crash-reports 폴더의 최신 파일을 보관하세요. 같은 문제가 반복되면 관리자에게 알려 주세요.'
const tips = {
    vk_timeout_6s: ['Vulkan 그래픽 처리 시간 초과', '그래픽 작업의 완료 신호가 6초 동안 오지 않아 게임이 종료됐습니다.', '다른 게임이나 오버레이가 실행 중이면 먼저 종료하고 다시 시도하세요. 반복되면 OpenGL로 전환해 보세요.'],
    gpu_lost: ['그래픽 장치 연결 손실', '렌더링 중 게임이 그래픽 장치와의 연결을 잃었습니다.', '게임을 다시 실행하고 그래픽 드라이버 업데이트를 확인하세요. Vulkan을 사용 중이라면 OpenGL도 시도해 보세요.'],
    memory: ['메모리 할당 실패', '게임에서 필요한 메모리를 할당하지 못했습니다.', '다른 프로그램을 닫고 렌더 거리를 줄여 보세요. 여유 메모리가 있다면 런처의 Java 설정에서 최대 메모리를 확인하세요.'],
    mixin: ['모드 코드 적용 실패', '모드가 게임 코드에 변경 사항을 적용하지 못했습니다.', repair],
    linkage: ['게임 구성 요소 로드 실패', '필요한 클래스나 메서드를 찾을 수 없습니다. 게임과 모드의 버전이 맞지 않을 수 있습니다.', repair],
    null_pointer: ['게임 데이터 참조 오류', '게임이 값이 없는 데이터를 사용하려다 종료됐습니다. 어떤 모드가 원인인지는 확인되지 않았습니다.', '다시 실행한 뒤 같은 동작에서 반복되면 해당 동작과 크래시 기록을 관리자에게 알려 주세요.'],
    index: ['데이터 범위 오류', '게임이 목록이나 배열에서 존재하지 않는 위치를 읽으려 했습니다.', repair],
    stack: ['호출 스택 한도 초과', '프로그램의 함수 호출이 너무 깊게 이어져 게임이 종료됐습니다.', repair],
    state: ['게임 실행 상태 오류', '현재 게임 상태에서 처리할 수 없는 작업이 발생했습니다. 정확한 원인은 확인되지 않았습니다.', unknown],
    native: ['네이티브 실행 오류', 'Java 또는 시스템 라이브러리에서 메모리 접근 오류가 발생했습니다.', 'PC를 다시 시작한 뒤 런처의 Java 경로와 그래픽 드라이버를 확인하세요.'],
    render: ['화면 렌더링 오류', '화면을 그리던 중 오류가 발생했습니다. 원인은 확인되지 않았습니다.', '직접 추가한 셰이더나 리소스팩을 잠시 끄고 다시 실행하세요.'],
    unknown: ['종료 원인 미확인', '이번 실행 기록에서 종료 원인을 확인하지 못했습니다.', unknown]
}

const nativeContext = Object.freeze({
    nv_vk_ui:'화면 UI를 그리던 중',
    nv_vk_radar:'미니맵 아이콘을 그리던 중',
    nv_vk_draw:'그래픽 작업 중'
})

function describe(info = {}, localNative) {
    if (Object.hasOwn(nativeContext, localNative)) return {
        title:'Vulkan 그래픽 처리 중 종료',
        reason:nativeContext[localNative]+' NVIDIA 드라이버에서 메모리 접근 오류가 발생했습니다. 원인은 아직 확인되지 않았습니다.',
        advice:'게임을 다시 실행하세요. 반복되면 오류 직전 열었던 화면을 기록하고 그래픽 드라이버 버전을 확인해 주세요.',
        allowGL:false
    }
    const [title,reason,advice] = tips[info.reason] || tips.unknown
    const d = info.details || {}
    const allowGL = d.backend !== 'opengl' &&
        (info.reason === 'vk_timeout_6s' || (info.reason === 'gpu_lost' && d.backend === 'vulkan'))
    return { title, reason, advice, allowGL }
}

// Only invoked by the explicit OpenGL button. Preserve unrelated options and the original file.
function preferGL(dir) {
    const file = path.join(dir,'options.txt')
    const stat = fs.lstatSync(file)
    if (!stat.isFile() || stat.size > 4 * 1024 * 1024) throw Error('options')
    const original = fs.readFileSync(file,'utf8')
    const pattern = /^preferredGraphicsBackend:"(?:default|opengl|vulkan)"(?=\r?$)/gm
    if (original.includes('\uFFFD') || original.match(pattern)?.length !== 1 ||
        original.match(/^preferredGraphicsBackend:/gm)?.length !== 1) throw Error('format')
    const changed = original.replace(pattern,'preferredGraphicsBackend:"opengl"')
    if (changed === original) return false
    const copy = file+'.before-opengl-'+Date.now()
    fs.copyFileSync(file,copy,fs.constants.COPYFILE_EXCL)
    const temp = copy+'.tmp'
    fs.writeFileSync(temp, changed, {flag:'wx',mode:stat.mode})
    try {
        if (fs.readFileSync(file,'utf8') !== original) throw Error('changed')
        fs.renameSync(temp,file)
    } finally { fs.rmSync(temp,{force:true}) }
    return true
}

function show(doc, outcome, retry, canLaunch) {
    const el = suffix => doc.getElementById('gameFailure'+suffix)
    const modal = el('')
    const {info,dir,delivery,source,code} = outcome
    const tip = describe(info, outcome.localNative)
    const token = Symbol()
    modal.crashToken = token
    el('Title').textContent = tip.title
    el('Reason').textContent = tip.reason
    el('Advice').textContent = tip.advice
    el('Error').hidden = true
    const facts = el('Facts')
    facts.replaceChildren()
    function fact(label,value) {
        if (!value) return
        const term = doc.createElement('dt')
        const description = doc.createElement('dd')
        term.textContent = label
        description.textContent = value
        facts.append(term,description)
    }
    const d = info.details || {}
    fact('그래픽', [d.gpu, d.backend === 'vulkan' ? 'Vulkan' : d.backend === 'opengl' ? 'OpenGL' : '', d.driver && '드라이버 '+d.driver].filter(Boolean).join(' · '))
    if (Object.hasOwn(nativeContext, outcome.localNative)) fact('발생 지점', 'NVIDIA · Vulkan · 그래픽 자원 연결')
    fact('오류 경로', info.related?.map(m=>m.id+' '+m.version).join(', '))
    fact('확인 기록', source)
    if (Number.isInteger(code)) fact('종료 코드', String(code))
    const status = el('Status')
    status.textContent = delivery ? '관리자에게 오류 보고를 보내는 중입니다.' : '관리자에게 전송하지 않았습니다.'
    if (delivery) delivery.then(ok => {
        if (token !== modal.crashToken) return
        status.textContent = !ok ? '오류 보고 전송을 확인하지 못했습니다.'
            : outcome.fileSent ? '관리자에게 오류 요약과 진단 파일을 전송했습니다.'
                : '관리자에게 오류 요약만 전송했습니다.'
    })
    const gl = el('GL')
    gl.hidden = !tip.allowGL || !dir
    el('Notice').hidden = gl.hidden
    el('Notice').textContent = 'OpenGL로 재실행하면 기존 설정을 백업하고 그래픽 우선 설정을 바꿉니다. 다음 실행에도 유지됩니다.'
    function launch(change) {
        const error = el('Error')
        const warn = text => { error.textContent=text; error.hidden=false }
        if (!canLaunch(dir)) return warn('런처가 실행 준비 중입니다. 창을 닫고 현재 프로필과 업데이트 상태를 확인하세요.')
        if (change) {
            try {
                if (!preferGL(dir)) return warn('이미 OpenGL 우선으로 설정돼 있습니다. 그래픽 드라이버를 확인하세요.')
            } catch {
                return warn('그래픽 설정을 바꾸지 못했습니다. 게임을 종료하고 options.txt의 쓰기 권한을 확인하세요.')
            }
        }
        modal.close()
        void retry()
    }
    gl.onclick = () => { if (!gl.hidden) launch(true) }
    el('Retry').onclick = () => launch(false)
    el('Close').onclick = () => modal.close()
    if (!modal.open) modal.showModal()
}

module.exports = {describe,preferGL,show}

