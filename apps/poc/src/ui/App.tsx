import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { nearestPort } from '../model/attributes';
import {
  addAnchor,
  addInteraction,
  addNode,
  alignNodeCenters,
  deleteElements,
  setEndpoint,
  setPathwayInfo,
} from '../model/commands';
import { parseGpml, serializeGpml } from '../model/gpml';
import { autoLayout } from '../model/layout';
import { canvasApi, store, useEditor } from '../store';
import { AttributeDialog } from './AttributeDialog';
import { Canvas } from './Canvas';
import { TablePanel } from './TablePanel';

const NODE_BUTTONS = ['Metabolite', 'GeneProduct', 'Pathway'];
const EDGE_BUTTONS = [
  { arrowHead: 'mim-conversion', label: 'Conversion', icon: '→' },
  { arrowHead: 'mim-catalysis', label: 'Catalysis', icon: '⊸' },
  { arrowHead: 'Arrow', label: 'Arrow', icon: '➝' },
  { arrowHead: 'mim-inhibition', label: 'Inhibition', icon: '⊣' },
];

const isEditable = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName));

/** 新しい要素を、表示中の中心付近に少しずつずらして置く */
function placement(): { x: number; y: number } {
  const c = canvasApi.center();
  const n = Object.keys(store.getState().pathway.nodes).length % 6;
  return { x: c.x + n * 14, y: c.y + n * 14 };
}

function addNodeOfType(type: string) {
  const id = store.apply((p) => addNode(p, type, placement()));
  store.select([id]);
}

/** エッジを置く。ノードが 2 つ選ばれていれば、その 2 つ（選んだ順）をつなぐ */
function addEdge(arrowHead: string) {
  store.setEdgeType(arrowHead);
  const { pathway, selection } = store.getState();
  const nodes = selection.map((id) => pathway.nodes[id]).filter(Boolean);
  const id = store.apply((p) => {
    if (nodes.length === 2) {
      const [a, b] = nodes;
      const iid = addInteraction(p, arrowHead, { x: a.centerX, y: a.centerY }, { x: b.centerX, y: b.centerY });
      setEndpoint(p, iid, 'start', { kind: 'ref', graphRef: a.graphId, ...nearestPort(a, { x: b.centerX, y: b.centerY }) });
      setEndpoint(p, iid, 'end', { kind: 'ref', graphRef: b.graphId, ...nearestPort(b, { x: a.centerX, y: a.centerY }) });
      return iid;
    }
    const c = placement();
    return addInteraction(p, arrowHead, { x: c.x - 60, y: c.y + 40 }, { x: c.x + 60, y: c.y + 40 });
  });
  store.select([id]);
}

function addAnchorToSelection() {
  const { pathway, selection } = store.getState();
  const it = selection.map((id) => pathway.interactions[id]).find(Boolean);
  if (!it) return;
  const id = store.apply((p) => addAnchor(p, it.graphId, 0.5));
  store.select([id]);
}

function alignSelection(axis: 'x' | 'y') {
  const { selection } = store.getState();
  store.apply((p) => alignNodeCenters(p, selection, axis));
}

function layoutPathway() {
  store.apply(autoLayout);
  requestAnimationFrame(() => canvasApi.fit());
}

function deleteSelection() {
  const { selection } = store.getState();
  if (selection.length) store.apply((p) => deleteElements(p, selection));
}

