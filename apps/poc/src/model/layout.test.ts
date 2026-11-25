import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { addAnchor, addInteraction, addNode, setEndpoint } from './commands';
import { nodeRect, recomputePoints, resolveRef } from './geometry';
import { parseGpml, serializeGpml } from './gpml';
import { autoLayout } from './layout';
import { parseTxt } from './txt';
import { emptyPathway, type Pathway } from './types';

const fixture = () => parseGpml(readFileSync('src/model/fixtures/layout-ring.gpml', 'utf8'));
const positions = (p: Pathway) => Object.fromEntries(Object.values(p.nodes).map((n) => [n.graphId, [n.centerX, n.centerY]]));
function graph(ids: string[], edges: [string, string][]) {
  const p = emptyPathway();
  for (const id of ids) {
    const key = addNode(p, 'Metabolite', { x: 400, y: 400 }, id);
    const n = p.nodes[key]; delete p.nodes[key]; n.graphId = id; p.nodes[id] = n;
  }
  for (const [a, b] of edges) connect(p, a, b);
  recomputePoints(p);
  return p;
}
function connect(p: Pathway, a: string, b: string, type = 'mim-conversion') {
  const id = addInteraction(p, type, { x: 0, y: 0 }, { x: 0, y: 0 });
  setEndpoint(p, id, 'start', { kind: 'ref', graphRef: a, relX: 0, relY: 1 });
  setEndpoint(p, id, 'end', { kind: 'ref', graphRef: b, relX: 0, relY: -1 });
  return id;
}
function checkEndpoints(p: Pathway) {
  for (const it of Object.values(p.interactions)) for (const pt of it.points) {
    expect(Number.isFinite(pt.x) && Number.isFinite(pt.y)).toBe(true);
    if (!pt.graphRef) continue;
    const resolved = resolveRef(p, pt.graphRef, pt.relX, pt.relY);
    if (resolved) { expect(pt.x).toBeCloseTo(resolved.x, 1); expect(pt.y).toBeCloseTo(resolved.y, 1); }
  }
}
function checkBoxes(p: Pathway) {
  const nodes = Object.values(p.nodes);
  for (let i = 0; i < nodes.length; i++) {
    const a = nodeRect(nodes[i]);
    expect(a.x).toBeGreaterThanOrEqual(0); expect(a.y).toBeGreaterThanOrEqual(0);
    expect(a.x + a.width).toBeLessThanOrEqual(p.boardWidth);
    expect(a.y + a.height).toBeLessThanOrEqual(p.boardHeight);
    for (let j = i + 1; j < nodes.length; j++) {
      const b = nodeRect(nodes[j]);
      expect(a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y,
        `${nodes[i].graphId} overlaps ${nodes[j].graphId}`).toBe(false);
    }
  }
}
// 配置以外のモデル情報が変化していないことを確認する。
function content(p: Pathway) {
  return {
    ...p, boardWidth: 0, boardHeight: 0,
    nodes: Object.fromEntries(Object.entries(p.nodes).map(([id, n]) => [id, { ...n, centerX: 0, centerY: 0 }])),
    interactions: Object.fromEntries(Object.entries(p.interactions).map(([id, it]) => [id, {
      ...it, points: it.points.map((pt) => ({ ...pt, x: 0, y: 0, relX: 0, relY: 0 })),
    }])),
  };
}

