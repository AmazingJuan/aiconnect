// Temporary check in the iPhone simulator: does a tap on the question box open the keyboard again after closing it?
import { remote } from 'webdriverio';
import { mkdirSync, writeFileSync } from 'node:fs';

const [variant] = process.argv.slice(2);
mkdirSync('out', { recursive: true });
const log = [];
const say = (step, data) => { log.push({ step, ...data }); console.log(step, JSON.stringify(data)); };
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

const d = await remote({
  hostname: '127.0.0.1', port: 4723, logLevel: 'warn', connectionRetryTimeout: 600_000, connectionRetryCount: 0,
  capabilities: {
    platformName: 'iOS', browserName: 'Safari', 'appium:automationName': 'XCUITest',
    'appium:deviceName': 'iPhone 17', 'appium:platformVersion': process.env.IOS, 'appium:udid': process.env.UDID,
    'appium:orientation': 'LANDSCAPE', 'appium:connectHardwareKeyboard': false,
    'appium:forceSimulatorSoftwareKeyboardPresence': true, 'appium:wdaLaunchTimeout': 480_000,
    'appium:simulatorStartupTimeout': 300_000, 'appium:webviewConnectTimeout': 60_000,
    'appium:newCommandTimeout': 300, 'appium:nativeWebTap': true,
  },
});
let shot = 0;
const picture = async (name) => writeFileSync(`out/${variant}-${String(shot += 1).padStart(2, '0')}-${name}.png`,
  Buffer.from(await d.takeScreenshot(), 'base64'));
const web = async (code) => {
  const all = await d.getContexts();
  const id = all.map((c) => c.id ?? c).filter((c) => String(c).startsWith('WEBVIEW')).at(-1);
  await d.switchContext(id);
  try { return await d.execute(code); } finally { await d.switchContext('NATIVE_APP'); }
};
const STATE = `const v = visualViewport, b = document.querySelector('.aic-field-input'), r = b && b.getBoundingClientRect();
  const taps = window.__taps || []; window.__taps = [];
  return { scale: +v.scale.toFixed(3), w: Math.round(v.width), h: Math.round(v.height), top: Math.round(v.offsetTop),
    left: Math.round(v.offsetLeft), pageTop: Math.round(v.pageTop), scrollY: Math.round(scrollY), scrollX: Math.round(scrollX),
    client: document.documentElement.clientWidth, scrollW: document.documentElement.scrollWidth,
    box: r && [r.x, r.y, r.width, r.height].map(Math.round), focused: document.activeElement === b, taps };`;
const tapAt = async (x, y) => {
  await d.performActions([{ type: 'pointer', id: 'f', parameters: { pointerType: 'touch' }, actions: [
    { type: 'pointerMove', duration: 0, x: Math.round(x), y: Math.round(y) }, { type: 'pointerDown', button: 0 },
    { type: 'pause', duration: 80 }, { type: 'pointerUp', button: 0 }] }]);
  await d.releaseActions();
  await wait(1800);
};
const rectOf = async (el) => d.getElementRect(await el.elementId);
const boxRect = async () => {
  const el = await d.$('-ios predicate string:(type == "XCUIElementTypeTextView" OR type == "XCUIElementTypeTextField") AND label CONTAINS "Ask a question"');
  return (await el.isExisting()) ? rectOf(el) : null;
};
const closeKeyboard = async () => {
  for (const name of ['Done', 'selected', 'checkmark', 'Close Keyboard', 'Hide keyboard']) {
    const el = await d.$(`-ios predicate string:type == "XCUIElementTypeButton" AND (name ==[c] "${name}" OR label ==[c] "${name}")`);
    if (await el.isExisting()) { const r = await rectOf(el); await tapAt(r.x + r.width / 2, r.y + r.height / 2); return name; }
  }
  writeFileSync(`out/${variant}-source.xml`, await d.getPageSource());
  return null;
};

const results = [];
try {
  await d.switchContext('NATIVE_APP');
  await d.setOrientation('LANDSCAPE');
  for (const form of ['popup', 'panel']) {
    try {
      await web(`location.href = 'http://localhost:4605/?module=${form}'; return 1;`);
      await wait(7000);
      await web(`window.__taps = []; for (const t of ['touchstart', 'click']) addEventListener(t, (e) => { const p = e.touches ? e.touches[0] : e;
        window.__taps.push(t + ' ' + e.target.tagName + '.' + String(e.target.className.baseVal ?? e.target.className).slice(0, 40) + ' ' + Math.round(p.clientX) + ',' + Math.round(p.clientY)); }, true); return 1;`);
      say(`${form} loaded`, await web(STATE));
      await web(`document.querySelector('${form === 'popup' ? '.aic-fab' : '.aic-launcher'}').click(); return 1;`);
      await wait(2500);
      say(`${form} open`, await web(STATE)); await picture(`${form}-open`);
      let r = await boxRect(); say(`${form} box on screen`, { r });
      await tapAt(r.x + r.width / 3, r.y + r.height / 2);
      const first = await d.isKeyboardShown();
      say(`${form} first tap`, { keyboard: first, ...await web(STATE) }); await picture(`${form}-typing`);
      const button = await closeKeyboard(); await wait(1500);
      const closed = !await d.isKeyboardShown();
      say(`${form} closed`, { button, closed, ...await web(STATE) }); await picture(`${form}-closed`);
      const again = [];
      for (let i = 0; i < 5 && closed; i += 1) {
        r = await boxRect(); await tapAt(r.x + r.width / 3, r.y + r.height / 2);
        const keyboard = await d.isKeyboardShown(); again.push(keyboard);
        say(`${form} tap ${i + 1} after closing`, { keyboard, r, ...await web(STATE) });
        if (keyboard) break;
      }
      await picture(`${form}-after`);
      results.push({ variant, form, first, closed, again });
    } catch (error) {
      results.push({ variant, form, error: String(error.message).slice(0, 400) }); await picture(`${form}-error`).catch(() => {});
      writeFileSync(`out/${variant}-${form}-source.xml`, await d.getPageSource().catch(() => ''));
    }
  }
} finally {
  await d.deleteSession().catch(() => {});
  writeFileSync(`out/${variant}.json`, JSON.stringify({ results, log }, null, 1));
  console.log('RESULT', JSON.stringify(results));
}
