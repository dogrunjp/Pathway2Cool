# Pathway2Cool 要件定義書

- 版: 0.2（ドラフト）
- 作成日: 2026-10-06
- 関連資料: [existing-assets.md](existing-assets.md)（既存資産の調査）, [table-format.md](table-format.md)（テーブル入力仕様案）

---

## 1. 背景と目的

### 1.1 背景

- GPML（GenMAPP Pathway Markup Language）の作成・編集には、これまで Java デスクトップアプリの PathVisio が使われてきた。しかし開発が停滞しており、後継版が出るかは不透明である。
- 我々は QPX（Quest for Pathways with eXpression）で GPML を使い、パスウェイ図と遺伝子発現データを Jupyter 上で結び付けて閲覧している。QPX の利用者は、代謝パスウェイの GPML を作ったり直したりする手段を必要としている。
- 手元には次の 2 つの資産がある。
  - **txt2gpml**: CSV ブロック形式のテキスト（ノード・インタラクション・アンカー）から GPML 2013a を生成する Python ツール
  - **qpx_widgets**: GPML を D3.js（SVG）で描画する TypeScript の Jupyter ウィジェット

### 1.2 目的

**QPX で使う代謝パスウェイ**の GPML を、**Web ブラウザだけで**作成・編集できるツールを作る。

- 汎用の PathVisio 代替を目指すのではなく、代謝パスウェイ（代謝物 → 酵素触媒による変換）を手早く正確に描けることを優先する。
- 作成した GPML は、QPX で**そのまま正しく描画・選択できる**ことを保証する。

### 1.3 スコープ外（当面）

- PathVisio の全機能の再現（プラグイン、BioPAX 編集、遺伝子データベースのローカルマッピングなど）
- シグナル伝達パスウェイなど、代謝以外の図に特有の表現（必要になれば拡張する）
- 複数人の同時編集
- WikiPathways への直接投稿

---

## 2. 想定ユーザーと利用シーン

| ユーザー | 主な利用シーン |
|---|---|
| QPX 利用者（研究者） | 対象生物の代謝パスウェイを新しく作り、発現データ（Entrez Gene ID など）と紐付けて QPX で見る |
| データ整備担当 | KEGG・文献などから整理した代謝物・酵素のリストを表形式でまとめて流し込み、GPML を量産する |
| 既存 GPML の保守者 | WikiPathways や既存の QPX 用 GPML を読み込み、Xref の修正・ノード追加・レイアウト調整をする |

代表的なワークフロー:

1. **表から作る**: ノード表・リレーション表・アンカー表を貼り付ける（または txt2gpml 形式で読み込む）→ 自動レイアウト → GUI で微調整 → GPML 出力 → QPX で確認
2. **GUI で作る**: キャンバスに代謝物を置く → 変換矢印を引く → 矢印に酵素を付ける → 属性パネルで Xref を入れる → GPML 出力
3. **既存を直す**: GPML を読み込む → 表で Xref を一括修正 → GUI で配置を直す → GPML 出力

---

## 3. 全体像

```
                ┌──────────────────────────────────────────┐
                │         Pathway モデル（唯一の正本）        │
                │  Pathway / DataNode / Interaction /        │
                │  Anchor / Group / Label / Shape / Comment  │
                └──────▲─────────────▲──────────────▲───────┘
                       │             │              │
         ┌─────────────┴───┐  ┌──────┴───────┐  ┌───┴──────────────┐
         │ GUI エディタ     │  │ テーブル      │  │ 入出力           │
         │ (SVG キャンバス  │  │ エディタ      │  │ GPML 2013a 読書  │
         │  + 属性パネル)   │  │ ノード/リレー │  │ txt2gpml 形式    │
         │                 │  │ ション/アンカー│  │ TSV/CSV          │
         └─────────────────┘  └──────────────┘  └──────────────────┘
```

- GUI エディタとテーブルエディタは、**同じ Pathway モデルを別の見方で表示・編集するビュー**とする。片方での変更はすぐにもう片方へ反映される（6 章）。
- GPML は、入出力時にこのモデルとの間で変換する。

