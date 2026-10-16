// 属性 1 つ分の入力欄。テーブルのセル（mode="cell"）と属性ダイアログ（mode="form"）で共通に使う。
// cell: Enter / フォーカス移動で確定してコマンドを発行する。form: 変更をそのまま親へ渡す（適用ボタンで確定）。

import { useEffect, useRef, useState } from 'react';
import type { AttributeDef } from '../model/attributes';
import type { GraphId, Pathway } from '../model/types';

interface Props {
  def: AttributeDef;
  p: Pathway;
  id: GraphId;
  value: string;
  onCommit: (value: string) => void;
  mode: 'cell' | 'form';
  listId?: string; // セルで ref / suggest の候補を出す datalist
}

export function AttrInput({ def, p, id, value, onCommit, mode, listId }: Props) {
  const [draft, setDraft] = useState(value);
  const cancelled = useRef(false);
  useEffect(() => setDraft(value), [value]);

  if (def.valueType === 'readonly' || !def.set) {
    return (
      <span className="ro" title={value}>
        {value}
      </span>
    );
  }

  const asSelect =
    def.valueType === 'enum' || def.valueType === 'port' || (def.valueType === 'ref' && mode === 'form');
  if (asSelect) {
    const options = def.options?.(p, id) ?? [];
    if (!options.some((o) => o.value === value)) options.unshift({ value, label: value || '(none)' });
    return (
      <select
        value={draft}
        onChange={(e) => {
          setDraft(e.target.value);
          onCommit(e.target.value);
        }}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    );
  }

  const multiline = def.valueType === 'text';
  if (multiline && mode === 'form') {
    return (
      <textarea
        rows={Math.min(Math.max(draft.split('\n').length, 2), 6)}
        value={draft}
        onChange={(e) => {
          setDraft(e.target.value);
          onCommit(e.target.value);
        }}
      />
    );
  }

  // セルでは改行を \n と表示する（table-format.md: セル内の改行は \n）
  const toView = (v: string) => (multiline ? v.replace(/\n/g, '\\n') : v);
  const fromView = (v: string) => (multiline ? v.replace(/\\n/g, '\n') : v);

  const input = (
    <input
      type="text"
      value={toView(draft)}
      list={listId}
      inputMode={def.valueType === 'number' ? 'decimal' : undefined}
      onChange={(e) => {
        const v = fromView(e.target.value);
        setDraft(v);
        if (mode === 'form') onCommit(v);
      }}
      onBlur={() => {
        if (mode !== 'cell') return;
        if (cancelled.current) {
          cancelled.current = false;
          setDraft(value);
          return;
        }
        if (draft !== value) onCommit(draft);
      }}
      onKeyDown={(e) => {
        if (mode !== 'cell') return;
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') {
          cancelled.current = true;
          e.currentTarget.blur();
        }
      }}
    />
  );

  if (def.valueType === 'color') {
    return (
      <span className="color-input">
        <span className="swatch" style={{ background: draft ? `#${draft}` : 'transparent' }} />
        {input}
      </span>
    );
  }
  return input;
}
