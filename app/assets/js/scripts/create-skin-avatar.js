(() => {
    const { resolveSkin } = require('./assets/js/create-skin-client');

    let generation = 0;
    let lastName = '';
    let nextRefresh = 0;

    async function refresh(force = false) {
        const name = document.getElementById('user_text')
            ?.dataset.accountName?.trim();

        const picture = document.getElementById('guildPlayerFace');

        if (!picture || !/^[A-Za-z0-9_]{1,16}$/.test(name || '')) {
            generation++;
            lastName = '';
            return;
        }

        if (!force && name === lastName && Date.now() < nextRefresh) {
            return;
        }

        lastName = name;
        nextRefresh = Date.now() + 30000;

        const currentGeneration = ++generation;

        try {
            const result = await resolveSkin(name);

            if (!result?.skin) return;

            const bitmap = await createImageBitmap(
                new Blob([result.skin], { type: 'image/png' })
            );

            const canvas = document.createElement('canvas');

            canvas.width = 48;
            canvas.height = 48;

            const ctx = canvas.getContext('2d');

            ctx.imageSmoothingEnabled = false;

            ctx.drawImage(bitmap, 8, 8, 8, 8, 0, 0, 48, 48);
            ctx.drawImage(bitmap, 40, 8, 8, 8, 0, 0, 48, 48);

            bitmap.close();

            if (currentGeneration === generation &&
                document.getElementById('user_text')
                    ?.dataset.accountName?.trim() === name) {

                picture.src = canvas.toDataURL('image/png');
            }
        } catch (_) {
            // Preserve existing avatar on network failure.
        }
    }

    function initialize() {
        refresh();

        setInterval(refresh, 3000);

        document.addEventListener('create-skin-updated', () => {
            refresh(true);
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initialize);
    } else {
        initialize();
    }
})();