### 3.1 画面構成（分割画面）

GUI エディタ（SVG キャンバス）とテーブルエディタを、**1 画面の中に左右に並べて同時に表示する**。どちらで編集しても、もう片方がすぐに更新される（双方向の同期）。

```
┌───────────────────────────────────────────────────────────────────┐
│ ツールバー（ファイル入出力 / Undo・Redo / レイアウト / 検証）        │
├──────────────────────────────────┬─┬──────────────────────────────┤
│ GUI エディタ                      │ │ テーブルエディタ              │
│ ┌──────┐                         │↔│ [ノード][リレーション][アンカー]│
│ │パレット│   SVG キャンバス        │ │ ┌────┬──────┬─────┬───┬───┐ │
│ │       │   （ズーム・パン）       │ │ │ID  │Label │Type │...│属性│ │
│ └──────┘                         │ │ ├────┼──────┼─────┼───┼───┤ │
│                ┌────────────────┐ │ │ │... │      │     │   │   │ │
│                │ 属性パネル       │ │ │ └────┴──────┴─────┴───┴───┘ │
│                │（選択要素の属性） │ │ │                              │
│                └────────────────┘ │ │                              │
├──────────────────────────────────┴─┴──────────────────────────────┤
│ ステータスバー（選択数 / 検証結果の件数）                            │
└───────────────────────────────────────────────────────────────────┘
```

- 境界（↔）はドラッグで幅を変えられる。片方を最大化・折りたたみできる。
- 選択状態は両ビューで共有する。キャンバスでノードを選ぶと表の該当行が選ばれてスクロールし、表で行を選ぶとキャンバスの該当要素が強調される（TE-08）。
- テーブルエディタには、3 表のタブに加えて「Pathway」タブを置き、パスウェイ自体の属性（ルート要素の属性、AT-06）をフォームで編集する。
- テーブルの 1 行と、キャンバスの 1 要素は同じレコード（GraphId で識別）を表す。属性パネルの項目と表の列は、同じ属性定義から作る（6 章）。

---

## 4. 機能要件

要件 ID の優先度: **M** = MVP で必須、**S** = MVP 後早めに、**C** = あれば良い。

### 4.1 ファイル入出力

| ID | 要件 | 優先度 |
|---|---|---|
| IO-01 | GPML 2013a（`http://pathvisio.org/GPML/2013a`）ファイルを読み込める（ローカルファイル選択、ドラッグ＆ドロップ） | M |
| IO-02 | GPML 2013a として書き出せる（ダウンロード） | M |
| IO-03 | 既存 GPML を読み込んで何も編集せずに書き出したとき、モデルが対応していない要素・属性も含めて情報が失われない（ラウンドトリップ保証。未対応の要素は保持してそのまま書き戻す） | M |
| IO-04 | txt2gpml の入力テキスト形式（`# pathway` / `# nodes` / `# interactions` / `# anchors` ブロック）を読み込める | M |
| IO-05 | 現在のモデルを txt2gpml 形式のテキストとして書き出せる | S |
| IO-06 | 各テーブルを TSV/CSV で個別に入出力できる。Excel やスプレッドシートからのコピー＆ペーストにも対応する | M |
| IO-07 | 編集中のデータをブラウザに自動保存し、再訪時に復元できる | S |
| IO-08 | SVG / PNG で画像を書き出せる | C |
| IO-09 | GPML 2021 形式での入出力 | C |
| IO-10 | WikiPathways の公開 GPML を ID または URL で読み込める | C |

### 4.2 描画（レンダリング）

