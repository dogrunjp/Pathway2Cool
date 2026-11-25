import { readFileSync } from 'node:fs';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { parseGpml, serializeGpml } from '../model/gpml';
import { emptyPathway } from '../model/types';
import { canvasApi, store } from '../store';
import { App } from './App';

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
beforeEach(async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  store.load(emptyPathway());
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  vi.spyOn(canvasApi, 'fit').mockImplementation(() => {});
  await act(async () => root.render(<App />));
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.restoreAllMocks(); });

it('disables Auto layout for an empty pathway', () => {
  const button = [...host.querySelectorAll('button')].find((b) => b.textContent?.includes('Auto layout'))!;
  expect(button.disabled).toBe(true);
});

it('lays out opened GPML, updates the table, and restores the whole model with one Undo / Redo', async () => {
  const text = readFileSync('src/model/fixtures/layout-ring.gpml', 'utf8');
  const event = new Event('drop', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'dataTransfer', { value: { files: [{ name: 'layout-ring.gpml', text: async () => text }] } });
  await act(async () => host.querySelector('.pane')!.dispatchEvent(event));
  const before = store.getState().pathway;
  const button = [...host.querySelectorAll('button')].find((b) => b.textContent?.includes('Auto layout'))!;
  await act(async () => button.click());
  const after = store.getState().pathway;
  expect(after.nodes.a.centerX).not.toBe(before.nodes.a.centerX);
  expect(after.nodes.a.centerY).not.toBe(before.nodes.a.centerY);
  const row = host.querySelector('.table-body tr[data-id="a"]');
  expect(row?.querySelector('input[value="A"]')).not.toBeNull();
  expect(row?.querySelector(`input[value="${after.nodes.a.centerX}"]`)).not.toBeNull();
  expect(row?.querySelector(`input[value="${after.nodes.a.centerY}"]`)).not.toBeNull();
  expect(parseGpml(serializeGpml(after)).nodes).toEqual(after.nodes);
  await act(async () => store.undo()); expect(store.getState().pathway).toEqual(before);
  await act(async () => store.redo()); expect(store.getState().pathway).toEqual(after);
});
