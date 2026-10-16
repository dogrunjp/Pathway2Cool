// 編集コマンド（requirements.md 6 章）。GUI とテーブルのどちらから呼んでも同じ関数を通る。
// すべて immer の draft を直接書き換える。座標の再計算はストアがコマンドの後にまとめて行う。

import { newGraphId } from './ids';
import type { Pt } from './geometry';
import type { DataNode, ElementKind, GraphId, Interaction, Pathway, PathwayInfo } from './types';

export const NODE_DEFAULTS: Record<string, Partial<DataNode>> = {
  Metabolite: { width: 90, height: 25, color: '0000ff' },
  GeneProduct: { width: 80, height: 20, color: '000000' },
  Protein: { width: 80, height: 20, color: '000000' },
  Rna: { width: 80, height: 20, color: '9900cc' },
  Pathway: { width: 120, height: 25, color: '14961e', shapeType: 'None', fontWeight: 'Bold' },
};

export function addNode(p: Pathway, type: string, center: Pt, label?: string): GraphId {
  const graphId = newGraphId(p);
  const count = Object.values(p.nodes).filter((n) => n.type === type).length + 1;
  p.nodes[graphId] = {
    graphId,
    textLabel: label ?? `${type} ${count}`,
    type,
    xref: { database: '', id: '' },
    centerX: Math.round(center.x),
    centerY: Math.round(center.y),
    width: 80,
    height: 20,
    color: '000000',
    fillColor: '',
    fontSize: 10,
    fontWeight: 'Normal',
    shapeType: 'Rectangle',
    valign: 'Middle',
    groupRef: '',
    comment: '',
    attributes: {},
    extraXml: [],
    ...NODE_DEFAULTS[type],
  };
  return graphId;
}

export function addInteraction(p: Pathway, arrowHead: string, start: Pt, end: Pt): GraphId {
  const graphId = newGraphId(p);
  p.interactions[graphId] = {
    graphId,
    points: [
      { relX: 0, relY: 0, x: Math.round(start.x), y: Math.round(start.y) },
      { relX: 0, relY: 0, x: Math.round(end.x), y: Math.round(end.y) },
    ],
    startArrowHead: '',
    arrowHead,
    connectorType: 'Straight',
    lineStyle: 'Solid',
    lineThickness: 1,
    color: '000000',
    xref: { database: '', id: '' },
    comment: '',
    attributes: {},
    extraXml: [],
  };
  return graphId;
}

export function addAnchor(p: Pathway, interactionId: GraphId, position: number): GraphId {
  const graphId = newGraphId(p);
  p.anchors[graphId] = { graphId, interactionId, position: clamp01(position), shape: 'None' };
  return graphId;
}

export function moveNodes(p: Pathway, ids: GraphId[], dx: number, dy: number): void {
  for (const id of ids) {
    const n = p.nodes[id];
    if (!n) continue;
    n.centerX = Math.round((n.centerX + dx) * 100) / 100;
    n.centerY = Math.round((n.centerY + dy) * 100) / 100;
  }
}

/**
 * ノードの中心を揃える（GE-09）。'x' は横位置（CenterX）、'y' は縦位置（CenterY）を、
 * 選択したノード全体の外接矩形の中心に合わせる。ノードが 2 つ未満なら何もしない。
 */
export function alignNodeCenters(p: Pathway, ids: GraphId[], axis: 'x' | 'y'): void {
  const nodes = ids.map((id) => p.nodes[id]).filter(Boolean);
  if (nodes.length < 2) return;
  const [c, size] = axis === 'x' ? (['centerX', 'width'] as const) : (['centerY', 'height'] as const);
  const min = Math.min(...nodes.map((n) => n[c] - n[size] / 2));
  const max = Math.max(...nodes.map((n) => n[c] + n[size] / 2));
  const target = Math.round(((min + max) / 2) * 100) / 100;
  for (const n of nodes) if (n[c] !== target) n[c] = target;
}

