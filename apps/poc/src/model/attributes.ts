// 属性定義（requirements.md 5 章 AttributeDef, 6 章）。
// 属性ダイアログの項目とテーブルの列は、どちらもこの定義から作る。
// 属性を足すときはここだけ直せば、両方のビューに反映される。

import { anchorPoint, nodeRect, PORTS, relPoint, type Pt } from './geometry';
import { setCustomAttribute } from './commands';
import type { DataNode, ElementKind, GraphId, Interaction, InteractionPoint, Pathway } from './types';

export type ValueType = 'readonly' | 'string' | 'text' | 'number' | 'enum' | 'color' | 'ref' | 'port';

export interface Option {
  value: string;
  label: string;
}

export interface AttributeDef {
  key: string;
  label: string; // テーブルの列見出し・ダイアログの項目名（GPML の名前に合わせる）
  valueType: ValueType;
  /** enum / ref の選択肢。suggest が true なら候補として出すだけで自由入力も許す */
  options?: (p: Pathway, id: GraphId) => Option[];
  suggest?: boolean;
  width?: number; // テーブルの列幅（px）
  get: (p: Pathway, id: GraphId) => string;
  set?: (p: Pathway, id: GraphId, value: string) => void;
}

const opts = (values: string[]) => () => values.map((v) => ({ value: v, label: v === '' ? '(none)' : v }));

export const NODE_TYPES = ['Metabolite', 'GeneProduct', 'Protein', 'Rna', 'Pathway', 'Complex', 'Unknown'];
export const ARROW_HEADS = [
  '',
  'Arrow',
  'mim-conversion',
  'mim-catalysis',
  'mim-inhibition',
  'mim-stimulation',
  'mim-necessary-stimulation',
  'mim-binding',
  'mim-modification',
  'mim-cleavage',
  'mim-transcription-translation',
  'TBar',
];
export const XREF_DATABASES = [
  'Entrez Gene',
  'Ensembl',
  'UniProt',
  'ChEBI',
  'HMDB',
  'CAS',
  'KEGG Compound',
  'PubChem-compound',
  'Wikidata',
  'LIPID MAPS',
];

