import { existsSync, readFileSync } from 'node:fs';
import { produce } from 'immer';
import { describe, expect, it } from 'vitest';
import { INTERACTION_ATTRS, NODE_ATTRS, customAttrDef } from './attributes';
import {
  addAnchor,
  addInteraction,
  addNode,
  alignNodeCenters,
  deleteElements,
  moveNodes,
  setEndpoint,
  setPathwayInfo,
} from './commands';
import { anchorPoint, recomputePoints } from './geometry';
import { GPML_NS, parseGpml, serializeGpml } from './gpml';
import { emptyPathway, type Pathway } from './types';

/** ストアと同じく、コマンドの後で座標を再計算する */
const run = <T,>(p: Pathway, fn: (d: Pathway) => T): [Pathway, T] => {
  let r!: T;
  const next = produce(p, (d) => {
    r = fn(d as Pathway);
    recomputePoints(d as Pathway);
  });
  return [next, r];
};

function reaction() {
  let p = emptyPathway();
  let ids!: { s: string; t: string; e: string; conv: string; anchor: string; cat: string };
  [p] = run(p, (d) => {
    const s = addNode(d, 'Metabolite', { x: 100, y: 100 }, 'A');
    const t = addNode(d, 'Metabolite', { x: 100, y: 300 }, 'B');
    const e = addNode(d, 'GeneProduct', { x: 250, y: 200 }, 'E');
    const conv = addInteraction(d, 'mim-conversion', { x: 0, y: 0 }, { x: 0, y: 0 });
    setEndpoint(d, conv, 'start', { kind: 'ref', graphRef: s, relX: 0, relY: 1 });
    setEndpoint(d, conv, 'end', { kind: 'ref', graphRef: t, relX: 0, relY: -1 });
    const anchor = addAnchor(d, conv, 0.5);
    const cat = addInteraction(d, 'mim-catalysis', { x: 0, y: 0 }, { x: 0, y: 0 });
    setEndpoint(d, cat, 'start', { kind: 'ref', graphRef: e, relX: -1, relY: 0 });
    setEndpoint(d, cat, 'end', { kind: 'ref', graphRef: anchor, relX: 0, relY: 0 });
    ids = { s, t, e, conv, anchor, cat };
  });
  return { p, ids };
}

/**
 * 元の GPML（src）の要素のうち、書き出した GPML（out）に同じ形で現れないものを返す。
 * 要素は「親/要素名 + 属性と値 + テキスト」で比べる。数値は表記ゆれ（40.0 と 40）を、
 * スキーマの既定値は有無を区別しない（書き出しで省くものも、明示するものもある）。
 */
