# 既存資産の調査

Pathway2Cool を設計するにあたり、流用・参照する 2 つの既存資産を調査した（2026-10-06 時点のスナップショット）。開発を進める中で更新はしない。QPX 互換のための恒常的な制約は CLAUDE.md にまとめている。

| 資産 | 場所 | 言語 | 役割 |
|---|---|---|---|
| txt2gpml | `workspace/bio/txt2gpml` | Python | テキスト（CSV ブロック）から GPML 2013a を生成する |
| qpx_widgets | `workspace/qps/qpx/qpx_widgets` | TypeScript（D3 v7）+ Python | QPX で GPML を描画し、ノードを選択する Jupyter ウィジェット |

---

## 1. txt2gpml

### 1.1 処理の流れ

```
入力テキスト ──read_pathway_from_text.py──▶ dict（pathway / nodes / interactions / anchors）
            ──bfs_positions.py（既定）または node_position.py（networkx + graphviz の circo/dot など）──▶ ノード座標
            ──interaction_position.py / get_rel_xy.py──▶ 端点の X/Y と RelX/RelY
            ──pathway_attributes.py──▶ GPML 用の dict（docs/dict_schema.txt）
            ──txt2gpml.py dict2etree()──▶ GPML 2013a（ElementTree）
```

### 1.2 入力形式

```
# pathway
name,organism

# nodes
Label,BiologicalType,GraphId,[Color],[Xref_db],[Xref_id]

# interactions
start_point,end_point,BiologicalType,GraphId,[LineStyle]

# anchors
interaction,position,GraphId
```

- ブロックは `# <種類>` で始まり、空行で終わる。各ブロックの 1 行目はヘッダー。
- `interactions` の `BiologicalType` は、終点の `ArrowHead` として出力される（`Arrow`, `mim-catalysis` など）。
- Anchor に接続する Interaction では、Anchor を **end_point** 側に書かなければならない。

### 1.3 Pathway2Cool に活かす点

- **3 表（ノード / リレーション / アンカー）による入力モデル**は、そのままテーブルエディタの基本形にできる。
- **BFS レイアウトの方針**（`src/README.md`）: ルートからの距離ごとに y 座標をそろえ、同じ距離のノードを等間隔に並べ、Anchor に付くノードは Anchor から垂直方向に伸ばした先に置く。代謝経路の縦並びに向いており、LY-01 の土台にする。
- **RelX/RelY の決め方**（`get_rel_xy.py`）: 接続先の向きから、ノードのどの辺に接続するかを決めている。

### 1.4 制約・課題（Pathway2Cool で解消したい点）

| 項目 | 現状 | Pathway2Cool での扱い |
|---|---|---|
| CSV の分割 | `str.split(',')` で単純に分割しているため、`beta-D-fructose 1,6-bisphosphate` のようにカンマを含むラベルが壊れる | 引用符に対応した CSV パーサか、TSV を標準にする |
| ノードサイズ | Width = 150, Height = 25 で固定 | ラベル長に合わせて自動計算し、表で指定もできるようにする |
| Interaction の点 | 2 点（始点・終点）のみ。ArrowHead は終点にだけ付く | 複数点と Elbow に対応する。始点側の ArrowHead にも対応する |
| Anchor の向き | Anchor は end_point 側でなければならない | どちら側でも受け付ける |
| Group | 未実装（README の To be implemented に記載） | 対応する（GE-10, TE-11） |
| ID の形式 | README では「5 桁または 8 桁、先頭 a–f」とあるが、サンプルは `n0001` や `n00010` を使っており一致しない | 採番ルールを決め（requirements.md 5 章）、読み込み時は任意の文字列を受け入れる |
| Interaction の Xref | 常に空 | 編集できるようにする（Rhea ID などを想定） |
| 出力の固定値 | ZOrder、FontSize、InfoBox 位置などを固定値で出力している | モデルの値を出力する（既定値はあってよい） |

---

## 2. qpx_widgets

### 2.1 構成

- `qpx_widgets/gpml_parser.py`（Python）: `GpmlParser` が GPML を読み、JSON にしてウィジェットへ渡す。
- `src/widget.ts`（TypeScript）: 次の 3 つのウィジェット。
  - `PathwayD3View`: パスウェイを描画し、ノードを選択する
  - `HeatmapView`: 発現ヒートマップ
  - `DataTableView`: 発現テーブル

### 2.2 描画ロジック（`PathwayD3View`）— 流用候補

