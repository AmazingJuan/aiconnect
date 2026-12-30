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
  return { zoom: String(v.scale), w: Math.round(v.width), h: Math.round(v.height), top: Math.round(v.offsetTop),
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
// Where the visitor sees the box: the page starts 62 points from the left, and ends at the bottom of the 402 points.
const tapBox = async () => {
  const { box: [x, y, w, h], h: shown } = await web(STATE);
  await tapAt(62 + x + w / 3, 402 - shown + y + h / 2);
};
try {
  await d.switchContext('NATIVE_APP');
  await d.setOrientation('LANDSCAPE');
  for (const [form, round] of [1, 2, 3, 4].flatMap((n) => [['popup', n], ['panel', n]])) {
    const opener = form === 'popup' ? '.aic-fab' : '.aic-launcher';
    const label = `${form}-${round}`;
    try {
      await web(`location.href = 'http://localhost:4605/?module=${form}&round=${round}'; return 1;`);
      for (let i = 0; i < 30; i += 1) { await wait(1500); if (await web(`return location.search.endsWith('round=${round}') && !!document.querySelector('${opener}') && document.readyState === 'complete';`).catch(() => false)) break; }
      await wait(1000);
      await web(`window.__taps = []; for (const t of ['touchstart', 'click']) addEventListener(t, (e) => { const p = e.touches ? e.touches[0] : e;
        window.__taps.push(t + ' ' + e.target.tagName + '.' + String(e.target.className.baseVal ?? e.target.className).slice(0, 40) + ' ' + Math.round(p.clientX) + ',' + Math.round(p.clientY)); }, true);
        document.querySelector('${opener}').click(); return 1;`);
      await wait(2000);
      say(`${label} open`, await web(STATE));
      let opened = 0;
      for (let i = 1; i <= 4 && !opened; i += 1) { await tapBox(); if (await d.isKeyboardShown()) opened = i; }
      say(`${label} typing`, { opened, ...await web(STATE) });
      await picture(`${label}-typing`); await wait(1000); say(`${label} still typing`, await web(STATE));
      const button = await closeKeyboard(); await wait(1500);
      const closed = !await d.isKeyboardShown();
      say(`${label} closed`, { button, closed, ...await web(STATE) }); await picture(`${label}-closed`);
      const again = [];
      for (let i = 0; i < 4 && opened && closed; i += 1) {
        await tapBox(); again.push(await d.isKeyboardShown());
        say(`${label} tap ${i + 1} after closing`, { keyboard: again.at(-1), ...await web(STATE) });
        if (again.at(-1)) break;
      }
      results.push({ variant, form, round, opened, closed, again });
    } catch (error) {
      results.push({ variant, form, round, error: String(error.message).slice(0, 300) }); await picture(`${label}-error`).catch(() => {});
    }
  }
} finally {
  await d.deleteSession().catch(() => {});
  writeFileSync(`out/${variant}.json`, JSON.stringify({ results, log }, null, 1));
  console.log('RESULT', JSON.stringify(results));
}
