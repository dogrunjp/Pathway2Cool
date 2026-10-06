// 唯一の正本（requirements.md 6 章）。キャンバスもテーブルもこの状態から描画し、
// 編集はすべて apply() に渡すコマンド経由で行う。

import { useSyncExternalStore } from 'react';
import { produce } from 'immer';
import { addAnchor, addInteraction, addNode, elementKind, setEndpoint } from './model/commands';
import { recomputePoints } from './model/geometry';
import { emptyPathway, type GraphId, type Pathway } from './model/types';

export interface EditorState {
  pathway: Pathway;
  selection: GraphId[];
  /** 選択がどちらのビューで行われたか。テーブルのタブ切り替えに使う */
  selectionSource: 'canvas' | 'table';
  dialog: GraphId | null; // 属性ダイアログを開いている要素
  edgeType: string; // ノードの接続点からドラッグして作るエッジの ArrowHead
  canUndo: boolean;
  canRedo: boolean;
}

type Listener = () => void;

class EditorStore {
  private state: EditorState;
  private listeners = new Set<Listener>();
  private past: Pathway[] = [];
  private future: Pathway[] = [];
  private gestureBase: Pathway | null = null;

  constructor(pathway: Pathway) {
    this.state = {
      pathway,
      selection: [],
      selectionSource: 'canvas',
      dialog: null,
      edgeType: 'mim-conversion',
      canUndo: false,
      canRedo: false,
    };
  }

  getState = (): EditorState => this.state;

  subscribe = (l: Listener): (() => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };

  private set(patch: Partial<EditorState>) {
    this.state = {
      ...this.state,
      ...patch,
      canUndo: this.past.length > 0,
      canRedo: this.future.length > 0,
    };
    for (const l of this.listeners) l();
  }

  /**
   * 編集コマンドを 1 つ適用する。コマンドの後で端点の X/Y を必ず再計算する。
   * ドラッグ中（beginGesture〜endGesture）の適用は、まとめて Undo 1 回分になる。
   */
  apply<T>(command: (p: Pathway) => T): T {
    let result!: T;
    const prev = this.state.pathway;
    const next = produce(prev, (draft) => {
      result = command(draft as Pathway);
      recomputePoints(draft as Pathway);
    });
    if (next === prev) return result;
    if (!this.gestureBase) {
      this.past.push(prev);
      this.future = [];
    }
    this.set({ pathway: next, selection: this.state.selection.filter((id) => exists(next, id)) });
    return result;
  }

  beginGesture() {
    this.gestureBase = this.state.pathway;
  }

  endGesture() {
    const base = this.gestureBase;
    this.gestureBase = null;
    if (base && base !== this.state.pathway) {
      this.past.push(base);
      this.future = [];
      this.set({});
    }
  }

  undo() {
    const prev = this.past.pop();
    if (!prev) return;
    this.future.push(this.state.pathway);
    this.set({ pathway: prev, selection: this.state.selection.filter((id) => exists(prev, id)) });
  }

  redo() {
    const next = this.future.pop();
    if (!next) return;
    this.past.push(this.state.pathway);
    this.set({ pathway: next, selection: this.state.selection.filter((id) => exists(next, id)) });
  }

  load(pathway: Pathway) {
    this.past = [];
    this.future = [];
    this.set({ pathway, selection: [], dialog: null });
  }

  select(ids: GraphId[], source: 'canvas' | 'table' = 'canvas') {
    this.set({ selection: ids, selectionSource: source });
  }

  openDialog(id: GraphId | null) {
    this.set({ dialog: id });
  }

  setEdgeType(edgeType: string) {
    this.set({ edgeType });
  }
}

function exists(p: Pathway, id: GraphId): boolean {
  return elementKind(p, id) !== undefined;
}

/** 初期表示のサンプル: 基質 → 生成物（mim-conversion）+ Anchor + 酵素からの mim-catalysis */
function demoPathway(): Pathway {
  return produce(emptyPathway(), (draft) => {
    const p = draft as Pathway;
    p.name = 'Glycolysis (demo)';
    p.organism = 'Homo sapiens';
    const glc = addNode(p, 'Metabolite', { x: 200, y: 120 }, 'D-Glucose');
    const g6p = addNode(p, 'Metabolite', { x: 200, y: 280 }, 'Glucose-6-phosphate');
    p.nodes[g6p].width = 130;
    const hk1 = addNode(p, 'GeneProduct', { x: 340, y: 200 }, 'HK1');
    p.nodes[glc].xref = { database: 'ChEBI', id: 'CHEBI:4167' };
    p.nodes[g6p].xref = { database: 'ChEBI', id: 'CHEBI:4170' };
    p.nodes[hk1].xref = { database: 'Entrez Gene', id: '3098' };
    p.nodes[hk1].attributes.EC = '2.7.1.1';
    p.customKeys.node.push('EC');
    const conv = addInteraction(p, 'mim-conversion', { x: 0, y: 0 }, { x: 0, y: 0 });
    setEndpoint(p, conv, 'start', { kind: 'ref', graphRef: glc, relX: 0, relY: 1 });
    setEndpoint(p, conv, 'end', { kind: 'ref', graphRef: g6p, relX: 0, relY: -1 });
    const anchor = addAnchor(p, conv, 0.5);
    const cat = addInteraction(p, 'mim-catalysis', { x: 0, y: 0 }, { x: 0, y: 0 });
    setEndpoint(p, cat, 'start', { kind: 'ref', graphRef: hk1, relX: -1, relY: 0 });
    setEndpoint(p, cat, 'end', { kind: 'ref', graphRef: anchor, relX: 0, relY: 0 });
    recomputePoints(p);
  });
}

export const store = new EditorStore(demoPathway());

export function useEditor(): EditorState {
  return useSyncExternalStore(store.subscribe, store.getState);
}

/** キャンバスが登録する操作（表示中の中心座標、全体表示） */
export const canvasApi = {
  center: (): { x: number; y: number } => ({ x: 200, y: 200 }),
  fit: (): void => {},
};
