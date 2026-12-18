function parseFabricMetadata(text) {
    let insideString = false
    let escaped = false
    let result = ''

    for (const ch of text.replace(/^\uFEFF/, '')) {
        if (escaped) {
            result += ch
            escaped = false
            continue
        }

        if (insideString && ch === '\\') {
            result += ch
            escaped = true
            continue
        }

        if (ch === '"') {
            insideString = !insideString
            result += ch
            continue
        }

        if (insideString && ch.charCodeAt(0) < 32) {
            result += JSON.stringify(ch).slice(1, -1)
        } else {
            result += ch
        }
    }

    return JSON.parse(result)
}

module.exports = { parseFabricMetadata }
