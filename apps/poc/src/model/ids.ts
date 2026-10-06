import type { Pathway } from './types';

/** パスウェイ内で使われている GraphId / GroupId をすべて集める */
export function usedIds(p: Pathway): Set<string> {
  const ids = new Set<string>();
  for (const id of Object.keys(p.nodes)) ids.add(id);
  for (const id of Object.keys(p.interactions)) ids.add(id);
  for (const id of Object.keys(p.anchors)) ids.add(id);
  for (const g of Object.values(p.groups)) {
    ids.add(g.groupId);
    if (g.graphId) ids.add(g.graphId);
  }
  for (const xmls of Object.values(p.rawXml)) {
    for (const xml of xmls) {
      for (const m of xml.matchAll(/Graph(?:Id|Ref)="([^"]+)"/g)) ids.add(m[1]);
    }
  }
  return ids;
}

/** 5 桁の 16 進数（先頭は a–f）で、未使用の ID を採番する（requirements.md 5 章） */
export function newGraphId(p: Pathway, random: () => number = Math.random, reserved?: Set<string>): string {
  const used = usedIds(p);
  for (const id of reserved ?? []) used.add(id);
  for (;;) {
    const first = 'abcdef'[Math.floor(random() * 6)];
    const rest = Math.floor(random() * 0x10000).toString(16).padStart(4, '0');
    const id = first + rest;
    if (!used.has(id)) return id;
  }
}
