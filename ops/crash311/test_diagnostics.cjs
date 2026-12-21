const {details,eventsFromLog}=require('../../app/assets/js/crash-diagnostics')
const assert=require('node:assert/strict')
const at=new Date(2026,11,21,0,0,10).getTime()
const text='Graphics Device: AMD Radeon RX 6800\nGraphics Backend: Vulkan\nGraphics Drivers: 1.4.315 AMD proprietary driver 25.10.30.02 (AMD proprietary shader compiler)\nCreateDiagnostics2 '+at+' xaero overworld,438,72,-721 201 5 6011\n'
const raw=[
    '[23:59:39] [main/ERROR]: out of range',
    '[23:59:40] [main/WARN]: TextureUploader user=PRIVATE',
    '[00:00:00] [Render thread/ERROR]: [CHAT] PRIVATE 10.0.0.1',
    '[00:00:04] [Render thread/WARN]: Timeout whilst waiting for submit completion; checking again!',
    '[00:00:04] [Render thread/WARN]: Timeout whilst waiting for submit completion',
    '[00:00:05] [main/ERROR]: Unexpected failure C:\\Users\\PRIVATE\\',
    'Caused by: java.lang.Exception: PRIVATE',
    '[00:00:09] [main/FATAL]: VK_ERROR_DEVICE_LOST PRIVATE',
    '[00:00:11] [main/ERROR]: future'
].join('\n')
const result=details(text,raw,at,at-50000)
assert.deepEqual(result.events,[[30,'WARN','texture',1],[6,'WARN','vk_wait',2],[5,'ERROR','exception',1],[1,'FATAL','gpu_lost',1]])
assert.deepEqual(result.position,['overworld',438,72,-721])
assert.deepEqual(result.frames,[201,5,6011])
assert.equal(result.gpu,'AMD Radeon RX 6800')
assert.equal(result.driver,'25.10.30.02')
assert.equal(result.screen,'xaero')
assert(!/PRIVATE|10\.0\.0\.1|C:\\|user=/.test(JSON.stringify(result)))
assert.equal(details(text.replace('overworld,438,72,-721','-'),'',at,at-50000).position,null)
assert.equal(details('Graphics Device: personal text\nGraphics Drivers: private\n','',at,at-30000).gpu,null)
assert.equal(eventsFromLog('',at,0).logState,'missing')
assert.equal(eventsFromLog('[23:59:00] [main/ERROR]: bad',at,0).logState,'no_window')
assert.equal(eventsFromLog('[00:00:05] [main/INFO]: normal',at,0).logState,'ok')
console.log('Diagnostics privacy, position, frame and 30-second boundaries passed')

