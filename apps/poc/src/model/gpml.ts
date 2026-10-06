// GPML 2013a の読み込み・書き出し（PoC 版）。
// モデル化していない要素は生 XML として保持し、書き出し時にスキーマの順序で戻す。

import { newGraphId } from './ids';
import { emptyPathway, type DataNode, type Interaction, type InteractionPoint, type Pathway } from './types';

export const GPML_NS = 'http://pathvisio.org/GPML/2013a';

/** GPML 2013a のスキーマで、Pathway 直下の要素が並ぶ順序 */
const PATHWAY_CHILD_ORDER = [
  'Comment',
  'BiopaxRef',
  'Graphics',
  'DataNode',
  'State',
  'Interaction',
  'GraphicalLine',
  'Label',
  'Shape',
  'Group',
  'InfoBox',
  'Legend',
  'Biopax',
];

// ---------- 読み込み ----------

const children = (el: Element) => Array.from(el.children);
const num = (v: string | null, fallback: number) => {
  const n = Number(v);
  return v !== null && v !== '' && Number.isFinite(n) ? n : fallback;
};

function rawXml(el: Element): string {
  return new XMLSerializer().serializeToString(el).replaceAll(` xmlns="${GPML_NS}"`, '');
}

export function parseGpml(text: string): Pathway {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  const err = doc.getElementsByTagName('parsererror')[0];
  if (err) throw new Error(`XML として読めません: ${err.textContent?.slice(0, 200)}`);
  const root = doc.documentElement;
  if (root.localName !== 'Pathway') throw new Error('ルート要素が Pathway ではありません');
  if (root.namespaceURI !== GPML_NS) {
    throw new Error(`GPML 2013a（${GPML_NS}）ではありません: ${root.namespaceURI ?? '名前空間なし'}`);
  }

  const p = emptyPathway();
  p.name = root.getAttribute('Name') ?? '';
  p.organism = root.getAttribute('Organism') ?? '';
  for (const a of Array.from(root.attributes)) {
    if (a.name === 'Name' || a.name === 'Organism' || a.name.startsWith('xmlns')) continue;
    p.rawPathwayAttrs[a.name] = a.value;
  }

  // GraphId を持たない要素には読み込み時に ID を振る（requirements.md 5 章）。
  // 後ろに出てくる要素の ID と衝突しないよう、先に文書中の ID をすべて予約する
  const reserved = new Set<string>();
  for (const e of Array.from(doc.getElementsByTagName('*'))) {
    for (const name of ['GraphId', 'GroupId']) {
      const v = e.getAttribute(name);
      if (v) reserved.add(v);
    }
  }
  const assignId = () => {
    const id = newGraphId(p, Math.random, reserved);
    reserved.add(id);
    return id;
  };
  const pushRaw = (tag: string, xml: string) => (p.rawXml[tag] ??= []).push(xml);

  for (const el of children(root)) {
    switch (el.localName) {
      case 'Graphics':
        p.boardWidth = num(el.getAttribute('BoardWidth'), p.boardWidth);
        p.boardHeight = num(el.getAttribute('BoardHeight'), p.boardHeight);
        break;
      case 'DataNode': {
        const n = parseDataNode(el, p);
        n.graphId ||= assignId();
        p.nodes[n.graphId] = n;
        break;
      }
      case 'Interaction': {
        const it = parseInteraction(el, p, assignId);
        p.interactions[it.graphId] = it;
        break;
      }
      case 'Group': {
        const groupId = el.getAttribute('GroupId');
        if (groupId) {
          p.groups[groupId] = {
            groupId,
            graphId: el.getAttribute('GraphId') ?? undefined,
            style: el.getAttribute('Style') ?? 'None',
            rawXml: rawXml(el),
          };
        } else {
          pushRaw('Group', rawXml(el));
        }
        break;
      }
      default:
        pushRaw(el.localName, rawXml(el));
    }
  }
  return p;
}

/** Comment / Attribute 以外の子要素（BiopaxRef など）を生 XML で集める */
function collectCommon(el: Element, p: Pathway, kind: 'node' | 'interaction') {
  let comment = '';
  const attributes: Record<string, string> = {};
  const extraXml: string[] = [];
  for (const c of children(el)) {
    if (c.localName === 'Comment' && comment === '' && !c.getAttribute('Source')) {
      comment = c.textContent ?? '';
    } else if (c.localName === 'Attribute') {
      const key = c.getAttribute('Key') ?? '';
      attributes[key] = c.getAttribute('Value') ?? '';
      if (!p.customKeys[kind].includes(key)) p.customKeys[kind].push(key);
    } else if (c.localName !== 'Graphics' && c.localName !== 'Xref') {
      extraXml.push(rawXml(c));
    }
  }
  const xref = children(el).find((c) => c.localName === 'Xref');
  return {
    comment,
    attributes,
    extraXml,
    xref: { database: xref?.getAttribute('Database') ?? '', id: xref?.getAttribute('ID') ?? '' },
  };
}