const num = (v: string, fallback: number) => {
  const n = Number(v);
  return v.trim() !== '' && Number.isFinite(n) ? n : fallback;
};
const hex = (v: string) => v.trim().replace(/^#/, '').toLowerCase();
const fmt = (v: number) => String(Math.round(v * 100) / 100);
const fmtPt = (pt: Pt | undefined) => (pt ? `${fmt(pt.x)}, ${fmt(pt.y)}` : '');

// ---- ノード ----

function nodeField<K extends keyof DataNode>(
  key: K,
  label: string,
  valueType: ValueType,
  extra: Partial<AttributeDef> = {},
): AttributeDef {
  return {
    key: String(key),
    label,
    valueType,
    get: (p, id) => {
      const v = p.nodes[id]?.[key];
      return typeof v === 'number' ? fmt(v) : String(v ?? '');
    },
    set:
      valueType === 'readonly'
        ? undefined
        : (p, id, value) => {
            const n = p.nodes[id];
            if (!n) return;
            const cur = n[key];
            const next = typeof cur === 'number' ? num(value, cur) : valueType === 'color' ? hex(value) : value;
            (n as unknown as Record<string, unknown>)[key] = next;
          },
    ...extra,
  };
}

export const NODE_ATTRS: AttributeDef[] = [
  nodeField('graphId', 'GraphId', 'readonly', { width: 70 }),
  nodeField('textLabel', 'TextLabel', 'text', { width: 150 }),
  nodeField('type', 'Type', 'enum', { options: opts(NODE_TYPES), width: 110 }),
  {
    key: 'xref.database',
    label: 'Xref Database',
    valueType: 'string',
    suggest: true,
    options: opts(XREF_DATABASES),
    width: 120,
    get: (p, id) => p.nodes[id]?.xref.database ?? '',
    set: (p, id, v) => {
      const n = p.nodes[id];
      if (n) n.xref.database = v.trim();
    },
  },
  {
    key: 'xref.id',
    label: 'Xref ID',
    valueType: 'string',
    width: 110,
    get: (p, id) => p.nodes[id]?.xref.id ?? '',
    set: (p, id, v) => {
      const n = p.nodes[id];
      if (n) n.xref.id = v.trim();
    },
  },
  nodeField('centerX', 'CenterX', 'number', { width: 70 }),
  nodeField('centerY', 'CenterY', 'number', { width: 70 }),
  nodeField('width', 'Width', 'number', { width: 60 }),
  nodeField('height', 'Height', 'number', { width: 60 }),
  nodeField('color', 'Color', 'color', { width: 90 }),
  nodeField('fillColor', 'FillColor', 'color', { width: 90 }),
  nodeField('fontSize', 'FontSize', 'number', { width: 60 }),
  nodeField('fontWeight', 'FontWeight', 'enum', { options: opts(['Normal', 'Bold']), width: 80 }),
  nodeField('shapeType', 'ShapeType', 'enum', {
    options: opts(['Rectangle', 'RoundedRectangle', 'Oval', 'None']),
    width: 120,
  }),
  nodeField('groupRef', 'GroupRef', 'enum', {
    options: (p) => [{ value: '', label: '(none)' }, ...Object.keys(p.groups).map((g) => ({ value: g, label: g }))],
    width: 80,
  }),
  nodeField('comment', 'Comment', 'text', { width: 160 }),
];

// ---- Interaction ----

function endPoint(it: Interaction, end: 'start' | 'end'): InteractionPoint {
  return end === 'start' ? it.points[0] : it.points[it.points.length - 1];
}

/** 参照先の表示名（ラベル付き） */
export function describeRef(p: Pathway, id: GraphId): string {
  const n = p.nodes[id];
  if (n) return `${id}: ${n.textLabel.replace(/\n/g, ' ')}`;
  const a = p.anchors[id];
  if (a) return `${id}: Anchor @${a.interactionId}`;
  const g = Object.values(p.groups).find((x) => x.graphId === id);
  if (g) return `${id}: Group ${g.groupId}`;
  return `${id}: (unsupported element)`;
}

/** 端点の参照先にできる要素（Node, 自分以外の Interaction 上の Anchor, Group） */
function endpointOptions(p: Pathway, interactionId: GraphId, current: string): Option[] {
  const ids = [
    ...Object.keys(p.nodes),
    ...Object.values(p.anchors)
      .filter((a) => a.interactionId !== interactionId)
      .map((a) => a.graphId),
    ...Object.values(p.groups).flatMap((g) => (g.graphId ? [g.graphId] : [])),
  ];
  if (current && !ids.includes(current)) ids.push(current);
  return [{ value: '', label: '(unconnected)' }, ...ids.map((id) => ({ value: id, label: describeRef(p, id) }))];
}

/** ノードの接続点のうち、点 toward に最も近いもの */
export function nearestPort(n: DataNode, toward: Pt): { relX: number; relY: number } {
  const r = nodeRect(n);
  let best = PORTS[0];
  let bestD = Infinity;
  for (const port of PORTS) {
    const q = relPoint(r, port.relX, port.relY);
    const d = Math.hypot(q.x - toward.x, q.y - toward.y);
    if (d < bestD) {
      bestD = d;
      best = port;
    }
  }
  return { relX: best.relX, relY: best.relY };
}

function endpointRefDef(end: 'start' | 'end'): AttributeDef {
  return {
    key: `${end}.graphRef`,
    label: end === 'start' ? 'Start (GraphRef)' : 'End (GraphRef)',
    valueType: 'ref',
    width: 170,
    options: (p, id) => {
      const it = p.interactions[id];
      return endpointOptions(p, id, it ? (endPoint(it, end).graphRef ?? '') : '');
    },
    get: (p, id) => {
      const it = p.interactions[id];
      return it ? (endPoint(it, end).graphRef ?? '') : '';
    },
    set: (p, id, value) => {
      const it = p.interactions[id];
      if (!it) return;
      const pt = endPoint(it, end);
      if (value === '') {
        delete pt.graphRef; // 現在の位置に残す
        pt.relX = 0;
        pt.relY = 0;
        return;
      }
      if (p.anchors[value]?.interactionId === id) return; // 自分の上の Anchor には接続しない
      pt.graphRef = value;
      const node = p.nodes[value];
      if (node) {
        const other = endPoint(it, end === 'start' ? 'end' : 'start');
        const port = nearestPort(node, other);
        pt.relX = port.relX;
        pt.relY = port.relY;
      } else {
        pt.relX = 0;
        pt.relY = 0;
      }
    },
  };
}

function endpointPortDef(end: 'start' | 'end'): AttributeDef {
  return {
    key: `${end}.port`,
    label: end === 'start' ? 'Start RelX,RelY' : 'End RelX,RelY',
    valueType: 'port',
    width: 110,
    options: (p, id) => {
      const it = p.interactions[id];
      const pt = it && endPoint(it, end);
      const list = PORTS.map((x) => ({ value: `${x.relX},${x.relY}`, label: `${x.name} (${x.relX},${x.relY})` }));
      list.push({ value: '0,0', label: 'center (0,0)' });
      if (pt && !list.some((o) => o.value === `${pt.relX},${pt.relY}`)) {
        list.push({ value: `${pt.relX},${pt.relY}`, label: `${pt.relX},${pt.relY}` });
      }
      return list;
    },
    get: (p, id) => {
      const it = p.interactions[id];
      if (!it) return '';
      const pt = endPoint(it, end);
      return `${pt.relX},${pt.relY}`;
    },
    set: (p, id, value) => {
      const it = p.interactions[id];
      if (!it) return;
      const [rx, ry] = value.split(',').map(Number);
      if (!Number.isFinite(rx) || !Number.isFinite(ry)) return;
      const pt = endPoint(it, end);
      pt.relX = rx;
      pt.relY = ry;
    },
  };
}

function interactionField<K extends keyof Interaction>(
  key: K,
  label: string,
  valueType: ValueType,
  extra: Partial<AttributeDef> = {},
): AttributeDef {
  return {
    key: String(key),
    label,
    valueType,
    get: (p, id) => {
      const v = p.interactions[id]?.[key];
      return typeof v === 'number' ? fmt(v) : String(v ?? '');
    },
    set:
      valueType === 'readonly'
        ? undefined
        : (p, id, value) => {
            const it = p.interactions[id];
            if (!it) return;
            const cur = it[key];
            const next = typeof cur === 'number' ? num(value, cur) : valueType === 'color' ? hex(value) : value;
            (it as unknown as Record<string, unknown>)[key] = next;
          },
    ...extra,
  };
}

export const INTERACTION_ATTRS: AttributeDef[] = [
  interactionField('graphId', 'GraphId', 'readonly', { width: 70 }),
  endpointRefDef('start'),
  endpointPortDef('start'),
  endpointRefDef('end'),
  endpointPortDef('end'),
  interactionField('arrowHead', 'ArrowHead', 'enum', { options: opts(ARROW_HEADS), width: 140 }),
  interactionField('startArrowHead', 'Start ArrowHead', 'enum', { options: opts(ARROW_HEADS), width: 140 }),
  interactionField('lineStyle', 'LineStyle', 'enum', { options: opts(['Solid', 'Broken']), width: 80 }),
  interactionField('connectorType', 'ConnectorType', 'enum', {
    options: opts(['Straight', 'Elbow', 'Curved', 'Segmented']),
    width: 100,
  }),
  interactionField('lineThickness', 'LineThickness', 'number', { width: 60 }),
  interactionField('color', 'Color', 'color', { width: 90 }),
  {
    key: 'xref.database',
    label: 'Xref Database',
    valueType: 'string',
    suggest: true,
    options: opts(['Rhea', 'KEGG Reaction', 'Reactome']),
    width: 110,
    get: (p, id) => p.interactions[id]?.xref.database ?? '',
    set: (p, id, v) => {
      const it = p.interactions[id];
      if (it) it.xref.database = v.trim();
    },
  },
  {
    key: 'xref.id',
    label: 'Xref ID',
    valueType: 'string',
    width: 90,
    get: (p, id) => p.interactions[id]?.xref.id ?? '',
    set: (p, id, v) => {
      const it = p.interactions[id];
      if (it) it.xref.id = v.trim();
    },
  },
  {
    key: 'start.xy',
    label: 'Start X, Y',
    valueType: 'readonly',
    width: 110,
    get: (p, id) => (p.interactions[id] ? fmtPt(endPoint(p.interactions[id], 'start')) : ''),
  },
  {
    key: 'end.xy',
    label: 'End X, Y',
    valueType: 'readonly',
    width: 110,
    get: (p, id) => (p.interactions[id] ? fmtPt(endPoint(p.interactions[id], 'end')) : ''),
  },
  interactionField('comment', 'Comment', 'text', { width: 160 }),
];

// ---- Anchor ----

export const ANCHOR_ATTRS: AttributeDef[] = [
  { key: 'graphId', label: 'GraphId', valueType: 'readonly', width: 70, get: (_p, id) => id },
  {
    key: 'interactionId',
    label: 'Interaction',
    valueType: 'ref',
    width: 90,
    options: (p) => Object.keys(p.interactions).map((id) => ({ value: id, label: id })),
    get: (p, id) => p.anchors[id]?.interactionId ?? '',
    set: (p, id, v) => {
      const a = p.anchors[id];
      if (a && p.interactions[v]) a.interactionId = v;
    },
  },
  {
    key: 'position',
    label: 'Position',
    valueType: 'number',
    width: 70,
    get: (p, id) => (p.anchors[id] ? String(Math.round(p.anchors[id].position * 10000) / 10000) : ''),
    set: (p, id, v) => {
      const a = p.anchors[id];
      if (a) a.position = Math.min(Math.max(num(v, a.position), 0), 1);
    },
  },
  {
    key: 'shape',
    label: 'Shape',
    valueType: 'enum',
    width: 80,
    options: opts(['None', 'Circle']),
    get: (p, id) => p.anchors[id]?.shape ?? '',
    set: (p, id, v) => {
      const a = p.anchors[id];
      if (a) a.shape = v;
    },
  },
  {
    key: 'xy',
    label: 'X, Y',
    valueType: 'readonly',
    width: 110,
    get: (p, id) => (p.anchors[id] ? fmtPt(anchorPoint(p, p.anchors[id])) : ''),
  },
];

/** 追加属性（GPML の <Attribute>）の列定義。キーは `attr:<Key>` */
export function customAttrDef(kind: 'node' | 'interaction', key: string): AttributeDef {
  return {
    key: `attr:${key}`,
    label: key,
    valueType: 'string',
    width: 120,
    get: (p, id) => (kind === 'node' ? p.nodes[id] : p.interactions[id])?.attributes[key] ?? '',
    set: (p, id, v) => setCustomAttribute(p, kind, id, key, v),
  };
}

export function attributeDefs(p: Pathway, kind: ElementKind): { builtin: AttributeDef[]; custom: AttributeDef[] } {
  if (kind === 'anchor') return { builtin: ANCHOR_ATTRS, custom: [] };
  const builtin = kind === 'node' ? NODE_ATTRS : INTERACTION_ATTRS;
  return { builtin, custom: p.customKeys[kind].map((k) => customAttrDef(kind, k)) };
}
