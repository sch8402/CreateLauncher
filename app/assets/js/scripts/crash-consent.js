;(function () {
    const byId = id => document.getElementById(id)
    const report = require('./assets/js/crash-report').reporter()
    const modal = byId('crashConsent')
    const toggle = byId('crashToggle')
    const message = byId('crashSaveMessage')
    function choose(value) {
        try {
            report.setChoice(value)
            message.textContent = ''
        } catch {
            message.textContent = '설정을 저장할 수 없습니다. 저장 공간과 권한을 확인해 주세요.'
        }
        toggle.checked = report.choice() === true
        modal.close()
    }
    byId('crashDecline').onclick = () => choose(false)
    byId('crashAllow').onclick = () => choose(true)
    byId('crashDetailsButton').onclick = () => modal.showModal()
    modal.oncancel = event => {
        if (report.choice() === null) {
            event.preventDefault()
            choose(false)
        } else toggle.checked = report.choice()
    }
    toggle.onchange = () => {
        if (!toggle.checked) return choose(false)
        toggle.checked = false
        modal.showModal()
    }
    toggle.checked = report.choice() === true
    if (report.choice() === null) modal.showModal()
})()

