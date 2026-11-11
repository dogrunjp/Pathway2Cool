import { useEffect, useMemo, useRef, useState } from 'react';
import { attributeDefs, describeRef, type AttributeDef } from '../model/attributes';
import {
  addAnchor,
  addCustomKey,
  addInteraction,
  addNode,
  deleteElements,
  elementKind,
  removeCustomKey,
} from '../model/commands';
import { parseTxt } from '../model/txt';
import type { ElementKind, GraphId, Pathway } from '../model/types';
import { canvasApi, store, useEditor } from '../store';
import { AttrInput } from './AttrInput';
import { PathwayForm } from './PathwayForm';

/** 'pathway' はパスウェイ自体の属性（ルート要素）のタブ。表ではなくフォームを出す */
type Tab = ElementKind | 'pathway';

const TABS: { kind: Tab; label: string }[] = [
  { kind: 'pathway', label: 'Pathway' },
  { kind: 'node', label: 'Node' },
  { kind: 'interaction', label: 'Edge' },
  { kind: 'anchor', label: 'Anchor' },
];

/** PoC でモデル化していない要素（Shape など）の GraphId */
function rawGraphIds(p: Pathway): Set<string> {
  const ids = new Set<string>();
  for (const xmls of Object.values(p.rawXml)) {
    for (const xml of xmls) for (const m of xml.matchAll(/GraphId="([^"]+)"/g)) ids.add(m[1]);
  }
  return ids;
}

/** セルの検証（TE-07 / VL-02 の一部）。エラーなら 'error'、注意なら 'warn' */
function cellStatus(p: Pathway, raw: Set<string>, kind: ElementKind, def: AttributeDef, id: GraphId, value: string) {
  if (def.valueType === 'ref' && value) {
    const ok =
      !!p.nodes[value] ||
      !!p.anchors[value] ||
      !!p.interactions[value] ||
      Object.values(p.groups).some((g) => g.graphId === value);
    if (!ok) return raw.has(value) ? 'warn' : 'error';
  }
  if (kind === 'node' && def.key === 'xref.id' && !value && p.nodes[id]?.type === 'GeneProduct') return 'warn';
  return '';
}