function saveGpml() {
  const { pathway } = store.getState();
  const blob = new Blob([serializeGpml(pathway)], { type: 'application/xml' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${(pathway.name || 'pathway').replace(/[\\/:*?"<>|]+/g, '_')}.gpml`;
  a.click();
  URL.revokeObjectURL(a.href);
}

async function openGpml(file: File) {
  try {
    store.load(parseGpml(await file.text()));
    requestAnimationFrame(() => canvasApi.fit());
  } catch (e) {
    window.alert(`Could not open the GPML file.\n${(e as Error).message}`);
  }
}

export function App() {
  const { pathway, selection, edgeType, canUndo, canRedo, dialog } = useEditor();
  const [split, setSplit] = useState(56); // キャンバス側の幅（%）
  const mainRef = useRef<HTMLElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const hasInteraction = selection.some((id) => pathway.interactions[id]);
  const canAlign = selection.filter((id) => pathway.nodes[id]).length >= 2;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isEditable(e.target) || store.getState().dialog) return;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) store.redo();
        else store.undo();
      } else if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        store.redo();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        deleteSelection();
      } else if (e.key === 'Escape') {
        store.select([]);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const startResize = (e: ReactPointerEvent) => {
    e.preventDefault();
    const move = (ev: PointerEvent) => {
      const r = mainRef.current!.getBoundingClientRect();
      setSplit(Math.min(Math.max(((ev.clientX - r.left) / r.width) * 100, 20), 80));
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  return (
    <div
      className="app"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const f = e.dataTransfer.files[0];
        if (f) openGpml(f);
      }}
    >
      <header className="toolbar">
        <strong className="brand">Pathway2Cool</strong>
        <span className="tag">PoC</span>
        <input
          className="pathway-name"
          key={`name-${pathway.name}`}
          defaultValue={pathway.name}
          title="Pathway Name"
          onBlur={(e) => {
            const v = e.target.value.trim();
            // Name は GPML の必須属性なので、空にしたら元に戻す
            if (v && v !== pathway.name) store.apply((p) => setPathwayInfo(p, { name: v }));
            else e.target.value = pathway.name;
          }}
        />

        <div className="group">
          <span className="group-label">Node</span>
          {NODE_BUTTONS.map((t) => (
            <button key={t} className={`node-btn ${t}`} onClick={() => addNodeOfType(t)}>
              ＋ {t}
            </button>
          ))}
        </div>

        <div className="group">
          <span className="group-label">Edge</span>
          {EDGE_BUTTONS.map((b) => (
            <button
              key={b.arrowHead}
              className={edgeType === b.arrowHead ? 'active' : ''}
              title={`${b.arrowHead}. Connects the two selected nodes, if any. Also sets the type of edges dragged from a port`}
              onClick={() => addEdge(b.arrowHead)}
            >
              {b.icon} {b.label}
            </button>
          ))}
          <button disabled={!hasInteraction} onClick={addAnchorToSelection} title="Add an anchor at the midpoint of the selected edge">
            ◦ Anchor
          </button>
        </div>

        <div className="group">
          <span className="group-label">Align</span>
          <button
            disabled={!canAlign}
            onClick={() => alignSelection('y')}
            title="Align vertical centers: give the selected nodes (2 or more) the same center Y, in a horizontal row"
          >
            ⇹ Middle
          </button>
          <button
            disabled={!canAlign}
            onClick={() => alignSelection('x')}
            title="Align horizontal centers: give the selected nodes (2 or more) the same center X, in a vertical column"
          >
            ⇵ Center
          </button>
        </div>

        <div className="group">
          <button disabled={selection.length === 0} onClick={deleteSelection} title="Delete">
            Delete
          </button>
          <button disabled={!canUndo} onClick={() => store.undo()} title="⌘Z">
            ↶
          </button>
          <button disabled={!canRedo} onClick={() => store.redo()} title="⇧⌘Z">
            ↷
          </button>
          <button
            disabled={Object.keys(pathway.nodes).length === 0}
            onClick={layoutPathway}
            title="Arrange the whole pathway in layers and rings. Undo restores the previous layout"
          >
            Auto layout (experimental)
          </button>
          <button onClick={() => canvasApi.fit()}>Fit</button>
        </div>

        <span className="spacer" />
        <div className="group">
          <button onClick={() => fileRef.current?.click()}>Open GPML</button>
          <button className="primary" onClick={saveGpml}>
            Save GPML
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".gpml,.xml"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) openGpml(f);
              e.target.value = '';
            }}
          />
        </div>
      </header>

      <main className="split" ref={mainRef}>
        <section className="pane" style={{ width: `${split}%` }}>
          <Canvas />
        </section>
        <div className="divider" onPointerDown={startResize} />
        <section className="pane pane-table">
          <TablePanel />
        </section>
      </main>

      {dialog && <AttributeDialog key={dialog} id={dialog} />}
    </div>
  );
}
