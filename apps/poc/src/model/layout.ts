// cyc2wiki-helper の layered_layout_cofarc_poc.py を参考にした GPML 用の実験実装。
// PGDB の REACTION-LAYOUT / PREDECESSORS は使わず、既存の接続を保って配置する。
import { anchorPoint, groupRect, nodeRect, recomputePoints, resolveRef, type Pt, type Rect } from './geometry';
import type { DataNode, Interaction, Pathway } from './types';

interface Unit {
  id: string;
  members: DataNode[];
  x: number;
  y: number;
  width: number;
  height: number;
}
interface Component {
  ids: string[];
  positions: Map<string, Pt>;
  width: number;
  height: number;
}
const sorted = (values: Iterable<string>) => [...values].sort();
const round = (n: number) => Math.round(n * 100) / 100;
const regulatory = (it: Interaction) => /catalysis|inhibition|stimulation|modulation|necessary stimulation/i.test(`${it.startArrowHead} ${it.arrowHead}`);

/** Tarjan SCC。ノード順・隣接順を固定して再現性を保つ。 */
function components(ids: string[], succ: Map<string, string[]>): string[][] {
  let counter = 0;
  const index = new Map<string, number>(), low = new Map<string, number>();
  const stack: string[] = [], active = new Set<string>(), result: string[][] = [];
  function visit(v: string) {
    index.set(v, counter); low.set(v, counter++); stack.push(v); active.add(v);
    for (const w of succ.get(v)!) {
      if (!index.has(w)) { visit(w); low.set(v, Math.min(low.get(v)!, low.get(w)!)); }
      else if (active.has(w)) low.set(v, Math.min(low.get(v)!, index.get(w)!));
    }
    if (low.get(v) !== index.get(v)) return;
    const group: string[] = [];
    let w: string;
    do { w = stack.pop()!; active.delete(w); group.push(w); } while (w !== v);
    result.push(group.sort());
  }
  for (const id of ids) if (!index.has(id)) visit(id);
  return result;
}

/** SCC 内の単純閉路。探索を制限し、密なグラフでも停止する。 */
function ringOrder(ids: string[], succ: Map<string, string[]>): string[] {
  const allowed = new Set(ids);
  let best: string[] = [], budget = 60000;
  function walk(path: string[], seen: Set<string>) {
    if (--budget < 0 || best.length === ids.length) return;
    const v = path[path.length - 1];
    for (const w of succ.get(v)!) {
      if (w === path[0] && path.length >= 3 && path.length > best.length) best = [...path];
      else if (allowed.has(w) && w >= path[0] && !seen.has(w)) {
        seen.add(w); path.push(w); walk(path, seen); path.pop(); seen.delete(w);
      }
      if (budget < 0 || best.length === ids.length) break;
    }
  }
  for (const id of ids) {
    walk([id], new Set([id]));
    if (budget < 0 || best.length === ids.length) break;
  }
  return best;
}

function localComponent(ids: string[], succ: Map<string, string[]>, units: Map<string, Unit>): Component {
  const positions = new Map<string, Pt>();
  const ring = ids.length >= 3 ? ringOrder(ids, succ) : [];
  if (ring.length) {
    const diagonal = Math.max(...ids.map((id) => Math.hypot(units.get(id)!.width, units.get(id)!.height)));
    const radius = Math.max(170, (diagonal + 90) / (2 * Math.sin(Math.PI / ring.length)));
    ring.forEach((id, i) => {
      const a = -Math.PI / 2 + i * Math.PI * 2 / ring.length;
      positions.set(id, { x: radius * Math.cos(a), y: radius * Math.sin(a) });
    });
    // 複合閉路の残りは、接続する既配置ノードから外側へ伸ばす。
    const remaining = new Set(ids.filter((id) => !positions.has(id)));
    while (remaining.size) {
      const id = sorted(remaining).find((v) => [...positions.keys()].some((w) => succ.get(v)!.includes(w) || succ.get(w)!.includes(v)))!;
      const near = [...positions.keys()].find((w) => succ.get(id)!.includes(w) || succ.get(w)!.includes(id))!;
      const base = positions.get(near)!;
      const angle = Math.atan2(base.y, base.x);
      let r = Math.hypot(base.x, base.y) + diagonal + 90;
      let pos = { x: r * Math.cos(angle), y: r * Math.sin(angle) };
      while ([...positions.values()].some((p) => Math.hypot(p.x - pos.x, p.y - pos.y) < diagonal + 40)) {
        r += diagonal + 60; pos = { x: r * Math.cos(angle), y: r * Math.sin(angle) };
      }
      positions.set(id, pos); remaining.delete(id);
    }
  } else {
    // 2 ノードの可逆反応など、円にならない SCC は縦に並べる。
    let y = 0;
    for (const id of ids) {
      const unit = units.get(id)!;
      positions.set(id, { x: 0, y: y + unit.height / 2 }); y += unit.height + 120;
    }
  }
  const minX = Math.min(...ids.map((id) => positions.get(id)!.x - units.get(id)!.width / 2));
  const maxX = Math.max(...ids.map((id) => positions.get(id)!.x + units.get(id)!.width / 2));
  const minY = Math.min(...ids.map((id) => positions.get(id)!.y - units.get(id)!.height / 2));
  const maxY = Math.max(...ids.map((id) => positions.get(id)!.y + units.get(id)!.height / 2));
  for (const pos of positions.values()) { pos.x -= (minX + maxX) / 2; pos.y -= (minY + maxY) / 2; }
  return { ids, positions, width: maxX - minX, height: maxY - minY };
}