| ID | 要件 | 優先度 |
|---|---|---|
| RD-01 | DataNode（GeneProduct, Metabolite, Pathway, Rna, Protein など）を矩形・角丸矩形・枠なしで描画できる。色・フォントサイズ・太字・改行入りラベル（`&#xA;`）に対応する | M |
| RD-02 | Interaction を直線（Straight）とエルボー（Elbow）で描画できる。ArrowHead は `Arrow`, `mim-conversion`, `mim-catalysis`, `mim-inhibition`, `mim-binding`, `mim-stimulation`, `mim-necessary-stimulation`, `mim-modification` に対応する | M |
| RD-03 | Anchor の位置を計算し、Anchor に接続した Interaction（酵素 → 反応など）を描画できる | M |
| RD-04 | Group（`Group`, `Complex` スタイル）を、メンバーを囲む枠として描画できる | M |
| RD-05 | Label・Shape（矩形、楕円、Arc など）を描画できる | S |
| RD-06 | ズーム・パン、全体表示（fit）ができる | M |
| RD-07 | 描画結果が QPX の描画と見た目でずれない（同じ描画ロジックを共有する。8.2 節） | M |
| RD-08 | 数百ノード規模（例: 500 ノード、800 インタラクション）でも操作が快適に動く | S |

### 4.3 GUI エディタ

| ID | 要件 | 優先度 |
|---|---|---|
| GE-01 | ツールパレットから DataNode（Metabolite / GeneProduct / Pathway / Label）をキャンバスに追加できる | M |
| GE-02 | ノードを選択し、ドラッグで移動できる。接続している Interaction の端点は自動で追従する（GraphRef を保ったまま X/Y を再計算する） | M |
| GE-03 | ノードの辺（上下左右の接続点）から別のノードへドラッグして Interaction を作れる。種類（ArrowHead）はパレットで選ぶ | M |
| GE-04 | Interaction の上へドラッグを落とすと Anchor が作られ、そこへ接続する Interaction（触媒など）を作れる | M |
| GE-05 | **反応テンプレート**: 「基質 → 生成物（mim-conversion）＋ 中点 Anchor ＋ 酵素（GeneProduct）からの mim-catalysis」を 1 回の操作で作れる | M |
| GE-06 | 選択した要素の属性を属性パネルで編集できる。対象は TextLabel、Type、Xref（Database / ID）、色、サイズ、LineStyle、ConnectorType、Comment など | M |
| GE-07 | 複数選択（矩形選択、Shift / Cmd クリック）、まとめて移動、削除ができる | M |
| GE-08 | 元に戻す / やり直し（Undo / Redo）ができる | M |
| GE-09 | 整列（左・中央・右・上・下揃え、等間隔配置）、グリッドへのスナップができる | S |
| GE-10 | 選択したノードを Group / Complex にまとめられる、また解除できる | S |
| GE-11 | コピー＆ペースト、複製ができる | S |
| GE-12 | Elbow Interaction の中間点を編集できる | S |
| GE-13 | ラベルの長さに合わせてノードの幅・高さを自動調整できる | S |
| GE-14 | ノードやエッジをキーボードで操作できる（矢印キーで微移動、Delete で削除など） | S |
| GE-15 | 検索（ラベル・Xref ID でノードを探してハイライトする） | S |

### 4.4 テーブルエディタ

txt2gpml のノート（ノード）・リレーション・アンカーの 3 表を、編集できる表として提供する。列の詳細は [table-format.md](table-format.md) を参照。

| ID | 要件 | 優先度 |
|---|---|---|
| TE-01 | **ノード表**: GraphId, Label, Type, Xref_db, Xref_id, Color, GroupRef, Width, Height, CenterX, CenterY などを表示・編集できる | M |
| TE-02 | **リレーション表**: GraphId, start_point, end_point, ArrowHead（BiologicalType）, LineStyle, ConnectorType などを表示・編集できる。start / end には Node ID と Anchor ID のどちらも指定でき、プルダウンやラベル検索で選べる | M |
| TE-03 | **アンカー表**: GraphId, interaction, position（0–1）を表示・編集できる | M |
| TE-04 | 行の追加・削除と、セル単位の編集ができる。複数行をまとめて貼り付けられる | M |
| TE-05 | GraphId を空欄にした行には、ID を自動で採番する | M |
| TE-06 | 座標を持たない行（表から追加したノードなど）は、自動レイアウトで配置するか、指定した位置に仮置きする | M |
| TE-07 | 参照エラー（存在しない ID の参照、ID の重複など）をセル単位で強調表示する | M |
| TE-08 | 表で行を選ぶとキャンバス上の該当要素が選択・強調され、逆にキャンバスで選ぶと表の該当行が選ばれる | M |
| TE-09 | 列の並べ替え・絞り込み（例: Xref_id が空の GeneProduct だけを表示） | S |
| TE-10 | **反応表**（拡張）: 1 行 = 1 反応（基質, 生成物, 酵素[複数可], 可逆性）として書き、ノード・リレーション・アンカーの 3 表に展開する | S |
| TE-11 | Group 表（GroupId, Style, メンバー） | C |

