import test from 'node:test';
import assert from 'node:assert/strict';

function useGlobal(t, key, value) {
 const previous = Object.getOwnPropertyDescriptor(globalThis, key);
 Object.defineProperty(globalThis, key, {configurable:true, value});
 t.after(() => previous ? Object.defineProperty(globalThis, key, previous) : delete globalThis[key]);
}

test('APK sends answer and milestone effects to the native haptics bridge', async t => {
 const nativeCalls = [];
 const browserCalls = [];
 useGlobal(t, 'NoCapVocabAndroid', {rewardHaptic: milestone => nativeCalls.push(milestone)});
 useGlobal(t, 'navigator', {vibrate: pattern => browserCalls.push(pattern)});
 const {rewardHaptic} = await import('../public/platform.js?apk-haptics');
 rewardHaptic(false);
 rewardHaptic(true);
 assert.deepEqual(nativeCalls, [false, true]);
 assert.deepEqual(browserCalls, []);
});

test('web app preserves the browser vibration patterns', async t => {
 const browserCalls = [];
 useGlobal(t, 'NoCapVocabAndroid', undefined);
 useGlobal(t, 'navigator', {vibrate: pattern => browserCalls.push(pattern)});
 const {rewardHaptic} = await import('../public/platform.js?web-haptics');
 rewardHaptic(false);
 rewardHaptic(true);
 assert.deepEqual(browserCalls, [[18, 25, 30], [30, 35, 50, 45, 25]]);
});
