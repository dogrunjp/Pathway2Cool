import type { Anchor, DataNode, Group, Interaction, Pathway } from './types';

export interface Pt {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** ノードの接続点（RelX / RelY）。四隅と各辺の中点（requirements: エッジの接続位置） */
export const PORTS: { name: string; relX: number; relY: number }[] = [
  { name: 'top-left', relX: -1, relY: -1 },
  { name: 'top', relX: 0, relY: -1 },
  { name: 'top-right', relX: 1, relY: -1 },
  { name: 'right', relX: 1, relY: 0 },
  { name: 'bottom-right', relX: 1, relY: 1 },
  { name: 'bottom', relX: 0, relY: 1 },
  { name: 'bottom-left', relX: -1, relY: 1 },
  { name: 'left', relX: -1, relY: 0 },
];

export function portName(relX: number, relY: number): string | undefined {
  return PORTS.find((p) => p.relX === relX && p.relY === relY)?.name;
}

/** PathVisio が Group の枠に付ける余白 */
const GROUP_PADDING = 8;

export function nodeRect(n: DataNode): Rect {
  return { x: n.centerX - n.width / 2, y: n.centerY - n.height / 2, width: n.width, height: n.height };
}

export function groupRect(p: Pathway, g: Group): Rect | undefined {
  const members = Object.values(p.nodes).filter((n) => n.groupRef === g.groupId);
  if (members.length === 0) return undefined;
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (const n of members) {
    const r = nodeRect(n);
    x1 = Math.min(x1, r.x);
    y1 = Math.min(y1, r.y);
    x2 = Math.max(x2, r.x + r.width);
    y2 = Math.max(y2, r.y + r.height);
  }
  return {
    x: x1 - GROUP_PADDING,
    y: y1 - GROUP_PADDING,
    width: x2 - x1 + GROUP_PADDING * 2,
    height: y2 - y1 + GROUP_PADDING * 2,
  };
}

/** 矩形上の相対位置（-1..1）を絶対座標にする */
export function relPoint(r: Rect, relX: number, relY: number): Pt {
  return { x: r.x + r.width / 2 + (relX * r.width) / 2, y: r.y + r.height / 2 + (relY * r.height) / 2 };
}

export function polylineLength(pts: Pt[]): number {
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  return len;
}

/** 折れ線上で、全長に対する比率 t（0–1）の位置 */
export function pointAt(pts: Pt[], t: number): Pt {
  const total = polylineLength(pts);
  if (total === 0) return { x: pts[0].x, y: pts[0].y };
  let rest = Math.min(Math.max(t, 0), 1) * total;
  for (let i = 1; i < pts.length; i++) {
    const seg = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    if (rest <= seg || i === pts.length - 1) {
      const k = seg === 0 ? 0 : Math.min(rest / seg, 1);
      return { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * k, y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * k };
    }
    rest -= seg;
  }
  return pts[pts.length - 1];
}

/** 点 q を折れ線へ射影したときの、全長に対する比率と距離 */
export function projectOnPolyline(pts: Pt[], q: Pt): { t: number; distance: number } {
  const total = polylineLength(pts);
  let best = { t: 0, distance: Infinity };
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const dx = b.x - a.x, dy = b.y - a.y;
    const seg2 = dx * dx + dy * dy;
    const k = seg2 === 0 ? 0 : Math.min(Math.max(((q.x - a.x) * dx + (q.y - a.y) * dy) / seg2, 0), 1);
    const px = a.x + dx * k, py = a.y + dy * k;
    const d = Math.hypot(q.x - px, q.y - py);
    const seg = Math.sqrt(seg2);
    if (d < best.distance) best = { t: total === 0 ? 0 : (acc + seg * k) / total, distance: d };
    acc += seg;
  }
  return best;
}

/** 端点が接している辺の向き。左右の辺なら水平、上下の辺なら垂直に線が出入りする */
function axisOf(relX: number, relY: number, dx: number, dy: number): 'h' | 'v' {
  if (Math.abs(relX) > Math.abs(relY)) return 'h';
  if (Math.abs(relY) > Math.abs(relX)) return 'v';
  return Math.abs(dx) >= Math.abs(dy) ? 'h' : 'v';
}

/**
 * 描画する折れ線。Elbow で中間点が保存されていない場合は、PathVisio と同じく
 * 端点の辺の向きから直角の経路を組み立てる（Anchor の位置もこの経路の上で決まる）。
 * PoC では、辺から外向きに回り込む経路（PathVisio の 4〜5 区間の場合）は扱わない。
 */
export function routePoints(it: Interaction): Pt[] {
  const pts = it.points;
  if (it.connectorType !== 'Elbow' || pts.length !== 2) return pts;
  const [s, e] = pts;
  const dx = e.x - s.x, dy = e.y - s.y;
  const sa = axisOf(s.relX, s.relY, dx, dy);
  const ea = axisOf(e.relX, e.relY, dx, dy);
  if (sa === 'h' && ea === 'v') return [s, { x: e.x, y: s.y }, e];
  if (sa === 'v' && ea === 'h') return [s, { x: s.x, y: e.y }, e];
  if (sa === 'h') {
    const mx = (s.x + e.x) / 2;
    return [s, { x: mx, y: s.y }, { x: mx, y: e.y }, e];
  }
  const my = (s.y + e.y) / 2;
  return [s, { x: s.x, y: my }, { x: e.x, y: my }, e];
}

export function anchorPoint(p: Pathway, a: Anchor): Pt | undefined {
  const it = p.interactions[a.interactionId];
  if (!it || it.points.length < 2) return undefined;
  return pointAt(routePoints(it), a.position);
}

/** GraphRef の参照先（Node / Anchor / Group）を解決して、端点の座標を求める */
export function resolveRef(p: Pathway, graphRef: string, relX: number, relY: number): Pt | undefined {
  const node = p.nodes[graphRef];
  if (node) return relPoint(nodeRect(node), relX, relY);
  const anchor = p.anchors[graphRef];
  if (anchor) return anchorPoint(p, anchor);
  const group = Object.values(p.groups).find((g) => g.graphId === graphRef);
  if (group) {
    const r = groupRect(p, group);
    if (r) return relPoint(r, relX, relY);
  }
  return undefined; // Shape など PoC で扱わない要素。座標は読み込んだ値のまま残す
}

const round2 = (v: number) => Math.round(v * 100) / 100;

/**
 * すべての端点の X/Y を GraphRef から再計算する（CLAUDE.md の不変条件: Point の X/Y を常に正確に書き出す）。
 * Anchor は別の Interaction の座標に依存するので、変化がなくなるまで数回繰り返す。
 * immer の draft に対して呼ぶ。
 */
export function recomputePoints(p: Pathway): void {
  for (let pass = 0; pass < 5; pass++) {
    let changed = false;
    for (const it of Object.values(p.interactions) as Interaction[]) {
      for (const pt of it.points) {
        if (!pt.graphRef) continue;
        const pos = resolveRef(p, pt.graphRef, pt.relX, pt.relY);
        if (!pos) continue;
        const x = round2(pos.x), y = round2(pos.y);
        if (pt.x !== x || pt.y !== y) {
          pt.x = x;
          pt.y = y;
          changed = true;
        }
      }
    }
    if (!changed) return;
  }
}
