const { resolveSkin } = require('./create-skin-client')
const { SkinViewer } = require(require("path").join(__dirname, "skinview3d-bundle.cjs"))

const cache = new Map()
const pending = new Map()

let queue = Promise.resolve()

async function render(name, type) {
    const result = await resolveSkin(name)

    if (!result?.skin) return null

    const skin = 'data:image/png;base64,' +
        result.skin.toString('base64')

    if (type === 'head') {
        const img = new Image()
        img.src = skin
        await img.decode()

        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = 64

        const ctx = canvas.getContext('2d')
        ctx.imageSmoothingEnabled = false
        ctx.drawImage(img, 8, 8, 8, 8, 0, 0, 64, 64)
        ctx.drawImage(img, 40, 8, 8, 8, 0, 0, 64, 64)

        return canvas.toDataURL('image/png')
    }

    const canvas = document.createElement('canvas')
    let viewer

    try {
        viewer = new SkinViewer({
            canvas,
            width: 120,
            height: 200,
            renderPaused: true
        })

        await viewer.loadSkin(skin, {
            model: result.model === 'slim' ? 'slim' : 'default'
        })

        if (result.cape) {
            await viewer.loadCape(
                'data:image/png;base64,' +
                result.cape.toString('base64')
            ).catch(() => {})
        }

        viewer.camera.position.set(0, 0, 45)
        viewer.camera.lookAt(0, 0, 0)
        viewer.camera.zoom = 1
        viewer.camera.updateProjectionMatrix()
        viewer.playerObject.rotation.y = 0
        viewer.render()

        const output = document.createElement('canvas')
        output.width = canvas.width
        output.height = canvas.height

        const ctx = output.getContext('2d')
        ctx.drawImage(canvas, 0, 0)

        const { data } = ctx.getImageData(
            0, 0, output.width, output.height
        )

        let left = output.width
        let top = output.height
        let right = -1
        let bottom = -1

        for (let y = 0; y < output.height; y++) {
            for (let x = 0; x < output.width; x++) {
                if (data[(y * output.width + x) * 4 + 3] > 8) {
                    left = Math.min(left, x)
                    right = Math.max(right, x)
                    top = Math.min(top, y)
                    bottom = Math.max(bottom, y)
                }
            }
        }

        if (right < left || bottom < top) return null

        const cropped = document.createElement('canvas')
        cropped.width = right - left + 1
        cropped.height = bottom - top + 1

        cropped.getContext('2d').drawImage(
            output,
            left, top, cropped.width, cropped.height,
            0, 0, cropped.width, cropped.height
        )

        return cropped.toDataURL('image/png')
    } finally {
        viewer?.dispose()
    }
}

async function getImage(name, type) {
    const key = type + ':' + name.toLowerCase()
    const saved = cache.get(key)

    if (saved && saved.expires > Date.now()) {
        return saved.url
    }

    if (pending.has(key)) return pending.get(key)

    const task = queue.then(() => render(name, type))
        .then(url => {
            if (url) {
                if (cache.size >= 64) {
                    cache.delete(cache.keys().next().value)
                }

                cache.set(key, {
                    url,
                    expires: Date.now() + 30000
                })
            }

            return url
        })
        .finally(() => pending.delete(key))

    pending.set(key, task)
    queue = task.catch(() => {})

    return task
}

function refresh(root = document) {
    for (const img of root.querySelectorAll('[data-create-skin]')) {
        const name = img.dataset.createSkin
        const type = img.dataset.createSkinType

        if (!/^[A-Za-z0-9_]{1,16}$/.test(name)) continue

        getImage(name, type).then(url => {
            if (url && img.isConnected &&
                img.dataset.createSkin === name) {
                img.src = url
            }
        }).catch(() => {})
    }
}

function invalidate() {
    cache.clear()
    refresh()
}

module.exports = { refresh, invalidate }