function crossingCount(edges: [number, number][], layer: number[], col: number[]): number {
  const ccw = (a: Pt, b: Pt, c: Pt) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  let count = 0;
  for (let i = 0; i < edges.length; i++) {
    const [a, b] = edges[i], a1 = { x: col[a], y: layer[a] }, a2 = { x: col[b], y: layer[b] };
    for (let j = i + 1; j < edges.length; j++) {
      const [c, d] = edges[j];
      if (a === c || a === d || b === c || b === d) continue;
      const b1 = { x: col[c], y: layer[c] }, b2 = { x: col[d], y: layer[d] };
      if (ccw(a1, a2, b1) * ccw(a1, a2, b2) < 0 && ccw(b1, b2, a1) * ccw(b1, b2, a2) < 0) count++;
    }
  }
  return count;
}

/** 最長経路の階層 + DFS と重心法の列候補を比較する。 */
function layered(cs: Component[], edges: [number, number][]) {
  const succ = cs.map(() => [] as number[]), pred = cs.map(() => [] as number[]);
  for (const [a, b] of edges) { succ[a].push(b); pred[b].push(a); }
  const layer = cs.map(() => 0), degree = pred.map((a) => a.length);
  const queue = cs.map((_, i) => i).filter((i) => !degree[i]);
  for (let k = 0; k < queue.length; k++) for (const b of succ[queue[k]]) {
    layer[b] = Math.max(layer[b], layer[queue[k]] + 1);
    if (--degree[b] === 0) queue.push(b);
  }
  const dfs = cs.map(() => -1);
  let maxCol = -1;
  function assign(i: number, col: number) {
    if (dfs[i] >= 0) return;
    dfs[i] = col; maxCol = Math.max(maxCol, col);
    succ[i].forEach((j, k) => assign(j, k === 0 ? col : maxCol + 1));
  }
  for (const i of queue) if (dfs[i] < 0) assign(i, maxCol + 1);
  const rows = Array.from({ length: Math.max(...layer) + 1 }, () => [] as number[]);
  queue.forEach((i) => rows[layer[i]].push(i));
  rows.forEach((row) => row.sort((a, b) => dfs[a] - dfs[b] || a - b));
  let col = cs.map(() => 0);
  for (let pass = 0; pass < 8; pass++) {
    rows.forEach((row) => row.forEach((n, i) => { col[n] = i; }));
    const down = pass % 2 === 0;
    const order = down ? rows.map((_, i) => i) : rows.map((_, i) => i).reverse();
    for (const l of order) {
      const bary = (n: number) => {
        const ns = (down ? pred[n] : succ[n]).filter((m) => layer[m] === l + (down ? -1 : 1));
        return ns.length ? ns.reduce((sum, m) => sum + col[m], 0) / ns.length : col[n];
      };
      rows[l].sort((a, b) => bary(a) - bary(b) || col[a] - col[b] || a - b);
    }
  }
  rows.forEach((row) => row.forEach((n, i) => { col[n] = i; }));
  for (let pass = 0; pass < 14; pass++) {
    const down = pass % 2 === 0;
    const order = down ? [...rows.keys()] : [...rows.keys()].reverse();
    for (const l of order) {
      let boundary = pass % 4 < 2 ? -Infinity : Infinity;
      const row = pass % 4 < 2 ? rows[l] : [...rows[l]].reverse();
      for (const n of row) {
        const neighbors = (down ? pred[n] : succ[n]).map((m) => col[m]).sort((a, b) => a - b);
        const desired = neighbors.length ? neighbors[Math.floor(neighbors.length / 2)] : col[n];
        col[n] = pass % 4 < 2 ? Math.max(desired, boundary + 1) : Math.min(desired, boundary - 1);
        boundary = col[n];
      }
    }
  }
  const used = [...new Set(col)].sort((a, b) => a - b);
  col = col.map((c) => used.indexOf(c));
  if (crossingCount(edges, layer, col) >= crossingCount(edges, layer, dfs)) col = dfs;
  return { layer, col };
}

