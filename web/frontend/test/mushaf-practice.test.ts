import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import type { Layout, Lights } from '../src/mushaf/page';

const drawn: string[] = [];
const copied: unknown[] = [];
const context = new Proxy({
  fillText: (text: string) => drawn.push(text),
  drawImage: (image: unknown) => copied.push(image),
  measureText: () => ({ width: 40 }),
}, { get: (target, key) => key in target ? target[key as keyof typeof target] : () => {} });
beforeAll(() => vi.stubGlobal('OffscreenCanvas', class {
  width = 1000; height = 1470;
  getContext() { return context; }
}));
afterAll(() => vi.unstubAllGlobals());

it('never paints hidden words, including beneath the moving cursor, and supports retraction', async () => {
  const { PageArt } = await import('../src/mushaf/page');
  const first = { k: '1:1:0', a: '1:1', text: 'first', x0: 100, x1: 140, y: 200, end: false };
  const second = { ...first, k: '1:1:1', text: 'future', x0: 142, x1: 180 };
  const lay: Layout = { page: 1, f: 50, lines: [], opening: true, head: ['', ''], number: '1', words: new Map([[first.k, first], [second.k, second]]) };
  const source = new OffscreenCanvas(1000, 1470);
  const printed = new OffscreenCanvas(1000, 1470);
  const art = new PageArt(lay, 1, source, printed);
  const lights: Lights = { visible: new Set(), said: new Set(), marks: new Set(), lits: new Set(), current: null, from: null, since: 0, glows: new Map(), hover: second.k };
  drawn.length = 0; art.draw(lights, 1); expect(drawn).toEqual([]);
  expect(copied).not.toContain(printed);
  lights.visible!.add(first.k); lights.current = first.k;
  drawn.length = 0; art.draw(lights, 100); expect(drawn).toContain('first'); expect(drawn).not.toContain('future');
  lights.visible!.clear();
  drawn.length = 0; art.draw(lights, 200); expect(drawn).toEqual([]);
  lights.visible = undefined; lights.current = null;
  drawn.length = 0; art.draw(lights, 300); expect(drawn).toContain('first'); expect(drawn).toContain('future');
});
