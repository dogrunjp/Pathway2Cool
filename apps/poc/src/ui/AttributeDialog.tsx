import { useEffect, useState } from 'react';
import { attributeDefs } from '../model/attributes';
import { elementKind, setCustomAttribute } from '../model/commands';
import type { GraphId } from '../model/types';
import { store, useEditor } from '../store';
import { AttrInput } from './AttrInput';

const KIND_LABEL = { node: 'Node (DataNode)', interaction: 'Edge (Interaction)', anchor: 'Anchor' };

/** ダブルクリックで開く属性ダイアログ。項目はテーブルの列と同じ属性定義から作る */
export function AttributeDialog({ id }: { id: GraphId }) {
  const { pathway: p } = useEditor();
  const kind = elementKind(p, id);
  const builtin = kind ? attributeDefs(p, kind).builtin : [];
  const element = kind === 'node' ? p.nodes[id] : kind === 'interaction' ? p.interactions[id] : undefined;

  const [initial] = useState(() => Object.fromEntries(builtin.map((d) => [d.key, d.get(p, id)])));
  const [values, setValues] = useState(initial);
  const [customs, setCustoms] = useState(() =>
    kind === 'node' || kind === 'interaction'
      ? p.customKeys[kind].map((key) => ({ key, value: element?.attributes[key] ?? '', isNew: false }))
      : [],
  );

  const close = () => store.openDialog(null);

  const apply = () => {
    store.apply((pw) => {
      // 変わった項目だけを適用する（端点の GraphRef を変えたときに、自動で選んだ接続点を上書きしないため）
      for (const d of builtin) {
        if (d.set && values[d.key] !== initial[d.key]) d.set(pw, id, values[d.key]);
      }
      if (kind === 'node' || kind === 'interaction') {
        const el = kind === 'node' ? pw.nodes[id] : pw.interactions[id];
        const keep = new Set(customs.map((c) => c.key.trim()));
        for (const key of Object.keys(el?.attributes ?? {})) {
          if (!keep.has(key)) setCustomAttribute(pw, kind, id, key, '');
        }
        for (const c of customs) {
          if (c.key.trim()) setCustomAttribute(pw, kind, id, c.key.trim(), c.value);
        }
      }
    });
    close();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) apply();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!kind) return null;

  return (
    <div className="dialog-backdrop" onPointerDown={close}>
      <div className="dialog" onPointerDown={(e) => e.stopPropagation()}>
        <header>
          <h2>
            {KIND_LABEL[kind]} <code>{id}</code>
          </h2>
          <button className="mini" onClick={close}>
            ×
          </button>
        </header>

        <div className="dialog-body">
          <section>
            <h3>Basic attributes</h3>
            <div className="form-grid">
              {builtin.map((d) => (
                <label key={d.key}>
                  <span>{d.label}</span>
                  <AttrInput
                    def={d}
                    p={p}
                    id={id}
                    mode="form"
                    value={values[d.key]}
                    listId={d.suggest ? `dlg-${d.key}` : undefined}
                    onCommit={(v) => setValues((s) => ({ ...s, [d.key]: v }))}
                  />
                  {d.suggest && (
                    <datalist id={`dlg-${d.key}`}>
                      {d.options?.(p, id).map((o) => <option key={o.value} value={o.value} />)}
                    </datalist>
                  )}
                </label>
              ))}
            </div>
          </section>

          {(kind === 'node' || kind === 'interaction') && (
            <section>
              <h3>
                Custom attributes <small>GPML &lt;Attribute Key Value&gt;. Shown as attr:Key columns in the table</small>
              </h3>
              <div className="custom-list">
                {customs.map((c, i) => (
                  <div key={i} className="custom-row">
                    <input
                      placeholder="Key"
                      value={c.key}
                      readOnly={!c.isNew}
                      onChange={(e) => setCustoms((s) => s.map((x, j) => (j === i ? { ...x, key: e.target.value } : x)))}
                    />
                    <input
                      placeholder="Value"
                      value={c.value}
                      onChange={(e) =>
                        setCustoms((s) => s.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))
                      }
                    />
                    <button
                      className="mini"
                      title="Remove this attribute from the element"
                      onClick={() => setCustoms((s) => s.filter((_, j) => j !== i))}
                    >
                      ×
                    </button>
                  </div>
                ))}
                <button onClick={() => setCustoms((s) => [...s, { key: '', value: '', isNew: true }])}>
                  ＋ Add attribute
                </button>
              </div>
            </section>
          )}
        </div>

        <footer>
          <span className="hint">⌘/Ctrl + Enter to apply, Esc to close</span>
          <button onClick={close}>Cancel</button>
          <button className="primary" onClick={apply}>
            Apply
          </button>
        </footer>
      </div>
    </div>
  );
}