describe('experimental layered/ring layout', () => {
  it('uses the longest path at a merge and separates branch boxes of different sizes', () => {
    const p = graph(['a', 'b', 'c', 'd', 'e', 'isolated'], [['a', 'b'], ['b', 'c'], ['c', 'd'], ['a', 'd'], ['b', 'e']]);
    p.nodes.e.width = 460; p.nodes.c.height = 170;
    autoLayout(p);
    expect(p.nodes.a.centerY).toBeLessThan(p.nodes.b.centerY);
    expect(p.nodes.b.centerY).toBeLessThan(p.nodes.c.centerY);
    expect(p.nodes.c.centerY).toBeLessThan(p.nodes.d.centerY);
    checkBoxes(p); checkEndpoints(p);
  });

  it('places a cycle on a circle, feeders above it and exits below it', () => {
    const p = fixture(); autoLayout(p);
    const ring = ['a', 'b', 'c'].map((id) => p.nodes[id]);
    const cx = ring.reduce((s, n) => s + n.centerX, 0) / 3, cy = ring.reduce((s, n) => s + n.centerY, 0) / 3;
    const radii = ring.map((n) => Math.hypot(n.centerX - cx, n.centerY - cy));
    expect(Math.max(...radii) - Math.min(...radii)).toBeLessThan(0.02);
    expect(p.nodes.feed.centerY).toBeLessThan(Math.min(...ring.map((n) => n.centerY)));
    expect(p.nodes.exit.centerY).toBeGreaterThan(Math.max(...ring.map((n) => n.centerY)));
    checkBoxes(p); checkEndpoints(p);
  });

  it('preserves annotations, groups, IDs, point attributes, and anchor positions through GPML export', () => {
    const p = fixture(), before = content(p);
    const offset = p.nodes.gene2.centerY - p.nodes.gene1.centerY;
    p.interactions.bc.points[1].extra = { ArrowHead: 'Line', Future: 'preserve' };
    before.interactions.bc.points[1].extra = { ArrowHead: 'Line', Future: 'preserve' };
    autoLayout(p);
    expect(content(p)).toEqual(before);
    expect(p.nodes.gene2.centerY - p.nodes.gene1.centerY).toBe(offset);
    expect(p.nodes.gene1.centerX).toBe(p.nodes.gene2.centerX);
    const back = parseGpml(serializeGpml(p));
    expect(positions(back)).toEqual(positions(p));
    expect(back.anchors).toEqual(p.anchors);
    expect(back.groups).toEqual(p.groups);
    expect(back.interactions.bc.points[1].extra).toEqual(p.interactions.bc.points[1].extra);
    checkEndpoints(back);
  });

  it('is deterministic across insertion order and repeated application', () => {
    const p = fixture(), q = fixture();
    q.nodes = Object.fromEntries(Object.entries(q.nodes).reverse());
    q.interactions = Object.fromEntries(Object.entries(q.interactions).reverse());
    autoLayout(p); autoLayout(q);
    expect(positions(q)).toEqual(positions(p));
    const first = positions(p); autoLayout(p);
    expect(positions(p)).toEqual(first);
  });

  it('handles two-node reversible cycles and fused rings without coincident nodes', () => {
    for (const edges of [
      [['a', 'b'], ['b', 'a']],
      [['a', 'b'], ['b', 'c'], ['c', 'a'], ['b', 'd'], ['d', 'a']],
    ] as [string, string][][]) {
      const p = graph([...new Set(edges.flat())], edges); autoLayout(p); checkBoxes(p); checkEndpoints(p);
    }
  });

  it('honors a start-only arrow and keeps reversible arrowheads', () => {
    const p = graph(['a', 'b'], [['a', 'b']]);
    const it = Object.values(p.interactions)[0]; it.startArrowHead = 'mim-conversion'; it.arrowHead = '';
    autoLayout(p); expect(p.nodes.b.centerY).toBeLessThan(p.nodes.a.centerY);
    it.arrowHead = 'mim-conversion'; autoLayout(p);
    expect(it.startArrowHead).toBe('mim-conversion'); expect(it.arrowHead).toBe('mim-conversion');
  });

  it('recomputes chained anchors even when interactions are in reverse dependency order', () => {
    const p = graph(['a', 'b', 'c', 'd'], [['a', 'b']]);
    const ab = Object.values(p.interactions)[0].graphId;
    const first = addAnchor(p, ab, 0.34);
    const aux = connect(p, 'd', first);
    const second = addAnchor(p, aux, 0.66);
    connect(p, 'c', second, 'mim-catalysis');
    p.interactions = Object.fromEntries(Object.entries(p.interactions).reverse());
    autoLayout(p); checkBoxes(p); checkEndpoints(p);
    const firstPositions = positions(p); autoLayout(p); expect(positions(p)).toEqual(firstPositions);
  });

  it('retains free endpoints and metadata on existing bends without leaving stale coordinates', () => {
    const p = graph(['a', 'b'], [['a', 'b']]);
    const dangling = addInteraction(p, 'Arrow', { x: 0, y: 0 }, { x: 600, y: 600 });
    setEndpoint(p, dangling, 'start', { kind: 'ref', graphRef: 'a', relX: 1, relY: 0 });
    const before = content(p); autoLayout(p);
    expect(content(p)).toEqual(before); checkEndpoints(p);
    expect(p.interactions[dangling].points[1].graphRef).toBeUndefined();
    const firstPoints = structuredClone(p.interactions[dangling].points);
    autoLayout(p); expect(p.interactions[dangling].points).toEqual(firstPoints);
  });

  it('handles empty and disconnected pathways', () => {
    const p = emptyPathway(); autoLayout(p); expect(p).toEqual(emptyPathway());
    const q = graph(['a', 'b', 'c'], []); autoLayout(q); checkBoxes(q);
  });

  for (const name of ['simple_pathway', 'anthocyanin_biosynthetic_pathway']) {
    it(`lays out the existing ${name} text sample and exports connected GPML`, () => {
      const p = parseTxt(readFileSync(`src/model/fixtures/${name}.txt`, 'utf8'));
      const before = content(p); autoLayout(p);
      expect(content(p)).toEqual(before); checkBoxes(p); checkEndpoints(parseGpml(serializeGpml(p)));
    });
  }

  it('lays out a 500-node branched graph', () => {
    const ids = Array.from({ length: 500 }, (_, i) => `n${String(i).padStart(3, '0')}`);
    const p = graph(ids, ids.slice(1).map((id, i) => [ids[Math.floor(i / 2)], id]));
    autoLayout(p); checkBoxes(p); checkEndpoints(p);
  });

  for (const file of [
    '/Users/oec/Desktop/docs/qp/src/wikipathways-database/pathways/WP550/WP550.gpml',
    '/Users/oec/Dropbox/workspace/qps/qpx/gpml/Bmori_glycolysis_gene.gpml',
    '/Users/oec/Dropbox/workspace/qps/qpx/gpml/Bmori_ecdysone_biosynthesis_gene.gpml',
  ]) {
    it.skipIf(!existsSync(file))(`preserves real GPML content: ${file.split('/').pop()}`, () => {
      const p = parseGpml(readFileSync(file, 'utf8')), before = content(p);
      autoLayout(p); expect(content(p)).toEqual(before);
      const back = parseGpml(serializeGpml(p));
      expect(positions(back)).toEqual(positions(p)); checkEndpoints(back);
    });
  }
});