### 4.5 自動レイアウト

| ID | 要件 | 優先度 |
|---|---|---|
| LY-01 | txt2gpml の BFS レイアウトと同じ考え方で配置できる。主経路（代謝物の変換）を縦方向に並べ、酵素は Anchor の横に配置する | M |
| LY-02 | 「未配置のノードだけ」をレイアウトするモードを持つ。手で調整済みの配置は崩さない | M |
| LY-03 | 階層レイアウト（ELK / dagre など）を選べる | S |
| LY-04 | 縦向き / 横向きを切り替えられる（txt2gpml の "Layout transposition mode" に相当） | C |

実験機能として、cyc2wiki-helper を参考に、GPML の接続関係から主経路を階層・円形配置する **Auto layout (experimental)** を追加した。経路全体に適用し、Undo / Redo に対応する。LY-02 の未配置ノードだけの配置、LY-03 のエンジン選択、LY-04 の方向切り替えは未対応。PGDB の主基質・反応順序を使う元エンジンとの違いと検証手順は [自動レイアウト実験](auto-layout-experiment.md) を参照。

### 4.6 検証（バリデーション）

| ID | 要件 | 優先度 |
|---|---|---|
| VL-01 | GraphId が一意で、すべての参照（GraphRef / GroupRef / Anchor）を解決できることを検査する | M |
| VL-02 | **QPX 互換チェック**: GeneProduct に Xref ID が入っているか、Xref Database の値が想定内か、Point の X/Y が参照先と整合しているかを検査する | M |
| VL-03 | GPML 2013a の XSD に適合しているかを検査する（書き出し時、または CI で） | S |
| VL-04 | 検査結果を一覧で表示し、項目をクリックすると該当要素へ移動する | M |

### 4.7 画面構成と属性

| ID | 要件 | 優先度 |
|---|---|---|
| UI-01 | GUI エディタとテーブルエディタを分割画面で同時に表示する（3.1 節） | M |
| UI-02 | 分割の境界をドラッグで調整でき、片方の最大化・折りたたみができる。配置はブラウザに記憶する | S |
| UI-03 | 左右の配置を入れ替えられる、または上下分割に切り替えられる | C |
| AT-01 | ノード・Interaction・Anchor の**基本属性**（5 章のモデルの項目）は、属性パネルとテーブルの両方で、同じ名前・同じ値の形式・同じ入力方法（選択肢、数値、色など）で編集できる | M |
| AT-02 | ノードと Interaction に、基本属性以外の**追加属性**（キーと値の組）を付けられる。GPML 2013a の `<Attribute Key="…" Value="…"/>` として読み書きする | M |
| AT-03 | 追加属性は、属性パネルでは「追加属性」欄に、テーブルでは列（`attr:<Key>`）として表示する。どちらかで新しいキーを追加すると、もう片方にも欄・列が現れる | M |
| AT-04 | 追加属性のキーを一括で改名・削除できる（全要素に適用） | S |
| AT-05 | 追加属性のキーごとに、値の型（文字列 / 数値 / 真偽 / 選択肢）を定義できる。定義はパスウェイごとに保持する | C |
| AT-06 | **パスウェイの属性**（GPML のルート要素 `<Pathway>` の属性）のうち、Name, Organism, Data-Source（画面上の表示は Source）, Author を、テーブルエディタの「Pathway」タブで編集できる。読み込んだ値は保持し、編集していない属性はそのまま書き戻す | M |
| AT-07 | AT-06 以外のパスウェイの属性（Maintainer, Email, Version, License, Last-Modified）と、Pathway 直下の `<Comment>`（説明文）を編集できる | S |