function lostElements(src: string, out: string): string[] {
  const defaults: Record<string, string> = {
    'DataNode/Graphics@ShapeType': 'Rectangle',
    'DataNode/Graphics@FontWeight': 'Normal',
    'DataNode/Graphics@FontSize': '12',
    'DataNode/Graphics@Valign': 'Top',
    'Interaction/Graphics@ConnectorType': 'Straight',
    'Interaction/Graphics@LineStyle': 'Solid',
  };
  const canon = (xml: string) => {
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    const counts = new Map<string, number>();
    for (const e of Array.from(doc.getElementsByTagName('*'))) {
      const tag = `${e.parentElement?.localName ?? ''}/${e.localName}`;
      const attrs = Array.from(e.attributes)
        .filter((a) => !a.name.startsWith('xmlns') && defaults[`${tag}@${a.name}`] !== a.value)
        // 読み込み時に GraphId を振るので、Interaction の GraphId は比べない
        .filter((a) => !(tag === 'Pathway/Interaction' && a.name === 'GraphId'))
        .map((a) => `${a.name}=${a.value !== '' && Number.isFinite(Number(a.value)) ? Number(a.value) : a.value}`)
        .sort();
      const text = e.children.length === 0 ? (e.textContent ?? '').trim() : '';
      const key = `${tag} ${attrs.join(' ')} ${text}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return counts;
  };
  const a = canon(src);
  const b = canon(out);
  return [...a].filter(([k, n]) => (b.get(k) ?? 0) < n).map(([k]) => k);
}

describe('座標の再計算', () => {
  it('端点はノードの接続点（RelX/RelY）と Anchor に追従する', () => {
    const { p, ids } = reaction();
    // A は (100,100) 90x25 → 下辺中央 (100, 112.5)
    expect(p.interactions[ids.conv].points[0]).toMatchObject({ x: 100, y: 112.5 });
    expect(p.interactions[ids.conv].points[1]).toMatchObject({ x: 100, y: 287.5 });
    expect(p.interactions[ids.cat].points[1]).toMatchObject({ x: 100, y: 200 });
    expect(p.interactions[ids.cat].points[0]).toMatchObject({ x: 210, y: 200 }); // E の左辺中央

    // B を右へ動かすと、変換エッジ → Anchor → 触媒エッジの終点まで連鎖して動く
    const [moved] = run(p, (d) => moveNodes(d, [ids.t], 100, 0));
    expect(moved.interactions[ids.conv].points[1]).toMatchObject({ x: 200, y: 287.5 });
    const a = anchorPoint(moved, moved.anchors[ids.anchor])!;
    expect(moved.interactions[ids.cat].points[1]).toMatchObject({ x: a.x, y: a.y });
  });

  it('ノードを消すと、参照していた端点はその位置の自由端になる', () => {
    const { p, ids } = reaction();
    const [next] = run(p, (d) => deleteElements(d, [ids.s]));
    const pt = next.interactions[ids.conv].points[0];
    expect(pt.graphRef).toBeUndefined();
    expect(pt).toMatchObject({ x: 100, y: 112.5 });
  });

  it('Interaction を消すと、その上の Anchor も消える', () => {
    const { p, ids } = reaction();
    const [next] = run(p, (d) => deleteElements(d, [ids.conv]));
    expect(next.anchors[ids.anchor]).toBeUndefined();
    expect(next.interactions[ids.cat].points[1].graphRef).toBeUndefined();
  });
});

describe('属性定義（GUI とテーブルで共通）', () => {
  it('同じ定義で読み書きでき、端点の参照を変えると最寄りの接続点を選ぶ', () => {
    const { p, ids } = reaction();
    const label = NODE_ATTRS.find((d) => d.key === 'textLabel')!;
    const [p2] = run(p, (d) => label.set!(d, ids.s, 'glucose\nD-form'));
    expect(label.get(p2, ids.s)).toBe('glucose\nD-form');

    const endRef = INTERACTION_ATTRS.find((d) => d.key === 'end.graphRef')!;
    const [p3] = run(p2, (d) => endRef.set!(d, ids.conv, ids.e));
    // 始点 (100,112.5) に最も近い E の接続点は左上
    expect(p3.interactions[ids.conv].points[1]).toMatchObject({ graphRef: ids.e, relX: -1, relY: -1 });

    const ec = customAttrDef('node', 'EC');
    const [p4] = run(p3, (d) => ec.set!(d, ids.e, '2.7.1.1'));
    expect(p4.nodes[ids.e].attributes).toEqual({ EC: '2.7.1.1' });
    expect(p4.customKeys.node).toEqual(['EC']);
  });
});

describe('GPML 2013a', () => {
  it('書き出して読み直すと同じモデルになる', () => {
    const { p } = reaction();
    const [withAttr] = run(p, (d) => {
      const id = Object.keys(d.nodes)[0];
      d.nodes[id].attributes.EC = '1.1.1.1';
      d.customKeys.node.push('EC');
    });
    const back = parseGpml(serializeGpml(withAttr));
    expect(back.nodes).toEqual(withAttr.nodes);
    expect(back.interactions).toEqual(withAttr.interactions);
    expect(back.anchors).toEqual(withAttr.anchors);
  });

  const samples = [
    '/Users/oec/Desktop/docs/qp/src/wikipathways-database/pathways/WP550/WP550.gpml',
    '/Users/oec/Dropbox/workspace/qps/qpx/gpml/Bmori_glycolysis_gene.gpml',
    '/Users/oec/Dropbox/workspace/qps/qpx/gpml/Bmori_ecdysone_biosynthesis_gene.gpml',
  ];
  for (const file of samples) {
    it.skipIf(!existsSync(file))(`ラウンドトリップ: ${file.split('/').pop()}`, () => {
      const p = parseGpml(readFileSync(file, 'utf8'));
      const out = serializeGpml(p);
      const back = parseGpml(out);
      expect(back.nodes).toEqual(p.nodes);
      expect(back.interactions).toEqual(p.interactions);
      expect(back.anchors).toEqual(p.anchors);
      expect(back.rawXml).toEqual(p.rawXml);
      expect(serializeGpml(back)).toBe(out);
      // 元ファイルのすべての要素が、属性の値まで含めて残っている
      expect(lostElements(readFileSync(file, 'utf8'), out)).toEqual([]);
    });
  }

  it('モデル化していない XML 属性も書き戻す', () => {
    const src = `<?xml version="1.0" encoding="UTF-8"?>
<Pathway xmlns="${GPML_NS}" Name="t" Version="20240101" Organism="Bombyx mori">
  <Graphics BoardWidth="300" BoardHeight="200" />
  <DataNode TextLabel="A" GraphId="n1" Type="Metabolite" Future="x">
    <Graphics CenterX="50" CenterY="50" Width="60" Height="20" FontName="Arial" FontStyle="Italic" Align="" ShapeType="Rectangle" />
    <Xref Database="ChEBI" ID="CHEBI:1" Extra="y" />
  </DataNode>
  <Interaction GraphId="i1" GroupRef="g1">
    <Graphics LineThickness="1" ExtraG="z">
      <Point X="10" Y="10" Future="p" />
      <Point X="20" Y="20" ArrowHead="Arrow" />
      <Point X="30" Y="30" ArrowHead="mim-conversion" />
      <Anchor Position="0.5" Shape="None" GraphId="a1" Future="q" />
    </Graphics>
    <Xref Database="" ID="" />
  </Interaction>
  <InfoBox CenterX="0.0" CenterY="0.0" />
</Pathway>
`;
    const p = parseGpml(src);
    expect(p.nodes.n1.extra).toEqual({
      Future: 'x',
      'Graphics.FontName': 'Arial',
      'Graphics.FontStyle': 'Italic',
      'Graphics.Align': '',
      'Xref.Extra': 'y',
    });
    expect(p.interactions.i1.points[1].extra).toEqual({ ArrowHead: 'Arrow' });
    expect(p.interactions.i1.arrowHead).toBe('mim-conversion');

    // 編集しても extra は残る
    const [moved] = run(p, (d) => moveNodes(d, ['n1'], 10, 0));
    const out = serializeGpml(moved);
    expect(out).toContain('FontName="Arial"');
    expect(lostElements(src, serializeGpml(p))).toEqual([]);
    expect(parseGpml(out).nodes.n1.extra).toEqual(p.nodes.n1.extra);
  });

  it('パスウェイの属性を編集でき、ほかのルート属性はスキーマの順で書き戻す', () => {
    const src = `<?xml version="1.0" encoding="UTF-8"?>
<Pathway xmlns="${GPML_NS}" Name="t" Version="20240101" Author="A" Last-Modified="2024" Organism="Bombyx mori" Future="x">
  <Comment>description</Comment>
  <Graphics BoardWidth="300" BoardHeight="200" />
  <InfoBox CenterX="0.0" CenterY="0.0" />
</Pathway>
`;
    const p = parseGpml(src);
    expect([p.name, p.organism, p.dataSource, p.author]).toEqual(['t', 'Bombyx mori', '', 'A']);
    expect(p.rawPathwayAttrs).toEqual({ Version: '20240101', 'Last-Modified': '2024', Future: 'x' });
    expect(lostElements(src, serializeGpml(p))).toEqual([]);

    const [edited] = run(p, (d) =>
      setPathwayInfo(d, { name: ' Glycolysis ', organism: 'Homo sapiens', dataSource: 'KEGG', author: '' }),
    );
    const out = serializeGpml(edited);
    expect(out).toContain(
      'Name="Glycolysis" Data-Source="KEGG" Version="20240101" Last-Modified="2024" Organism="Homo sapiens" Future="x">',
    );
    expect(out).toContain('<Comment>description</Comment>');
    const back = parseGpml(out);
    expect([back.name, back.organism, back.dataSource, back.author]).toEqual(['Glycolysis', 'Homo sapiens', 'KEGG', '']);
  });

  it('WP550 の端点は再計算しても読み込んだ座標とほぼ一致する', () => {
    const file = samples[0];
    if (!existsSync(file)) return;
    const p = parseGpml(readFileSync(file, 'utf8'));
    const [r] = run(p, () => {});
    let maxDiff = 0;
    for (const id of Object.keys(p.interactions)) {
      p.interactions[id].points.forEach((pt, i) => {
        const q = r.interactions[id].points[i];
        maxDiff = Math.max(maxDiff, Math.hypot(pt.x - q.x, pt.y - q.y));
      });
    }
    expect(maxDiff).toBeLessThan(2);
  });
});

describe('整列', () => {
  it('中心を外接矩形の中心に揃え、端点の X/Y も追従する', () => {
    const { p, ids } = reaction();
    // A: x 55〜145, B: x 55〜145, E: x 210〜290 → 外接矩形の中心は 172.5
    const [q] = run(p, (d) => alignNodeCenters(d, [ids.s, ids.e], 'x'));
    expect(q.nodes[ids.s].centerX).toBe(172.5);
    expect(q.nodes[ids.e].centerX).toBe(172.5);
    expect(q.nodes[ids.t].centerX).toBe(100);
    expect(q.nodes[ids.s].centerY).toBe(100);
    expect(q.interactions[ids.conv].points[0].x).toBe(172.5);

    const [r] = run(p, (d) => alignNodeCenters(d, [ids.s, ids.t, ids.e], 'y'));
    for (const id of [ids.s, ids.t, ids.e]) expect(r.nodes[id].centerY).toBe(200);
  });

  it('ノードが 1 つ以下なら何もしない', () => {
    const { p, ids } = reaction();
    const [q] = run(p, (d) => alignNodeCenters(d, [ids.s, ids.conv], 'x'));
    expect(q).toBe(p);
  });
});