/** Interaction 全体を平行移動する。動かせるのは自由端だけ（接続済みの端は参照先に従う） */
export function moveInteractionFreeEnds(p: Pathway, id: GraphId, dx: number, dy: number): void {
  const it = p.interactions[id];
  if (!it) return;
  for (const pt of it.points) {
    if (pt.graphRef) continue;
    pt.x += dx;
    pt.y += dy;
  }
}

export type EndpointTarget =
  | { kind: 'free'; x: number; y: number }
  | { kind: 'ref'; graphRef: GraphId; relX: number; relY: number };

export function setEndpoint(p: Pathway, interactionId: GraphId, end: 'start' | 'end', target: EndpointTarget): void {
  const it = p.interactions[interactionId];
  if (!it) return;
  const pt = end === 'start' ? it.points[0] : it.points[it.points.length - 1];
  if (target.kind === 'free') {
    delete pt.graphRef;
    pt.relX = 0;
    pt.relY = 0;
    pt.x = Math.round(target.x * 100) / 100;
    pt.y = Math.round(target.y * 100) / 100;
  } else {
    pt.graphRef = target.graphRef;
    pt.relX = target.relX;
    pt.relY = target.relY;
  }
}

export function setAnchorPosition(p: Pathway, anchorId: GraphId, position: number): void {
  const a = p.anchors[anchorId];
  if (a) a.position = Math.round(clamp01(position) * 1000) / 1000;
}

/**
 * 要素を削除する。削除したノード・Anchor を参照していた端点は、その位置に残る自由端になる。
 * Interaction を消すと、その上の Anchor も消える。
 */
export function deleteElements(p: Pathway, ids: GraphId[]): void {
  const removed = new Set<GraphId>();
  for (const id of ids) {
    if (p.nodes[id]) {
      delete p.nodes[id];
      removed.add(id);
    }
    if (p.interactions[id]) {
      delete p.interactions[id];
      removed.add(id);
      for (const a of Object.values(p.anchors)) {
        if (a.interactionId === id) {
          delete p.anchors[a.graphId];
          removed.add(a.graphId);
        }
      }
    }
    if (p.anchors[id]) {
      delete p.anchors[id];
      removed.add(id);
    }
  }
  for (const it of Object.values(p.interactions)) {
    for (const pt of it.points) {
      if (pt.graphRef && removed.has(pt.graphRef)) {
        delete pt.graphRef;
        pt.relX = 0;
        pt.relY = 0;
      }
    }
  }
}

// ---- 追加属性（AT-02, AT-03）----

export function addCustomKey(p: Pathway, kind: 'node' | 'interaction', key: string): void {
  const k = key.trim();
  if (k && !p.customKeys[kind].includes(k)) p.customKeys[kind].push(k);
}

export function removeCustomKey(p: Pathway, kind: 'node' | 'interaction', key: string): void {
  p.customKeys[kind] = p.customKeys[kind].filter((k) => k !== key);
  const elements: { attributes: Record<string, string> }[] =
    kind === 'node' ? Object.values(p.nodes) : Object.values(p.interactions);
  for (const el of elements) delete el.attributes[key];
}

export function setCustomAttribute(
  p: Pathway,
  kind: 'node' | 'interaction',
  id: GraphId,
  key: string,
  value: string,
): void {
  const el: DataNode | Interaction | undefined = kind === 'node' ? p.nodes[id] : p.interactions[id];
  if (!el) return;
  addCustomKey(p, kind, key);
  if (value === '') delete el.attributes[key];
  else el.attributes[key] = value;
}

/** パスウェイの属性（Name, Organism など）を変える。空文字は「属性なし」として書き出さない */
export function setPathwayInfo(p: Pathway, info: Partial<PathwayInfo>): void {
  for (const [k, v] of Object.entries(info) as [keyof PathwayInfo, string][]) p[k] = v.trim();
}

export function elementKind(p: Pathway, id: GraphId): ElementKind | undefined {
  if (p.nodes[id]) return 'node';
  if (p.interactions[id]) return 'interaction';
  if (p.anchors[id]) return 'anchor';
  return undefined;
}

function clamp01(v: number): number {
  return Math.min(Math.max(Number.isFinite(v) ? v : 0.5, 0), 1);
}