function move(unit: Unit, pos: Pt) {
  const dx = pos.x - unit.x, dy = pos.y - unit.y;
  for (const n of unit.members) { n.centerX = round(n.centerX + dx); n.centerY = round(n.centerY + dy); }
  unit.x = pos.x; unit.y = pos.y;
}
const box = (u: Unit): Rect => ({ x: u.x - u.width / 2, y: u.y - u.height / 2, width: u.width, height: u.height });
const overlap = (a: Rect, b: Rect, gap = 28) => a.x < b.x + b.width + gap && a.x + a.width + gap > b.x && a.y < b.y + b.height + gap && a.y + a.height + gap > b.y;

/** ノードを作成・削除せず、GraphId / Xref / Group / 未対応 XML を維持する。 */
export function autoLayout(p: Pathway): void {
  if (!Object.keys(p.nodes).length) return;
  const units = new Map<string, Unit>(), refs = new Map<string, string>();
  for (const n of Object.values(p.nodes).sort((a, b) => a.graphId.localeCompare(b.graphId))) {
    const key = n.groupRef && p.groups[n.groupRef] ? `group:${n.groupRef}` : `node:${n.graphId}`;
    if (!units.has(key)) units.set(key, { id: key, members: [], x: 0, y: 0, width: 0, height: 0 });
    units.get(key)!.members.push(n); refs.set(n.graphId, key);
  }
  for (const g of Object.values(p.groups)) if (g.graphId && units.has(`group:${g.groupId}`)) refs.set(g.graphId, `group:${g.groupId}`);
  for (const unit of units.values()) {
    const rects = unit.members.map(nodeRect);
    const minX = Math.min(...rects.map((r) => r.x)), minY = Math.min(...rects.map((r) => r.y));
    unit.width = Math.max(...rects.map((r) => r.x + r.width)) - minX + 16;
    unit.height = Math.max(...rects.map((r) => r.y + r.height)) - minY + 16;
    unit.x = minX + (unit.width - 16) / 2; unit.y = minY + (unit.height - 16) / 2;
  }
  const origins = new Map([...units].map(([id, u]) => [id, { x: u.x, y: u.y }]));
  const interactions = Object.values(p.interactions).sort((a, b) => a.graphId.localeCompare(b.graphId));
  const direct: [string, string][] = [], attached = new Map<string, string[]>(), primary = new Set<string>();
  for (const it of interactions) {
    if (it.points.length < 2) continue;
    const start = it.points[0].graphRef ?? '', end = it.points[it.points.length - 1].graphRef ?? '';
    const a = refs.get(start), b = refs.get(end);
    if (a && b && a !== b && !regulatory(it)) {
      const reversed = Boolean(it.startArrowHead) && !it.arrowHead;
      direct.push(reversed ? [b, a] : [a, b]); primary.add(a); primary.add(b);
    }
    for (const [unit, anchor] of [[a, end], [b, start]] as const) if (unit && p.anchors[anchor]) {
      if (!attached.has(unit)) attached.set(unit, []);
      attached.get(unit)!.push(anchor);
    }
  }
  const ids = sorted(units.keys()).filter((id) => !attached.has(id) || primary.has(id));
  const succ = new Map(ids.map((id) => [id, [] as string[]]));
  for (const [a, b] of direct) if (!succ.get(a)!.includes(b)) succ.get(a)!.push(b);
  for (const neighbors of succ.values()) neighbors.sort();
  const cs = components(ids, succ).map((group) => localComponent(group, succ, units));
  const componentOf = new Map(cs.flatMap((c, i) => c.ids.map((id) => [id, i] as const)));
  if (cs.length) {
    const edgeKeys = new Set<string>(), edges: [number, number][] = [];
    for (const [a, b] of direct) {
      const ca = componentOf.get(a)!, cb = componentOf.get(b)!;
      if (ca !== cb && !edgeKeys.has(`${ca}:${cb}`)) { edges.push([ca, cb]); edgeKeys.add(`${ca}:${cb}`); }
    }
    edges.sort(([a, b], [c, d]) => a - c || b - d);
    const { layer, col } = layered(cs, edges);
    const widths = Array.from({ length: Math.max(...col) + 1 }, () => 0);
    const heights = Array.from({ length: Math.max(...layer) + 1 }, () => 0);
    cs.forEach((c, i) => { widths[col[i]] = Math.max(widths[col[i]], c.width); heights[layer[i]] = Math.max(heights[layer[i]], c.height); });
    const centers = (sizes: number[], gap: number) => {
      let offset = 80;
      return sizes.map((size) => { const c = offset + size / 2; offset += size + gap; return c; });
    };
    const xs = centers(widths, 280), ys = centers(heights, 160);
    cs.forEach((c, i) => c.ids.forEach((id) => {
      const local = c.positions.get(id)!;
      move(units.get(id)!, { x: xs[col[i]] + local.x, y: ys[layer[i]] + local.y });
    }));
  }

  const oldPoints = new Map(interactions.map((it) => [it.graphId, it.points.map((pt) => ({ ...pt }))]));
  // 古い折れ点を新しい端点間へ移す。属性や GraphRef は残す。
  function refresh() {
    const done = new Set<string>(), active = new Set<string>();
    function update(it: Interaction) {
      if (done.has(it.graphId) || active.has(it.graphId) || it.points.length < 2) return;
      active.add(it.graphId);
      for (const pt of it.points) {
        const a = pt.graphRef && p.anchors[pt.graphRef];
        const parent = a && p.interactions[a.interactionId];
        if (parent) update(parent);
      }
      const old = oldPoints.get(it.graphId)!;
      const endpoints = [0, it.points.length - 1];
      const rectFor = (ref: string): Rect | undefined => {
        const n = p.nodes[ref], g = Object.values(p.groups).find((v) => v.graphId === ref);
        return n ? nodeRect(n) : g ? groupRect(p, g) : undefined;
      };
      for (const i of endpoints) {
        const pt = it.points[i], opposite = i === 0 ? it.points.length - 1 : 0;
        const other = it.points[opposite];
        if (!pt.graphRef) {
          const key = other.graphRef && refs.get(other.graphRef);
          if (key) {
            const u = units.get(key)!, origin = origins.get(key)!;
            pt.x = round(old[i].x + u.x - origin.x); pt.y = round(old[i].y + u.y - origin.y);
          }
          continue;
        }
        const r = rectFor(pt.graphRef);
        const targetRect = other.graphRef && rectFor(other.graphRef);
        const target = targetRect ? { x: targetRect.x + targetRect.width / 2, y: targetRect.y + targetRect.height / 2 }
          : (other.graphRef && resolveRef(p, other.graphRef, other.relX, other.relY)) || other;
        if (r) {
          const dx = target.x - (r.x + r.width / 2), dy = target.y - (r.y + r.height / 2);
          const t = Math.max(Math.abs(dx) / (r.width / 2), Math.abs(dy) / (r.height / 2));
          if (t > 0) { pt.relX = dx / (r.width / 2) / t; pt.relY = dy / (r.height / 2) / t; }
        }
        const pos = resolveRef(p, pt.graphRef, pt.relX, pt.relY);
        if (pos) { pt.x = round(pos.x); pt.y = round(pos.y); }
      }
      const first = it.points[0], last = it.points[it.points.length - 1];
      it.points.slice(1, -1).forEach((pt, i) => {
        if (!pt.graphRef) {
          const t = (i + 1) / (it.points.length - 1);
          pt.x = round(first.x + (last.x - first.x) * t); pt.y = round(first.y + (last.y - first.y) * t);
        } else {
          const pos = resolveRef(p, pt.graphRef, pt.relX, pt.relY);
          if (pos) { pt.x = round(pos.x); pt.y = round(pos.y); }
        }
      });
      active.delete(it.graphId); done.add(it.graphId);
    }
    for (const it of interactions) update(it);
  }
  refresh();
  const occupied = ids.map((id) => box(units.get(id)!));
  // Label / Shape は移動しないが、既存の描画領域を避ける。
  for (const xml of [...(p.rawXml.Label ?? []), ...(p.rawXml.Shape ?? [])]) {
    const el = new DOMParser().parseFromString(xml, 'application/xml').querySelector('Graphics');
    if (!el) continue;
    const x = Number(el.getAttribute('CenterX')), y = Number(el.getAttribute('CenterY'));
    const width = Number(el.getAttribute('Width')), height = Number(el.getAttribute('Height'));
    if ([x, y, width, height].every(Number.isFinite)) occupied.push({ x: x - width / 2, y: y - height / 2, width, height });
  }
  const auxOrder: string[] = [], visited = new Set<string>();
  function orderAux(id: string) {
    if (visited.has(id) || primary.has(id) || !attached.has(id)) return;
    visited.add(id);
    for (const anchor of attached.get(id)!) {
      const parent = p.interactions[p.anchors[anchor].interactionId];
      for (const pt of parent?.points ?? []) {
        const dependency = pt.graphRef && refs.get(pt.graphRef);
        if (dependency && dependency !== id) orderAux(dependency);
      }
    }
    auxOrder.push(id);
  }
  sorted(attached.keys()).forEach(orderAux);
  for (const id of auxOrder) {
    const unit = units.get(id)!;
    const targets = attached.get(id)!.map((a) => anchorPoint(p, p.anchors[a])).filter((pt): pt is Pt => Boolean(pt));
    const target = targets[0] ?? { x: 80, y: 80 };
    let angle = 0;
    const a = p.anchors[attached.get(id)![0]], it = a && p.interactions[a.interactionId];
    const endUnit = it && refs.get(it.points[0]?.graphRef ?? '');
    const c = endUnit ? componentOf.get(endUnit) : undefined;
    if (c !== undefined && cs[c].ids.length >= 3) {
      const center = cs[c].ids.map((key) => units.get(key)!);
      angle = Math.atan2(target.y - center.reduce((s, u) => s + u.y, 0) / center.length, target.x - center.reduce((s, u) => s + u.x, 0) / center.length);
    }
    let pos = target;
    // まず近傍の左右、次に上下・外側へ探索。最後の候補は必ず占有領域の外。
    const step = Math.max(100, unit.height + 40);
    let found = false;
    for (let shell = 0; shell < 32 && !found; shell++) for (const sign of [1, -1]) {
      for (const shift of [0, -1, 1, -2, 2]) {
        const distance = unit.width / 2 + 100 + shell * 100;
        pos = { x: target.x + sign * distance * Math.cos(angle) - shift * step * Math.sin(angle), y: target.y + sign * distance * Math.sin(angle) + shift * step * Math.cos(angle) };
        const r = { x: pos.x - unit.width / 2, y: pos.y - unit.height / 2, width: unit.width, height: unit.height };
        if (!occupied.some((other) => overlap(r, other))) { found = true; break; }
      }
      if (found) break;
    }
    if (!found) pos = { x: Math.max(80, ...occupied.map((r) => r.x + r.width)) + unit.width / 2 + 80, y: target.y };
    move(unit, pos); occupied.push(box(unit));
    refresh();
  }
  const minX = Math.min(...[...units.values()].map((u) => u.x - u.width / 2));
  const minY = Math.min(...[...units.values()].map((u) => u.y - u.height / 2));
  const dx = Math.max(0, 60 - minX), dy = Math.max(0, 60 - minY);
  for (const unit of units.values()) move(unit, { x: unit.x + dx, y: unit.y + dy });
  refresh();
  recomputePoints(p);
  const allPoints = interactions.flatMap((it) => it.points);
  p.boardWidth = Math.max(p.boardWidth, 800, ...[...units.values()].map((u) => Math.ceil(u.x + u.width / 2 + 80)), ...allPoints.map((pt) => Math.ceil(pt.x + 80)));
  p.boardHeight = Math.max(p.boardHeight, 600, ...[...units.values()].map((u) => Math.ceil(u.y + u.height / 2 + 80)), ...allPoints.map((pt) => Math.ceil(pt.y + 80)));
}