### 4.8 識別子・データベース連携（将来）

| ID | 要件 | 優先度 |
|---|---|---|
| DB-01 | Xref Database は選択式にする（Entrez Gene, Ensembl, ChEBI, HMDB, KEGG Compound, PubChem-compound, Wikidata など） | M |
| DB-02 | 代謝物名から ChEBI / Wikidata の ID を検索して補完する | C |
| DB-03 | 遺伝子 ID の相互変換（既存の xref_id_converter と連携する） | C |

---

## 5. データモデル

GPML 2013a の構造に沿ったうえで、編集しやすいように正規化する。主な型は次のとおり（TypeScript による表記）。

```ts
interface Pathway {
  name: string; organism: string; version?: string; author?: string;
  maintainer?: string; email?: string; license?: string;
  dataSource?: string; lastModified?: string; description?: string;  // description は Pathway 直下の <Comment>（AT-07）
  boardWidth: number; boardHeight: number;
  nodes: Map<GraphId, DataNode>;
  interactions: Map<GraphId, Interaction>;
  anchors: Map<GraphId, Anchor>;          // interactionId を持つ
  groups: Map<GroupId, Group>;
  labels: Map<GraphId, Label>;
  shapes: Map<GraphId, Shape>;
  comments: Comment[];
  biopax?: RawXml;                         // 未編集のまま保持
  unknown: RawXml[];                       // 未対応要素（ラウンドトリップ用）
}

interface DataNode {
  graphId: GraphId; textLabel: string;
  type: 'Metabolite' | 'GeneProduct' | 'Protein' | 'Rna' | 'Pathway' | 'Complex' | 'Unknown' | string;
  xref: { database: string; id: string };
  centerX: number; centerY: number; width: number; height: number;
  color?: string; fillColor?: string; shapeType?: string;
  fontSize?: number; fontWeight?: string; fontStyle?: string;
  groupRef?: GroupId; zOrder?: number; comments: Comment[];
  attributes: Record<string, string>;      // 追加属性（GPML の <Attribute Key Value>、AT-02）
  extra: Record<string, string>;           // 未対応の XML 属性（ラウンドトリップ用）
}

interface InteractionPoint {
  graphRef?: GraphId;                      // Node / Anchor / Group
  relX?: number; relY?: number;            // -1..1（ノード辺上の相対位置）
  x: number; y: number;                    // 書き出し時に graphRef から再計算する
  arrowHead?: ArrowHead;
}

interface Interaction {
  graphId: GraphId;
  points: InteractionPoint[];              // 2 点以上（Elbow の中間点を含む）
  connectorType: 'Straight' | 'Elbow' | 'Curved' | 'Segmented';
  lineStyle: 'Solid' | 'Broken'; color?: string; lineThickness: number;
  xref: { database: string; id: string }; comments: Comment[];
  attributes: Record<string, string>;
  extra: Record<string, string>;
}

interface Anchor { graphId: GraphId; interactionId: GraphId; position: number; shape: 'None' | 'Circle'; }

// 属性定義: 属性パネルの項目とテーブルの列は、どちらもこの定義から作る（6 章）
interface AttributeDef {
  key: string;                             // 例: 'textLabel', 'xref.id', 'attr:EC'
  label: string;                           // 表示名（列見出し・パネルの項目名）
  elementKinds: ('node' | 'interaction' | 'anchor')[];
  valueType: 'string' | 'number' | 'boolean' | 'color' | 'enum' | 'ref';
  options?: string[];                      // enum の選択肢（Type, ArrowHead, Xref Database など）
  builtin: boolean;                        // false なら追加属性
}
```

方針:

