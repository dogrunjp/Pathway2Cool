// Pathway モデル（requirements.md 5 章）。UI に依存しない。

export type GraphId = string;
export type ElementKind = 'node' | 'interaction' | 'anchor';

export interface Xref {
  database: string;
  id: string;
}

export interface DataNode {
  graphId: GraphId;
  textLabel: string;
  type: string;
  xref: Xref;
  centerX: number;
  centerY: number;
  width: number;
  height: number;
  color: string; // 16 進（# なし）。空なら既定色
  fillColor: string;
  fontSize: number;
  fontWeight: string; // 'Normal' | 'Bold'
  shapeType: string; // 'Rectangle' | 'RoundedRectangle' | 'Oval' | 'None'
  valign: string;
  groupRef: string;
  zOrder?: number;
  comment: string;
  attributes: Record<string, string>; // GPML の <Attribute Key Value>
  extraXml: string[]; // モデル化していない子要素（BiopaxRef など）。そのまま書き戻す
  // モデル化していない XML 属性。そのまま書き戻す。キーは要素自身なら属性名、
  // 子要素なら 'Graphics.FontName' / 'Xref.X' のように子要素名を前に付ける
  extra?: Record<string, string>;
}

export interface InteractionPoint {
  graphRef?: GraphId; // Node / Anchor / Group の GraphId。なければ自由端
  relX: number;
  relY: number;
  x: number; // 書き出す座標。graphRef がある場合は常に再計算する
  y: number;
  extra?: Record<string, string>; // 中間点の ArrowHead など、モデル化していない属性
}

export interface Interaction {
  graphId: GraphId;
  points: InteractionPoint[]; // 先頭が始点、末尾が終点
  startArrowHead: string; // 空なら矢印なし
  arrowHead: string;
  connectorType: string;
  lineStyle: string; // 'Solid' | 'Broken'
  lineThickness: number;
  color: string;
  xref: Xref;
  zOrder?: number;
  comment: string;
  attributes: Record<string, string>;
  extraXml: string[];
  extra?: Record<string, string>; // DataNode と同じ形式
}

export interface Anchor {
  graphId: GraphId;
  interactionId: GraphId;
  position: number; // 0–1
  shape: string; // 'None' | 'Circle'
  extra?: Record<string, string>;
}

export interface Group {
  groupId: string;
  graphId?: GraphId;
  style: string;
  rawXml?: string; // 読み込んだ要素。PoC では Group を編集しないので、そのまま書き戻す
}

/** パスウェイの属性（ルート要素 <Pathway> の属性）のうち、モデル化して編集できるもの（AT-06） */
export interface PathwayInfo {
  name: string;
  organism: string;
  dataSource: string; // Data-Source
  author: string;
}

export interface Pathway extends PathwayInfo {
  boardWidth: number;
  boardHeight: number;
  nodes: Record<GraphId, DataNode>;
  interactions: Record<GraphId, Interaction>;
  anchors: Record<GraphId, Anchor>;
  groups: Record<string, Group>; // key は GroupId
  // 追加属性のキー（列の並び順）。値を持つ要素がなくても列を残すために明示的に持つ
  customKeys: Record<'node' | 'interaction', string[]>;
  // PoC ではモデル化していない Pathway 直下の要素（Label, Shape, Biopax など）。
  // タグ名ごとに生 XML を保持して、書き出し時にスキーマ順で戻す
  rawXml: Record<string, string[]>;
  rawPathwayAttrs: Record<string, string>; // PathwayInfo 以外のルート属性（Version, Last-Modified など）
}

export function emptyPathway(): Pathway {
  return {
    name: 'New pathway',
    organism: '',
    dataSource: '',
    author: '',
    boardWidth: 800,
    boardHeight: 600,
    nodes: {},
    interactions: {},
    anchors: {},
    groups: {},
    customKeys: { node: [], interaction: [] },
    rawXml: {},
    rawPathwayAttrs: {},
  };
}