function parseDataNode(el: Element, p: Pathway): DataNode {
  const g = children(el).find((c) => c.localName === 'Graphics');
  const attr = (name: string) => g?.getAttribute(name) ?? null;
  const zOrder = attr('ZOrder');
  return {
    graphId: el.getAttribute('GraphId') ?? '',
    textLabel: el.getAttribute('TextLabel') ?? '',
    type: el.getAttribute('Type') ?? 'Unknown',
    groupRef: el.getAttribute('GroupRef') ?? '',
    centerX: num(attr('CenterX'), 0),
    centerY: num(attr('CenterY'), 0),
    width: num(attr('Width'), 80),
    height: num(attr('Height'), 20),
    color: attr('Color') ?? '',
    fillColor: attr('FillColor') ?? '',
    fontSize: num(attr('FontSize'), 10),
    fontWeight: attr('FontWeight') ?? 'Normal',
    shapeType: attr('ShapeType') ?? 'Rectangle',
    valign: attr('Valign') ?? 'Middle',
    zOrder: zOrder === null ? undefined : num(zOrder, 0),
    ...collectCommon(el, p, 'node'),
  };
}

function parseInteraction(el: Element, p: Pathway, assignId: () => string): Interaction {
  const g = children(el).find((c) => c.localName === 'Graphics');
  const attr = (name: string) => g?.getAttribute(name) ?? null;
  const pointEls = g ? children(g).filter((c) => c.localName === 'Point') : [];
  const points: InteractionPoint[] = pointEls.map((pt) => {
    const ref = pt.getAttribute('GraphRef');
    return {
      ...(ref ? { graphRef: ref } : {}),
      relX: num(pt.getAttribute('RelX'), 0),
      relY: num(pt.getAttribute('RelY'), 0),
      x: num(pt.getAttribute('X'), 0),
      y: num(pt.getAttribute('Y'), 0),
    };
  });
  while (points.length < 2) points.push({ relX: 0, relY: 0, x: 0, y: 0 });
  const graphId = el.getAttribute('GraphId') || assignId();
  for (const a of g ? children(g).filter((c) => c.localName === 'Anchor') : []) {
    const id = a.getAttribute('GraphId') || assignId();
    p.anchors[id] = {
      graphId: id,
      interactionId: graphId,
      position: num(a.getAttribute('Position'), 0.5),
      shape: a.getAttribute('Shape') ?? 'None',
    };
  }
  const zOrder = attr('ZOrder');
  return {
    graphId,
    points,
    startArrowHead: pointEls[0]?.getAttribute('ArrowHead') ?? '',
    arrowHead: pointEls[pointEls.length - 1]?.getAttribute('ArrowHead') ?? '',
    connectorType: attr('ConnectorType') ?? 'Straight',
    lineStyle: attr('LineStyle') ?? 'Solid',
    lineThickness: num(attr('LineThickness'), 1),
    color: attr('Color') ?? '',
    zOrder: zOrder === null ? undefined : num(zOrder, 0),
    ...collectCommon(el, p, 'interaction'),
  };
}

// ---------- 書き出し ----------

function esc(v: string): string {
  return v
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll('\n', '&#xA;')
    .replaceAll('\r', '&#xD;')
    .replaceAll('\t', '&#x9;');
}

function attrs(pairs: [string, string | number | undefined][]): string {
  return pairs
    .filter(([, v]) => v !== undefined && v !== '')
    .map(([k, v]) => ` ${k}="${esc(String(v))}"`)
    .join('');
}

function commonChildren(el: DataNode | Interaction): string[] {
  const out: string[] = [];
  if (el.comment) out.push(`    <Comment>${esc(el.comment).replaceAll('&#xA;', '\n')}</Comment>`);
  for (const xml of el.extraXml) out.push(`    ${xml}`);
  for (const [k, v] of Object.entries(el.attributes)) out.push(`    <Attribute${attrs([['Key', k], ['Value', v]])} />`);
  return out;
}

function writeDataNode(n: DataNode): string {
  const lines = [`  <DataNode${attrs([['TextLabel', n.textLabel], ['GraphId', n.graphId], ['Type', n.type], ['GroupRef', n.groupRef]])}>`];
  lines.push(...commonChildren(n));
  lines.push(
    `    <Graphics${attrs([
      ['CenterX', n.centerX],
      ['CenterY', n.centerY],
      ['Width', n.width],
      ['Height', n.height],
      ['ZOrder', n.zOrder],
      ['FontWeight', n.fontWeight === 'Bold' ? 'Bold' : undefined],
      ['FontSize', n.fontSize],
      ['Valign', n.valign],
      ['Color', n.color],
      ['FillColor', n.fillColor],
      ['ShapeType', n.shapeType],
    ])} />`,
  );
  lines.push(`    <Xref Database="${esc(n.xref.database)}" ID="${esc(n.xref.id)}" />`);
  lines.push('  </DataNode>');
  return lines.join('\n');
}