- **GraphId**: 新しく作る要素には、5 桁の 16 進数（先頭は a–f、例: `b4f2c`）を一意に採番する。読み込んだ GPML の既存 ID（`id1c9c1293` のような形式も含む）はそのまま残す。GraphId を持たない Interaction には、読み込み時に ID を振る。
- **座標の正本は「GraphRef + RelX/RelY」**: ノードを動かしたら、Point の X/Y を再計算して保存する。QPX は Point の X/Y をそのまま使って描画するため、**書き出す X/Y は常に正確でなければならない**（[existing-assets.md](existing-assets.md) 2.3 節）。
- **Anchor の座標**: Interaction の折れ線上の `position` から計算する（Elbow の場合は折れ線全長に対する比率）。
- **追加属性と `extra` の区別**: `attributes` はユーザーが編集する GPML の `<Attribute>` 要素、`extra` はモデルが解釈しない XML 属性で、ユーザーには見せずにそのまま書き戻す。

---

## 6. GUI とテーブルの同期

- 状態管理は 1 つのストア（Pathway モデル）にまとめ、編集はすべて**コマンド**（`addNode`, `moveNodes`, `connect`, `setAttr`, `deleteElements` …）を通して行う。これにより Undo / Redo と、両ビューの同期を同じ仕組みで実現する。
- テーブルの各行と、モデルの各要素は GraphId で 1 対 1 に対応する。
- **ビューはモデルのコピーを持たない**。キャンバスもテーブルも、ストアの状態から毎回導き出して表示する。編集中のセルの入力値のように、確定前の一時的な値だけをビュー側に持つ。
- **属性定義を 1 か所にまとめる**（5 章の `AttributeDef`）。属性パネルの項目、テーブルの列、TSV / txt2gpml 形式の列名、値の検証は、すべてこの定義から作る。基本属性を追加・変更するときは定義を 1 か所直せば、両ビューと入出力に反映される。
- 追加属性のキー一覧は、パスウェイ内の全要素の `attributes` のキーの和集合から求める。テーブルで新しい列を足す操作と、属性パネルで新しいキーを足す操作は、同じコマンド（`addAttributeKey`）になる。
- 同期のタイミング: テーブルのセルは確定時（Enter / フォーカス移動）、キャンバスのドラッグはドロップ時にコマンドを発行する。ドラッグ中の位置は表に逐次反映しなくてよい。
- テーブルで編集している途中の行（参照先がまだない、など）は、検証エラーのある状態でもモデルに保存してよい。描画できない要素はキャンバス上で警告として示す（例: 端点が未解決の Interaction は点線の仮表示にする）。
- 選択状態（selection）も、両ビューで共有する。

---

## 7. 非機能要件

| 区分 | 要件 |
|---|---|
| 実行環境 | 最新の Chrome / Edge / Firefox / Safari で動く。インストール不要の Web アプリとする |
| 配置 | **静的ホスティングのみで動く**（GitHub Pages など）。サーバーを必須にしない。データはブラウザ内だけで処理し、外部へ送らない |
| オフライン | 一度読み込めば、ネットワークなしでも編集・保存できる（DB 検索などの外部連携を除く） |
| 性能 | 500 ノード規模でドラッグ時に 30fps 以上を保ち、GPML の読み込みが 1 秒以内に終わる |
| 互換性 | 書き出した GPML を QPX（qpx_widgets の `GpmlParser` と `PathwayD3View`）で読み込めて、正しく描画・ノード選択できる。PathVisio 3.x でも開ける |
| 品質 | モデル・GPML 変換・レイアウトに単体テストを書く。QPX のサンプル GPML と txt2gpml のサンプルを使ったラウンドトリップテストを CI で回す |
| 国際化 | UI は日本語と英語（最初は英語のみでも可） |
| ライセンス | 既存資産に合わせる（txt2gpml、qpx_widgets のライセンスを確認する） |

---

## 8. 技術方針（案）

### 8.1 構成

- **言語**: TypeScript
- **ビルド**: Vite
- **UI**: React。テーブル部分は TanStack Table か AG Grid（Community 版）を想定
- **描画**: SVG（D3 v7 を利用）。qpx_widgets と同じ技術にそろえ、描画ロジックを共有する
- **レイアウト**: txt2gpml の BFS ロジックを TypeScript へ移植する。追加で elkjs を採用する
- **XML**: ブラウザ標準の `DOMParser` / `XMLSerializer`
- **テスト**: Vitest、Playwright（E2E）