| 関数 | 内容 |
|---|---|
| `drawPathway` | `baseLayer`（Group）と `secondLayer`（Link → Node → Arc → Text）の 2 層構成で描く |
| `drawNodes` | `rect`。`ShapeType === 'RoundRectangle'` のときは角丸。枠線の色は `Color`、塗りは白 |
| `drawNodeTexts` | 改行（`\n`）を `tspan` に分けて描く。フォント名・サイズ・太字・斜体・下線・取り消し線に対応する |
| `drawLinks` | Straight の場合は Point の X/Y を結ぶ。`ConnectorType="Elbow"` の場合は `calculateWayPoints` で、RelX/RelY から接続する辺を判定して L 字またはコの字の経由点を作る。`mim-inhibition` の場合はマーカー幅の分だけ線を短くする |
| `arrowHeadType` / `addMarkers` | ArrowHead からマーカーへの対応表。`Arrow` / `mim-conversion` / `mim-modification` は ▶、`mim-catalysis` は ○、`mim-inhibition` は ┃、`mim-binding` は >、`mim-stimulation` / `mim-necessary-stimulation` は ▷ |
| `drawGroups` | メンバーノードを囲む矩形（余白 10）を描く。`Complex` は八角形、それ以外は破線の矩形 |
| `drawArcs` | Shape のうち `Arc` を描く |
| `drawHeader` | パスウェイ名・生物種・文献を表示する |
| ズーム・選択 | d3-zoom によるズーム・パン、`zoomToFit`、Shift + ドラッグの矩形選択、Ctrl / Cmd クリックの追加選択 |
| コメント | ノードの Comment をツールチップで表示する（always / hover / never の切り替え） |

Pathway2Cool の `gpml-render` は、これらを**ウィジェットや Jupyter に依存しない純粋な描画モジュール**として抽出・一般化して作る。編集用の機能（選択ハンドル、接続点、ドラッグ）は、描画層の上に別の層として重ねる。

### 2.3 QPX 側の仕様で、Pathway2Cool の出力が満たすべき点

Pathway2Cool が書き出す GPML の制約になるため、特に重要である。

1. **名前空間は `http://pathvisio.org/GPML/2013a` に固定**されている。ほかの名前空間（GPML 2021 など）では何も読み込まれない。
2. **Point の `GraphRef` を読んでいない**（`point_attributes` には `GraphId` しか含まれていない）。描画には Point の **X/Y の値がそのまま使われる**。そのため、ノードを動かした後に端点の X/Y を再計算しないと、QPX ではずれて表示される。
3. Straight 線では `X + RelX`, `Y + RelY` を描画座標にしている（RelX/RelY は ±1 程度なので、実際の影響は小さい）。
4. Anchor は `GraphId` しか読んでおらず、Anchor の座標は計算していない。Anchor に接続する Interaction は、その Point の X/Y で描かれる。したがって **Anchor を参照する Point の X/Y も、Anchor の実座標と一致させる**必要がある。
5. **ノードの選択と発現データの結び付けには、Xref の `ID` が使われる**（`node.ID`）。同じ Xref ID を持つノードは一緒に選択される。Xref ID が空のノードは、発現データと結び付かない。
6. `Color` がない場合、ノードは `000000` として扱われる。
7. Group は `GroupId` / `Style` だけを読み、範囲はメンバーノードの外接矩形から計算する。Group 自身の座標は使わない。
8. `Label` 要素は読み込まれない（文字の注記は描画されない）。Shape は `Arc` だけが描画される。
9. 改行入りの TextLabel（`&#xA;`）は複数行で表示される。QPX のサンプル GPML では「遺伝子記号 + 改行 + 正式名」という書き方がよく使われている。

### 2.4 QPX のサンプル GPML から分かる実際の使われ方

`qpx/gpml/` の 2 ファイル（Bmori_glycolysis_gene.gpml, Bmori_ecdysone_biosynthesis_gene.gpml）を集計した結果:

| 項目 | 内容 |
|---|---|
| DataNode の Type | GeneProduct（34）、Metabolite（29）、Pathway（1） |
| ArrowHead | mim-conversion（27）、mim-catalysis（28）、Arrow（3） |
| Xref Database | Entrez Gene（33）、ChEBI（22）、HMDB（2）、PubChem-substance（2）、Wikidata（3） |
| ConnectorType | Straight と Elbow が混在している |
| Group | 両方の Style（Group, Complex）が使われている。複数の酵素（アイソザイム）を 1 つの Group にまとめ、Group へ触媒の矢印を引いている |
| GraphId | `b4663` のような 5 桁 16 進数と、`id1c9c1293` のような形式が混在している。GraphId のない Interaction もある |

つまり、QPX の代謝パスウェイの典型は「**代謝物を mim-conversion でつなぎ、その Anchor へ、遺伝子（またはその Group）から mim-catalysis を引く**」という形である。Pathway2Cool の反応テンプレート（GE-05）と反応表（TE-10）は、この形を最短の操作で作れるようにすることを狙う。