function writeInteraction(it: Interaction, p: Pathway): string {
  const lines = [`  <Interaction GraphId="${esc(it.graphId)}">`];
  lines.push(...commonChildren(it));
  lines.push(
    `    <Graphics${attrs([
      ['ZOrder', it.zOrder],
      ['ConnectorType', it.connectorType === 'Straight' ? undefined : it.connectorType],
      ['LineStyle', it.lineStyle === 'Broken' ? 'Broken' : undefined],
      ['LineThickness', it.lineThickness],
      ['Color', it.color],
    ])}>`,
  );
  it.points.forEach((pt, i) => {
    const arrow = i === 0 ? it.startArrowHead : i === it.points.length - 1 ? it.arrowHead : '';
    lines.push(
      `      <Point${attrs([
        ['X', pt.x],
        ['Y', pt.y],
        ['GraphRef', pt.graphRef],
        ['RelX', pt.graphRef ? pt.relX : undefined],
        ['RelY', pt.graphRef ? pt.relY : undefined],
        ['ArrowHead', arrow],
      ])} />`,
    );
  });
  for (const a of Object.values(p.anchors)) {
    if (a.interactionId !== it.graphId) continue;
    lines.push(`      <Anchor${attrs([['Position', a.position], ['Shape', a.shape], ['GraphId', a.graphId]])} />`);
  }
  lines.push('    </Graphics>');
  lines.push(`    <Xref Database="${esc(it.xref.database)}" ID="${esc(it.xref.id)}" />`);
  lines.push('  </Interaction>');
  return lines.join('\n');
}

export function serializeGpml(p: Pathway): string {
  const sections: Record<string, string[]> = {};
  for (const tag of PATHWAY_CHILD_ORDER) sections[tag] = (p.rawXml[tag] ?? []).map((x) => `  ${x}`);
  sections.Graphics = [`  <Graphics${attrs([['BoardWidth', p.boardWidth], ['BoardHeight', p.boardHeight]])} />`];
  sections.DataNode = Object.values(p.nodes).map(writeDataNode);
  sections.Interaction = Object.values(p.interactions).map((it) => writeInteraction(it, p));
  sections.Group = [
    ...Object.values(p.groups).map(
      (g) => `  ${g.rawXml ?? `<Group${attrs([['GroupId', g.groupId], ['GraphId', g.graphId], ['Style', g.style]])} />`}`,
    ),
    ...(p.rawXml.Group ?? []).map((x) => `  ${x}`),
  ];
  if (sections.InfoBox.length === 0) sections.InfoBox = ['  <InfoBox CenterX="0.0" CenterY="0.0" />'];

  const unknownTags = Object.keys(p.rawXml).filter((t) => !PATHWAY_CHILD_ORDER.includes(t));
  const body = [...PATHWAY_CHILD_ORDER, ...unknownTags].flatMap((t) =>
    sections[t] ?? (p.rawXml[t] ?? []).map((x) => `  ${x}`),
  );
  const rootAttrs = attrs([['Name', p.name], ...Object.entries(p.rawPathwayAttrs), ['Organism', p.organism]]);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<Pathway xmlns="${GPML_NS}"${rootAttrs}>\n${body.join('\n')}\n</Pathway>\n`;
}

/** 読み込んだまま保持している Label / Shape を、表示用に読み取る（PoC では編集しない） */
export interface RawGraphic {
  tag: 'Label' | 'Shape';
  graphId: string;
  textLabel: string;
  centerX: number;
  centerY: number;
  width: number;
  height: number;
  shapeType: string;
  color: string;
  fontSize: number;
  fontWeight: string;
}

export function rawGraphics(raw: Record<string, string[]>): RawGraphic[] {
  const out: RawGraphic[] = [];
  for (const tag of ['Shape', 'Label'] as const) {
    for (const xml of raw[tag] ?? []) {
      const el = new DOMParser().parseFromString(xml, 'application/xml').documentElement;
      const g = children(el).find((c) => c.localName === 'Graphics');
      if (!g) continue;
      const attr = (name: string) => g.getAttribute(name);
      out.push({
        tag,
        graphId: el.getAttribute('GraphId') ?? '',
        textLabel: el.getAttribute('TextLabel') ?? '',
        centerX: num(attr('CenterX'), 0),
        centerY: num(attr('CenterY'), 0),
        width: num(attr('Width'), 0),
        height: num(attr('Height'), 0),
        shapeType: attr('ShapeType') ?? (tag === 'Label' ? 'None' : 'Rectangle'),
        color: attr('Color') ?? '',
        fontSize: num(attr('FontSize'), 10),
        fontWeight: attr('FontWeight') ?? 'Normal',
      });
    }
  }
  return out;
}
