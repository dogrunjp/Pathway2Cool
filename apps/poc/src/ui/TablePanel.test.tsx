import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { App } from './App';
import { store, canvasApi } from '../store';

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
beforeEach(async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  vi.spyOn(canvasApi, 'fit').mockImplementation(() => {});
  await act(async () => root.render(<App />));
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.restoreAllMocks(); });

async function drop(selector: string, text: string) {
  const event = new Event('drop', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'dataTransfer', { value: { files: [{ name: text.startsWith('<') ? 'pathway.gpml' : 'pathway.txt', text: async () => text }] } });
  await act(async () => { host.querySelector(selector)!.dispatchEvent(event); });
}

it('imports text dropped on the table, updates both views, and supports Undo', async () => {
  const previous = store.getState().pathway;
  const alert = vi.spyOn(window, 'alert').mockImplementation(() => {});
  await drop('.table-panel', '# nodes\nLabel,GraphId\nDropped metabolite,n1');
  expect(host.textContent).toContain('Dropped metabolite');
  expect(host.querySelector('.table-body input[value="Dropped metabolite"]')).not.toBeNull();
  expect(Object.keys(store.getState().pathway.nodes)).toEqual(['n1']);
  expect(alert).not.toHaveBeenCalled(); // GPML 用の親ハンドラへ伝播しない
  await act(async () => store.undo());
  expect(store.getState().pathway).toEqual(previous);
});

it('keeps the current pathway after an invalid text drop', async () => {
  const previous = store.getState().pathway;
  await drop('.table-panel', 'invalid text');
  expect(host.querySelector('[role="alert"]')?.textContent).toContain('Could not open txt2gpml');
  expect(store.getState().pathway).toBe(previous);
});

it('continues to open GPML dropped on the canvas', async () => {
  await drop('.pane', '<Pathway xmlns="http://pathvisio.org/GPML/2013a" Name="GPML drop"><Graphics BoardWidth="800" BoardHeight="600"/></Pathway>');
  expect(store.getState().pathway.name).toBe('GPML drop');
});

it('continues to open GPML dropped on the table', async () => {
  await drop('.table-panel', '<Pathway xmlns="http://pathvisio.org/GPML/2013a" Name="GPML table drop"><Graphics BoardWidth="800" BoardHeight="600"/></Pathway>');
  expect(store.getState().pathway.name).toBe('GPML table drop');
});