### 8.2 パッケージ分割（モノレポ）

```
packages/
  gpml-core/      # モデル、GPML 2013a パーサ・シリアライザ、検証、ID 採番（UI 非依存）
  gpml-render/    # SVG 描画（qpx_widgets の描画ロジックを抽出・一般化したもの）
  gpml-layout/    # BFS（txt2gpml から移植）、ELK ラッパ
  txt-format/     # txt2gpml 形式・TSV の読み書き
apps/
  builder/        # Web アプリ本体（GUI エディタ、テーブルエディタ）
```

- `gpml-render` は、将来 qpx_widgets 側からも使えるように作る。こうすると QPX とビルダーで描画が一致することを構造的に保証できる。
- txt2gpml（Python）は参照実装として扱い、仕様（入力形式・BFS レイアウト）を TypeScript へ移植する。Python 版はそのまま残し、テスト用の正解データ作りに使う。

### 8.3 Python バックエンドを使わない理由

- 静的ホスティングで配布でき、運用コストがかからない。
- QPX の描画コードはすでに TypeScript で書かれており、共有しやすい。
- 将来、サーバー側の処理が必要になった場合（DB 連携、XSD 検証など）は、任意の API として追加する。

---

## 9. 開発フェーズ（案）

| フェーズ | 内容 | 完了条件 |
|---|---|---|
| P0 基盤 | リポジトリ構成、`gpml-core` のモデル・パーサ・シリアライザ、テスト環境 | QPX のサンプル GPML 2 件と txt2gpml のサンプルでラウンドトリップテストが通る |
| P1 ビューア | `gpml-render` で読み込み・描画・ズーム、GPML の書き出し | QPX と同じ見た目で表示できる |
| P2 GUI 編集 | ノード追加・移動、Interaction / Anchor 作成、反応テンプレート、属性パネル、Undo / Redo | GUI だけで解糖系の一部を作り、QPX で表示・選択できる |
| P3 テーブル編集 | 3 表の編集、txt2gpml 形式の読み込み、貼り付け、GUI との同期、BFS レイアウト | txt2gpml のサンプルを読み込み、表と GUI の双方で編集できる |
| P4 品質・拡張 | 検証パネル、QPX 互換チェック、整列、Group、反応表、自動保存 | QPX 利用者が試用し、フィードバックを反映する |
| P5 連携 | ID 検索・変換、WikiPathways 読み込み、GPML 2021 対応 | ― |

---

## 10. 未決事項・確認事項

1. **対象 GPML のバージョン**: 当面は 2013a のみでよいか。QPX 側が 2021 形式に対応する予定はあるか。
2. **QPX の要件の明文化**: 発現データと結び付けるキーは `Xref ID` だけか（Database も見るか）。同じ Xref ID を持つ複数ノードは同時に選択されるという現在の挙動を前提にしてよいか。
3. **txt2gpml との関係**: txt2gpml の入力形式を正式仕様として固定し、ビルダーとの互換を保つか。それともビルダー側で拡張した形式（`Width`, `CenterX` などの列追加）を txt2gpml にも逆輸入するか。
4. **共有描画パッケージ**: `gpml-render` を qpx_widgets から使う形に、QPX 側も改修するか（する場合の時期）。
5. **ホスティング先**: GitHub Pages で公開するか、組織内に限定するか。
6. **反応表（TE-10）**: 可逆反応の表現（双方向矢印にするか、2 本の Interaction にするか）、補因子（ATP / NAD+ など）の扱い。
7. **リポジトリ名**: `Pathway2Cool`（旧称 `GPML2COOL`）。GitHub リポジトリは改名済み。
8. **追加属性の範囲**: 追加属性を付けられるのはノードと Interaction だけでよいか（Anchor・Group にも必要か）。QPX 側で追加属性を表示・利用する予定はあるか。
9. **基本属性の確定**: 属性パネルとテーブルに出す基本属性の一覧（5 章のモデルのうち、どれを表の列として既定で表示するか）。