export function TablePanel() {
  const { pathway: p, selection, selectionSource } = useEditor();
  const [tab, setTab] = useState<Tab>('node');
  const bodyRef = useRef<HTMLDivElement>(null);
  const textFileRef = useRef<HTMLInputElement>(null);
  const [importError, setImportError] = useState('');
  const [dragging, setDragging] = useState(false);
  const dragDepth = useRef(0);
  const openText = async (file: File) => {
    try {
      const next = parseTxt(await file.text());
      // 通常の編集と同じ履歴へ積み、読み込みも Undo できるようにする。
      store.apply((pw) => { Object.assign(pw, next); });
      store.select([], 'table');
      store.openDialog(null);
      setTab('node');
      setImportError('');
      requestAnimationFrame(() => canvasApi.fit());
    } catch (error) {
      setImportError(`Could not open txt2gpml: ${(error as Error).message}`);
    }
  };

  // キャンバスで選んだ要素の表へ切り替え、その行を見える位置へスクロールする（TE-08）
  useEffect(() => {
    if (selectionSource !== 'canvas' || selection.length === 0) return;
    const kind = elementKind(store.getState().pathway, selection[0]);
    if (kind && kind !== tab) setTab(kind);
    requestAnimationFrame(() => {
      bodyRef.current?.querySelector(`tr[data-id="${CSS.escape(selection[0])}"]`)?.scrollIntoView({ block: 'nearest' });
    });
  }, [selection, selectionSource]);

  const kind: ElementKind = tab === 'pathway' ? 'node' : tab; // パスウェイのタブでは表を出さない
  const { builtin, custom } = attributeDefs(p, kind);
  const defs = [...builtin, ...custom];
  const ids = Object.keys(kind === 'node' ? p.nodes : kind === 'interaction' ? p.interactions : p.anchors);
  const raw = useMemo(() => rawGraphIds(p), [p.rawXml]);
  const selected = new Set(selection);
  const counts: Partial<Record<Tab, number>> = {
    node: Object.keys(p.nodes).length,
    interaction: Object.keys(p.interactions).length,
    anchor: Object.keys(p.anchors).length,
  };

  const hostInteraction =
    selection.map((id) => p.interactions[id]?.graphId ?? p.anchors[id]?.interactionId).find(Boolean) ??
    Object.keys(p.interactions)[0];

  const addRow = () => {
    const c = canvasApi.center();
    const id = store.apply((pw) => {
      if (kind === 'node') return addNode(pw, 'Metabolite', c);
      if (kind === 'interaction') return addInteraction(pw, 'mim-conversion', { x: c.x - 60, y: c.y }, { x: c.x + 60, y: c.y });
      return hostInteraction ? addAnchor(pw, hostInteraction, 0.5) : undefined;
    });
    if (id) store.select([id], 'table');
  };

  const addColumn = () => {
    if (kind === 'anchor') return;
    const key = window.prompt('Custom attribute key (GPML <Attribute Key>)');
    if (key?.trim()) store.apply((pw) => addCustomKey(pw, kind, key));
  };

  const removeColumn = (key: string) => {
    if (kind === 'anchor') return;
    if (window.confirm(`Remove the custom attribute "${key}" from all elements?`)) {
      store.apply((pw) => removeCustomKey(pw, kind, key));
    }
  };

  return (
    <div className="table-panel"
      onDragEnter={(e) => {
        if (!Array.from(e.dataTransfer.types).includes('Files')) return;
        e.preventDefault(); e.stopPropagation(); dragDepth.current++; setDragging(true);
      }}
      onDragLeave={(e) => {
        e.stopPropagation();
        if (--dragDepth.current <= 0) { dragDepth.current = 0; setDragging(false); }
      }}
      onDragOver={(e) => {
        e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'copy';
      }}
      onDrop={(e) => {
        dragDepth.current = 0; setDragging(false);
        const file = e.dataTransfer.files[0];
        if (file && /\.(gpml|xml)$/i.test(file.name)) return; // 既存の GPML 読み込みへ渡す
        e.preventDefault(); e.stopPropagation();
        if (file) void openText(file);
      }}
    >
      <div className="text-import">
        <button onClick={() => textFileRef.current?.click()}>Open txt2gpml</button>
        <span>{dragging ? 'Drop to open txt2gpml' : 'Drop a txt2gpml text file here to open it'}</span>
        <input ref={textFileRef} type="file" accept=".txt,.tsv,.csv,text/plain,text/tab-separated-values,text/csv" hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void openText(file);
            e.target.value = '';
          }} />
      </div>
      {importError && <p role="alert" className="text-import-error">{importError}</p>}
      <div className="tabs">
        {TABS.map((t) => (
          <button key={t.kind} className={t.kind === tab ? 'active' : ''} onClick={() => setTab(t.kind)}>
            {t.label} {counts[t.kind] !== undefined && <span className="count">{counts[t.kind]}</span>}
          </button>
        ))}
        <span className="spacer" />
        {tab !== 'pathway' && (
          <>
            <button onClick={addRow} disabled={tab === 'anchor' && !hostInteraction} title={tab === 'anchor' ? 'Add an anchor at the midpoint of the selected edge (or the first edge)' : undefined}>
              ＋ Add row
            </button>
            {tab !== 'anchor' && <button onClick={addColumn}>＋ Add attribute column</button>}
          </>
        )}
      </div>

      {tab === 'pathway' ? (
        <PathwayForm />
      ) : (
        <div className="table-body" ref={bodyRef}>
          <table>
            <thead>
              <tr>
                <th className="col-del" />
                {defs.map((d) => (
                  <th key={d.key} style={{ minWidth: d.width }} className={d.key.startsWith('attr:') ? 'custom' : ''}>
                    {d.key.startsWith('attr:') ? (
                      <>
                        <span title="Custom attribute (GPML <Attribute>)">attr:{d.label}</span>
                        <button className="mini" onClick={() => removeColumn(d.label)} title="Delete this column">
                          ×
                        </button>
                      </>
                    ) : (
                      d.label
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ids.map((id) => (
                <tr
                  key={id}
                  data-id={id}
                  className={selected.has(id) ? 'selected' : ''}
                  onPointerDown={() => {
                    if (!selected.has(id) || selection.length !== 1) store.select([id], 'table');
                  }}
                  onDoubleClick={(e) => {
                    if ((e.target as HTMLElement).closest('input,select')) return;
                    store.openDialog(id);
                  }}
                >
                  <td className="col-del">
                    <button
                      className="mini"
                      title="Delete"
                      onClick={() => store.apply((pw) => deleteElements(pw, [id]))}
                    >
                      ×
                    </button>
                  </td>
                  {defs.map((d) => {
                    const value = d.get(p, id);
                    const status = cellStatus(p, raw, kind, d, id, value);
                    return (
                      <td
                        key={d.key}
                        className={status}
                        title={d.valueType === 'ref' && value ? describeRef(p, value) : undefined}
                      >
                        <AttrInput
                          def={d}
                          p={p}
                          id={id}
                          value={value}
                          mode="cell"
                          listId={d.valueType === 'ref' || d.suggest ? `dl-${tab}-${d.key}` : undefined}
                          onCommit={(v) => store.apply((pw) => d.set?.(pw, id, v))}
                        />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          {ids.length === 0 && <p className="empty">No rows yet.</p>}
          {defs
            .filter((d) => d.valueType === 'ref' || d.suggest)
            .map((d) => (
              <datalist key={d.key} id={`dl-${tab}-${d.key}`}>
                {(d.options?.(p, '') ?? [])
                  .filter((o) => o.value !== '')
                  .map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
              </datalist>
            ))}
        </div>
      )}
    </div>
  );
}
