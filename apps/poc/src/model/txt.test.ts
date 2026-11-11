import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseTxt } from './txt';
import { parseGpml, serializeGpml } from './gpml';
import { resolveRef } from './geometry';

const fixture = (name: string) => readFileSync(`src/model/fixtures/${name}.txt`, 'utf8');

describe('txt2gpml import', () => {
  it.each([
    ['simple_pathway', 12, 11, 5],
    ['anthocyanin_biosynthetic_pathway', 18, 17, 8],
  ] as const)('imports the Python sample %s and exports connected GPML', (name, nodes, edges, anchors) => {
    const p = parseTxt(fixture(name));
    expect(Object.keys(p.nodes)).toHaveLength(nodes);
    expect(Object.keys(p.interactions)).toHaveLength(edges);
    expect(Object.keys(p.anchors)).toHaveLength(anchors);
    for (const it of Object.values(p.interactions)) for (const pt of it.points) {
      expect({ x: pt.x, y: pt.y }).toEqual(resolveRef(p, pt.graphRef!, pt.relX, pt.relY));
    }
    expect(p.nodes.n0002.centerY).toBeGreaterThan(p.nodes.n0001.centerY);
    const back = parseGpml(serializeGpml(p));
    expect(Object.keys(back.nodes)).toEqual(Object.keys(p.nodes));
    expect(back.interactions.i0010.points[1].graphRef).toBe('a0001');
    expect(back.organism).toBe(p.organism);
  });

  it('supports BOM, CRLF, TSV, case-insensitive headers, automatic IDs, groups and attributes', () => {
    const p = parseTxt('\uFEFF# nodes\r\nLABEL\tBiologicalType\tGraphId\tGroupRef\tCenterX\tCenterY\tattr:EC\r\n"A, B"\tGeneProduct\t\tg\t123\t234\t2.7.1.1\r\n# groups\r\nGroupId\tStyle\tGraphId\r\ng\tComplex\tgroup1');
    const n = Object.values(p.nodes)[0];
    expect(n.textLabel).toBe('A, B');
    expect(n.centerX).toBe(123); expect(n.centerY).toBe(234);
    expect(n.attributes.EC).toBe('2.7.1.1');
    expect(p.customKeys.node).toEqual(['EC']);
    expect(parseGpml(serializeGpml(p)).nodes[n.graphId].groupRef).toBe('g');
  });

  it('supports quoted commas, escaped quotes and multiline labels', () => {
    const p = parseTxt('# nodes\nLabel,GraphId\n"A, ""B""\nC",n1\nD\\nE,n2');
    expect(p.nodes.n1.textLabel).toBe('A, "B"\nC');
    expect(p.nodes.n2.textLabel).toBe('D\nE');
  });

  it.each([
    'not a pathway',
    '# nodes\nLabel,GraphId\n"unclosed,n1',
    '# nodes\nLabel,GraphId\nA,n1\nB,n1',
    '# nodes\nLabel,GraphId,Width\nA,n1,NaN',
    '# nodes\nLabel,GraphId\nA,n1\n# interactions\nstart_point,end_point\nn1,missing',
    '# nodes\nLabel,GraphId\nA,n1\n# anchors\ninteraction,position\nmissing,0.5',
    '# nodes\nLabel,GraphId\nA,__proto__',
    '# reactions\nsubstrate,product\nA,B',
  ])('rejects invalid input: %s', (text) => {
    expect(() => parseTxt(text)).toThrow();
  });
});
