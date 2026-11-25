import { setPathwayInfo } from '../model/commands';
import type { PathwayInfo } from '../model/types';
import { store, useEditor } from '../store';

const FIELDS: { key: keyof PathwayInfo; label: string; attr: string; placeholder?: string }[] = [
  { key: 'name', label: 'Name', attr: 'Name' },
  { key: 'organism', label: 'Organism', attr: 'Organism', placeholder: 'Bombyx mori' },
  { key: 'dataSource', label: 'Source', attr: 'Data-Source', placeholder: 'WikiPathways (WP550), PMC2089068 Fig. 3, ...' },
  { key: 'author', label: 'Author', attr: 'Author' },
];

/**
 * テーブル側の「パスウェイ」タブ。パスウェイの属性（GPML のルート要素の属性、AT-06）を編集する。
 * テーブルのセルと同じく、Enter またはフォーカス移動で確定する
 */
export function PathwayForm() {
  const { pathway: p } = useEditor();

  const commit = (key: keyof PathwayInfo, input: HTMLInputElement) => {
    const v = input.value.trim();
    // Name は GPML の必須属性なので、空にしたら元に戻す
    if (key === 'name' && !v) input.value = p.name;
    else if (v !== p[key]) store.apply((pw) => setPathwayInfo(pw, { [key]: v }));
  };

  return (
    <div className="pathway-form">
      <p className="hint">Attributes of the GPML root element &lt;Pathway&gt;. Press Enter or move focus to apply.</p>
      <div className="form-grid">
        {FIELDS.map((f) => (
          <label key={f.key}>
            <span>
              {f.label}
              {f.label !== f.attr && ` (${f.attr})`}
              {f.key === 'name' && ' *'}
            </span>
            <input
              key={`${f.key}-${p[f.key]}`} // Undo やツールバーでの変更を反映する
              defaultValue={p[f.key]}
              placeholder={f.placeholder}
              onBlur={(e) => commit(f.key, e.target)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur();
                if (e.key === 'Escape') {
                  e.currentTarget.value = p[f.key];
                  e.currentTarget.blur();
                }
              }}
            />
          </label>
        ))}
      </div>
    </div>
  );
}
