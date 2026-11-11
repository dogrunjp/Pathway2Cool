// txt2gpml のブロック形式を既存の Pathway モデルへ読み込む。
import { addAnchor, addInteraction, addNode } from './commands';
import { nearestPort } from './attributes';
import { anchorPoint, recomputePoints, resolveRef } from './geometry';
import { newGraphId } from './ids';
import { emptyPathway, type Pathway } from './types';

type Row = Record<string, string>;

/** CSV/TSV。引用符内の区切り・改行・二重引用符を保持する。 */
function records(text: string): string[][] {
  const header = text.split('\n').find((line) => line.trim() && !line.trim().startsWith('#')) ?? '';
  const separator = header.includes('\t') ? '\t' : ',';
  const result: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (quoted && text[i + 1] === '"') { cell += '"'; i++; }
      else if (quoted || !cell.trim()) quoted = !quoted;
      else throw new Error('Unexpected quote in a field.');
    } else if (!quoted && (c === separator || c === '\n')) {
      row.push(cell.trim()); cell = '';
      if (c === '\n') { result.push(row); row = []; }
    } else cell += c;
  }
  if (quoted) throw new Error('Unclosed quoted field.');
  if (cell || row.length) { row.push(cell.trim()); result.push(row); }
  return result;
}

export function parseTxt(text: string): Pathway {
  const blocks = new Map<string, Row[]>();
  let section = '', headers: string[] = [];
  for (const cells of records(text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n'))) {
    if (cells.every((v) => !v)) continue;
    if (cells.length === 1 && cells[0].startsWith('#')) {
      const name = cells[0].slice(1).trim().toLowerCase();
      if (!['pathway', 'nodes', 'interactions', 'anchors', 'groups'].includes(name)) {
        throw new Error(`Unknown section: ${cells[0]}`);
      }
      if (blocks.has(name)) throw new Error(`Duplicate section: # ${name}`);
      section = name; headers = []; blocks.set(name, []); continue;
    }
    if (!section) throw new Error('Expected a txt2gpml section such as # nodes.');
    if (!headers.length) {
      headers = cells.map((v) => {
        const key = v.replace(/^\[|\]$/g, '');
        return key.toLowerCase().startsWith('attr:') ? `attr:${key.slice(5)}` : key.toLowerCase();
      });
      if (new Set(headers).size !== headers.length || headers.some((v) => !v)) throw new Error(`Invalid headers in # ${section}.`);
    } else {
      if (cells.length > headers.length) throw new Error(`Too many fields in # ${section}. Quote labels containing commas.`);
      blocks.get(section)!.push(Object.fromEntries(headers.map((key, i) => [key, cells[i] ?? ''])));
    }
  }
  if (!blocks.get('nodes')?.length) throw new Error('The # nodes section must contain at least one node.');
  const p = emptyPathway();
  const ids = new Set<string>();
  // 明示された ID を先に予約し、自動採番との衝突も防ぐ。
  for (const [kind, rows] of blocks) for (const r of rows) {
    if (kind === 'pathway') continue;
    if (r.graphid) {
      if (ids.has(r.graphid) || ['__proto__', 'constructor', 'prototype'].includes(r.graphid)) throw new Error(`Duplicate or invalid GraphId: ${r.graphid}`);
      ids.add(r.graphid);
    }
  }
  const id = (r: Row) => {
    if (r.graphid) return r.graphid;
    const value = newGraphId(p, Math.random, ids);
    ids.add(value); return value;
  };
  const number = (r: Row, key: string, fallback: number, min = -Infinity) => {
    if (!r[key]) return fallback;
    const value = Number(r[key]);
    if (!Number.isFinite(value) || value < min) throw new Error(`Invalid ${key}: ${r[key]}`);
    return value;
  };
  const attrs = (r: Row, kind: 'node' | 'interaction') => {
    const values: Record<string, string> = {};
    for (const [key, value] of Object.entries(r)) if (key.startsWith('attr:') && key.length > 5) {
      const name = key.slice(5);
      if (!p.customKeys[kind].includes(name)) p.customKeys[kind].push(name);
      if (value) Object.defineProperty(values, name, { value, enumerable: true, writable: true, configurable: true });
    }
    return values;
  };
  const info = blocks.get('pathway') ?? [];
  if (info.length > 1) throw new Error('# pathway must contain only one row.');
  if (info[0]) {
    p.name = info[0].name || p.name; p.organism = info[0].organism || '';
    p.author = info[0].author || ''; p.dataSource = info[0]['data-source'] || '';
  }
  const nodeRows = blocks.get('nodes')!;
  const fixed = new Set<string>();
  nodeRows.forEach((r, i) => {
    if (!r.label) throw new Error('A node is missing Label.');
    const generated = addNode(p, r.biologicaltype || 'Metabolite', { x: 180 + (i % 4) * 200, y: 100 + Math.floor(i / 4) * 100 }, r.label.replace(/\\n/g, '\n'));
    const n = p.nodes[generated]; delete p.nodes[generated]; n.graphId = id(r); p.nodes[n.graphId] = n;
    n.centerX = number(r, 'centerx', n.centerX); n.centerY = number(r, 'centery', n.centerY);
    if (r.centerx || r.centery) fixed.add(n.graphId);
    n.width = number(r, 'width', Math.max(n.width, ...n.textLabel.split('\n').map((v) => v.length * 7 + 20)), 1);
    n.height = number(r, 'height', Math.max(n.height, n.textLabel.split('\n').length * 14 + 8), 1);
    n.color = (r.color || n.color).replace(/^#/, ''); n.groupRef = r.groupref || '';
    n.xref = { database: r.xref_db || '', id: r.xref_id || '' }; n.attributes = attrs(r, 'node');
  });
  for (const r of blocks.get('groups') ?? []) {
    if (!r.groupid || Object.hasOwn(p.groups, r.groupid) || ['__proto__', 'constructor', 'prototype'].includes(r.groupid)) throw new Error('Missing, duplicate or invalid GroupId.');
    p.groups[r.groupid] = { groupId: r.groupid, graphId: id(r), style: r.style || 'Group' };
  }
  for (const n of Object.values(p.nodes)) if (n.groupRef && !Object.hasOwn(p.groups, n.groupRef)) throw new Error(`Unknown GroupRef: ${n.groupRef}`);
  for (const r of blocks.get('interactions') ?? []) {
    if (!r.start_point || !r.end_point) throw new Error('An interaction is missing start_point or end_point.');
    const generated = addInteraction(p, r.biologicaltype || 'mim-conversion', { x: 0, y: 0 }, { x: 0, y: 0 });
    const it = p.interactions[generated]; delete p.interactions[generated]; it.graphId = id(r); p.interactions[it.graphId] = it;
    it.points[0].graphRef = r.start_point; it.points[1].graphRef = r.end_point;
    it.startArrowHead = r.startarrowhead || ''; it.connectorType = r.connectortype || 'Straight';
    it.lineStyle = r.linestyle || 'Solid'; it.attributes = attrs(r, 'interaction');
  }
  for (const r of blocks.get('anchors') ?? []) {
    if (!Object.hasOwn(p.interactions, r.interaction)) throw new Error(`Unknown anchor interaction: ${r.interaction || '(empty)'}`);
    const position = number(r, 'position', 0.5, 0);
    if (position > 1) throw new Error('Anchor position must be between 0 and 1.');
    const generated = addAnchor(p, r.interaction, position);
    const a = p.anchors[generated]; delete p.anchors[generated]; a.graphId = id(r); p.anchors[a.graphId] = a;
  }
  for (const it of Object.values(p.interactions)) for (const pt of it.points) {
    const ref = pt.graphRef!;
    const exists = Object.hasOwn(p.nodes, ref) || Object.hasOwn(p.anchors, ref) || Object.values(p.groups).some((g) => g.graphId === ref);
    if (!exists || !resolveRef(p, ref, 0, 0)) throw new Error(`Unknown or empty endpoint: ${pt.graphRef}`);
  }
  // 主経路を幅優先で縦に並べる。循環・独立成分も一度だけ訪問する。
  const edges = Object.values(p.interactions).filter((it) => p.nodes[it.points[0].graphRef!] && p.nodes[it.points[1].graphRef!]);
  const nodes = Object.keys(p.nodes), incoming = new Set(edges.map((it) => it.points[1].graphRef!));
  const visited = new Set<string>(), lanes = new Map<number, number>();
  const queue: [string, number][] = nodes.filter((n) => !incoming.has(n)).map((n) => [n, 0]);
  for (const root of nodes) {
    if (!visited.has(root) && !queue.length) queue.push([root, 0]);
    while (queue.length) {
      const [key, level] = queue.shift()!;
      if (visited.has(key)) continue;
      visited.add(key);
      const lane = lanes.get(level) ?? 0; lanes.set(level, lane + 1);
      if (!fixed.has(key)) { p.nodes[key].centerX = 180 + lane * 220; p.nodes[key].centerY = 100 + level * 110; }
      for (const it of edges) if (it.points[0].graphRef === key) queue.push([it.points[1].graphRef!, level + 1]);
    }
  }
  recomputePoints(p);
  // 酵素は接続する Anchor の横へ配置する。
  const enzymeLanes = new Map<string, number>();
  for (const it of Object.values(p.interactions)) {
    const n = p.nodes[it.points[0].graphRef!], a = p.anchors[it.points[1].graphRef!];
    if (n && a && !fixed.has(n.graphId)) {
      const pos = anchorPoint(p, a)!; const lane = enzymeLanes.get(a.graphId) ?? 0;
      n.centerX = pos.x + 180; n.centerY = pos.y + lane * 60; enzymeLanes.set(a.graphId, lane + 1);
    }
  }
  recomputePoints(p);
  for (const it of Object.values(p.interactions)) for (const [index, pt] of it.points.entries()) {
    const n = p.nodes[pt.graphRef!];
    if (n) Object.assign(pt, nearestPort(n, it.points[index === 0 ? 1 : 0]));
  }
  recomputePoints(p);
  p.boardWidth = Math.max(800, ...Object.values(p.nodes).map((n) => n.centerX + n.width / 2 + 80));
  p.boardHeight = Math.max(600, ...Object.values(p.nodes).map((n) => n.centerY + n.height / 2 + 80));
  return p;
}
