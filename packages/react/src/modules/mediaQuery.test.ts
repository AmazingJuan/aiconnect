import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { COVERS_SCREEN, mediaQueryStore } from './mediaQuery.ts';

// A screen whose size the test turns, as a resize or a rotation does, and that answers COVERS_SCREEN the
// way a browser does: up to 640 pixels wide, or a touch screen up to 960 wide and 480 tall.
function screen(width: number, height = 900, coarse = true) {
  const listeners = new Set<() => void>();
  const state = { width, height };
  const matchMedia = (query: string) => {
    assert.equal(query, COVERS_SCREEN);
    return {
      get matches() {
        return state.width <= 640 || (state.width <= 960 && state.height <= 480 && coarse);
      },
      addEventListener: (_type: string, listener: () => void) => void listeners.add(listener),
      removeEventListener: (_type: string, listener: () => void) => void listeners.delete(listener),
    };
  };
  const turn = (next: number, nextHeight = state.height) => {
    state.width = next;
    state.height = nextHeight;
    listeners.forEach((listener) => listener());
  };
  return { matchMedia: matchMedia as never, turn, listeners };
}

test('the panel covers a phone up to 640 pixels and leaves a wider screen usable', () => {
  assert.equal(mediaQueryStore(screen(360).matchMedia, COVERS_SCREEN).getSnapshot(), true);
  assert.equal(mediaQueryStore(screen(640).matchMedia, COVERS_SCREEN).getSnapshot(), true);
  assert.equal(mediaQueryStore(screen(820).matchMedia, COVERS_SCREEN).getSnapshot(), false);
});

test('the panel covers a phone held sideways, and not a short window on a computer or a tablet', () => {
  const covers = (width: number, height: number, coarse: boolean) =>
    mediaQueryStore(screen(width, height, coarse).matchMedia, COVERS_SCREEN).getSnapshot();
  assert.equal(covers(874, 338, true), true);
  assert.equal(covers(874, 292, true), true);
  assert.equal(covers(960, 480, true), true);
  assert.equal(covers(874, 338, false), false);
  assert.equal(covers(1024, 480, true), false);
  assert.equal(covers(874, 600, true), false);
});

test('forms.css holds the whole screen on the same condition as COVERS_SCREEN', () => {
  const css = readFileSync(new URL('./styles/forms.css', import.meta.url), 'utf8');
  assert.ok(css.includes(`@media ${COVERS_SCREEN} {`));
});

test('a rotation reaches the module, which stops listening once it unsubscribes', () => {
  const phone = screen(360);
  const store = mediaQueryStore(phone.matchMedia, COVERS_SCREEN);
  const seen: boolean[] = [];
  const unsubscribe = store.subscribe(() => seen.push(store.getSnapshot()));
  phone.turn(780, 900);
  phone.turn(360, 900);
  assert.deepEqual(seen, [false, true]);
  unsubscribe();
  assert.equal(phone.listeners.size, 0);
});
