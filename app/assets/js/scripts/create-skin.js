(() => {
    const { SkinViewer, IdleAnimation, WalkingAnimation, RunningAnimation } = require(require("path").join(__dirname, "assets/js/skinview3d-bundle.cjs"));

    const skinIPC = require('electron').ipcRenderer;

    const { resolveSkin } = require('./assets/js/create-skin-client');

    const API = 'https://sch8402.duckdns.org/create-api';
    const el = id => document.getElementById(id);

    let viewer = null;
    let selectedPNG = null;
    let previewURL = null;
    let player = null;
    let busy = false;

    function status(message) {
        el('csStatus').textContent = message;
    }

    async function request(route, method = 'GET', body = null, token = null) {
        const headers = {};

        if (token) {
            headers.Authorization = 'Bearer ' + token;
        }

        if (body !== null) {
            headers['Content-Type'] = 'application/json';
        }

        const response = await fetch(API + route, {
            method,
            headers,
            body: body === null ? undefined : JSON.stringify(body),
            signal: AbortSignal.timeout(15000),
            redirect: 'error'
        });

        if (response.status === 404 && method === 'GET') {
            return null;
        }

        if (response.status === 401) {
            throw new Error('스킨 관리 토큰이 올바르지 않습니다.');
        }

        if (response.status === 429) {
            throw new Error('10초 후 다시 시도하세요.');
        }

        if (!response.ok) {
            throw new Error('API 오류: ' + response.status);
        }

        return response.json();
    }

    function token() {
        const value = el('csToken').value.trim();

        if (!/^[A-Za-z0-9_-]{43}$/.test(value)) {
            throw new Error('스킨 관리 토큰을 입력하세요.');
        }

        return value;
    }

    function createViewer() {
        if (viewer) return;

        viewer = new SkinViewer({
            canvas: el('csCanvas'),
            width: 300,
            height: 360
        });

        viewer.zoom = 0.9;
        viewer.fov = 50;
        viewer.animation = new IdleAnimation();
        viewer.autoRotate = false;
        viewer.controls.enableRotate = true;
        viewer.controls.enableZoom = true;
        viewer.controls.enablePan = false;
    }

    async function preview(blob, model) {
        createViewer();

        if (previewURL) {
            window.URL.revokeObjectURL(previewURL);
        }

        previewURL = window.URL.createObjectURL(blob);

        await viewer.loadSkin(previewURL, {
            model: model === 'slim' ? 'slim' : 'default'
        });
    }

    async function selectFile(file) {
        if (!file) return;

        if (file.size > 256 * 1024) {
            throw new Error('256KiB 이하의 PNG만 사용할 수 있습니다.');
        }

        const bytes = new Uint8Array(await file.arrayBuffer());
        const signature = [137, 80, 78, 71, 13, 10, 26, 10];

        if (!signature.every((v, i) => bytes[i] === v)) {
            throw new Error('PNG 파일만 사용할 수 있습니다.');
        }

        const bitmap = await createImageBitmap(file);

        const valid = bitmap.width === 64 &&
            (bitmap.height === 64 || bitmap.height === 32);

        bitmap.close();

        if (!valid) {
            throw new Error('64×64 또는 64×32 스킨만 사용할 수 있습니다.');
        }

        await preview(file, el('csModel').value);
        selectedPNG = file;

        status('스킨 선택 완료. 적용 버튼을 누르세요.');
    }

    async function downloadSkin(hash) {
        if (!/^[a-f0-9]{64}$/.test(hash)) {
            throw new Error('잘못된 스킨 정보입니다.');
        }

        const response = await fetch(
            API + '/v1/textures/' + hash + '.png',
            {
                signal: AbortSignal.timeout(15000),
                redirect: 'error'
            }
        );

        if (!response.ok) {
            throw new Error('스킨 다운로드 실패');
        }

        return response.blob();
    }

    async function loadCurrent() {
        const current = await resolveSkin(player);

        selectedPNG = null;

        if (!current?.skin) {
            if (viewer) {
                viewer.resetSkin();
                viewer.resetCape();
            }

            status('등록된 스킨이 없습니다.');
            return;
        }

        el('csModel').value = current.model;

        selectedPNG = new Blob(
            [current.skin],
            { type: 'image/png' }
        );

        await preview(selectedPNG, current.model);

        if (current.cape) {
            await viewer.loadCape(
                'data:image/png;base64,' +
                current.cape.toString('base64')
            );
        } else {
            viewer.resetCape();
        }

        status(current.source === 'custom'
            ? '현재 등록된 커스텀 스킨입니다.'
            : '현재 정품 계정 스킨입니다.');
    }
    async function run(action) {
        if (busy) return;

        busy = true;

        try {
            await action();
        } catch (error) {
            status(error.message);
        } finally {
            busy = false;
        }
    }

    function bind() {
        el('csNameMC').addEventListener('click', () => run(async () => {
            const png = await skinIPC.invoke('create-skin:namemc');

            if (!png) return;

            const file = new File(
                [Buffer.from(png, 'base64')],
                'namemc-skin.png',
                { type: 'image/png' }
            );

            await selectFile(file);
        }));

        el('createSkinButton').addEventListener('click', () => run(async () => {
            player = el('user_text').dataset.accountName?.trim() || '';

            if (!/^[A-Za-z0-9_]{1,16}$/.test(player)) {
                throw new Error('캐릭터 계정을 먼저 선택하세요.');
            }

            selectedPNG = null;
            el('csPlayer').textContent = player;
            el('csToken').value = '';
            el('csFile').value = '';

            el('createSkinDialog').showModal();

            createViewer();
            const available = await skinIPC.invoke(
                'create-skin:storage-available'
            );

            el('csRemember').disabled = !available;

            if (available) {
                const saved = await skinIPC.invoke(
                    'create-skin:load-token', player
                );

                el('csToken').value = saved || '';
                el('csRemember').checked = Boolean(saved);
            }

            await loadCurrent();
        }));

        el('csClose').addEventListener('click', () => {
            el('createSkinDialog').close();
        });

        el('createSkinDialog').addEventListener('close', () => {
            if (viewer) {
                viewer.dispose();
                viewer = null;
            }

            if (previewURL) {
                window.URL.revokeObjectURL(previewURL);
                previewURL = null;
            }

            selectedPNG = null;
            el('csToken').value = '';
        });

        el('csFile').addEventListener('change', event => {
            run(() => selectFile(event.target.files[0]));
        });

        el('csDropZone').addEventListener('dragover', event => {
            event.preventDefault();
            el('csDropZone').classList.add('cs-dragging');
        });

        el('csDropZone').addEventListener('dragleave', () => {
            el('csDropZone').classList.remove('cs-dragging');
        });

        el('csDropZone').addEventListener('drop', event => {
            event.preventDefault();
            el('csDropZone').classList.remove('cs-dragging');

            run(() => selectFile(event.dataTransfer.files[0]));
        });

        el('csModel').addEventListener('change', () => run(async () => {
            if (selectedPNG) {
                await preview(selectedPNG, el('csModel').value);
            }
        }));

        el('csIdle').addEventListener('click', () => {
            if (viewer) viewer.animation = new IdleAnimation();
        });

        el('csWalk').addEventListener('click', () => {
            if (viewer) viewer.animation = new WalkingAnimation();
        });

        el('csRun').addEventListener('click', () => {
            if (viewer) viewer.animation = new RunningAnimation();
        });

        el('csApply').addEventListener('click', () => run(async () => {
            if (!selectedPNG) {
                throw new Error('스킨 파일을 먼저 선택하세요.');
            }

            const png = Buffer.from(
                await selectedPNG.arrayBuffer()
            ).toString('base64');

            await request(
                '/v1/skins/' + player,
                'PUT',
                {
                    model: el('csModel').value,
                    png
                },
                token()
            );

            if (el('csRemember').checked &&
                !el('csRemember').disabled) {

                await skinIPC.invoke(
                    'create-skin:save-token', player, token()
                );
            } else {
                await skinIPC.invoke(
                    'create-skin:forget-token', player
                );
            }

            status('스킨 적용 완료. 게임에는 최대 30초 후 반영됩니다.');
        }));

        el('csReset').addEventListener('click', () => run(async () => {
            if (!confirm('커스텀 스킨을 초기화하시겠습니까?')) return;

            await request(
                '/v1/skins/' + player,
                'DELETE',
                null,
                token()
            );

            selectedPNG = null;
            el('csFile').value = '';

            if (viewer) {
                viewer.resetSkin();
            }

            await loadCurrent();
            status('초기화 완료. 게임에서 정품 스킨으로 복원됩니다.');
        }));

        // 암호화 저장 기능을 구현하기 전까지 비활성화
        el('csRemember').checked = false;
        el('csRemember').disabled = true;

        el('csRemember').addEventListener('change', () => run(async () => {
            if (!el('csRemember').checked && player) {
                await skinIPC.invoke(
                    'create-skin:forget-token', player
                );
            }
        }));
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', bind);
    } else {
        bind();
    }
})();





window.addEventListener('create-skin-updated', () => {
    require('./assets/js/create-skin-portrait').invalidate()
})


