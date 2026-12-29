(() => {
    const modal = document.getElementById('crashConsent')
    for (const id of ['crashDetailsButton','crashNotice']) {
        document.getElementById(id).onclick = () => modal.showModal()
    }
})()
