# テーブル入力仕様（案）

Pathway2Cool のテーブルエディタと、テキスト入出力の列仕様。txt2gpml の入力形式を**上位互換で拡張**したものとする。

## 共通ルール

- 列名は大文字小文字を区別しない。`[...]` で囲んだ列は省略できる。
- 区切り文字は TSV を標準とし、CSV（引用符に対応）も受け付ける。貼り付けられたデータの区切り文字は自動で判定する。
- 空のセルは「未指定」と扱い、既定値を使う。
- 参照列（`start_point`, `end_point`, `interaction`, `GroupRef`）には GraphId を書く。GUI 上ではラベル検索で選べるようにする。
- `GraphId` が空の行には、ID を自動で採番する。

## txt2gpml 形式（テキストファイル）

現在の PoC では、**テーブル画面へファイルをドロップ**するか、テーブル上部の **Open txt2gpml** で読み込む。`# pathway` / `# nodes` / `# interactions` / `# anchors` と、拡張の `# groups` に対応する。`# reactions` は未実装で、読み込み時にエラーを表示する。

- UTF-8（BOM 可）、CSV / TSV、CRLF / LF に対応する。引用符で囲んだセルでは、区切り文字・改行・`""` による引用符のエスケープを使える。
- `# nodes` は 1 行以上必要。省略した他のブロックは空として扱う。
- 既存のパスウェイを読み込んだ内容で置き換え、GUI と表の両方に反映する。Undo で読み込み前へ戻せる。
- 重複 GraphId、不明な参照、無効な数値、未対応ブロックなどはエラーとして表示し、編集中のパスウェイを保持する。
- 座標のないノードは簡易の幅優先配置を行い、酵素は接続先 Anchor の横に置く。Python 版の配置を完全に再現するものではない。明示した座標は保持する。読み込み後は GUI で配置を調整できる。
- GPML ファイル（`.gpml` / `.xml`）はテーブル側へのドロップでも従来の GPML 読み込みとして扱う。

```
# pathway
name,organism
Glycolysis,Bombyx mori

# nodes
Label,BiologicalType,GraphId,[Color],[Xref_db],[Xref_id],[GroupRef],[Width],[Height],[CenterX],[CenterY]

# interactions
start_point,end_point,BiologicalType,GraphId,[LineStyle],[ConnectorType],[StartArrowHead]

# anchors
interaction,position,GraphId

# groups
GroupId,Style,[GraphId]
```

## ノード表

| 列 | 必須 | 例 | 説明 |
|---|---|---|---|
| GraphId | ○（自動採番可） | `b9609` | ノード ID |
| Label | ○ | `glucose` | TextLabel。セル内の改行、または `\n` で改行する |
| BiologicalType | ○ | `Metabolite` | DataNode の Type（Metabolite / GeneProduct / Protein / Rna / Pathway など） |
| Xref_db | | `ChEBI` | Xref Database |
| Xref_id | GeneProduct は推奨 | `CHEBI:17234` | Xref ID。QPX が発現データと結び付けるときのキーになる |
| Color | | `0000ff` | 16 進の色（`#` なし）。既定は Metabolite が `0000ff`、それ以外は `000000` |
| GroupRef | | `e121e` | 所属する Group |
| Width / Height | | `180` / `25` | 空欄ならラベルから自動計算する |
| CenterX / CenterY | | `465` / `236` | 空欄なら自動レイアウトの対象にする |

## リレーション表（interactions）

| 列 | 必須 | 例 | 説明 |
|---|---|---|---|
| GraphId | ○（自動採番可） | `i0001` | |
| start_point | ○ | `d218b` | Node / Anchor / Group の ID |
| end_point | ○ | `a0001` | Node / Anchor / Group の ID |
| BiologicalType | ○ | `mim-conversion` | 終点の ArrowHead |
| StartArrowHead | | `Arrow` | 始点の ArrowHead（可逆反応など） |
| LineStyle | | `Broken` | 既定は Solid |
| ConnectorType | | `Elbow` | 既定は Straight |

## 追加属性の列（AT-02, AT-03）

ノード表とリレーション表では、`attr:` で始まる列を**追加属性**として扱う。`attr:EC` 列の値は、その要素の `<Attribute Key="EC" Value="…"/>` になる。

| 列 | 例 | 説明 |
|---|---|---|
| attr:&lt;Key&gt; | `attr:EC` = `2.7.1.1` | 追加属性。空のセルは「その属性を持たない」と扱い、書き出さない |

- 基本属性の列と同じ名前を `attr:` 付きで書いた場合も、追加属性として扱う（基本属性は上書きしない）。
- 書き出すときは、パスウェイ内に現れるキーをすべて列にする。並び順は基本属性の後ろで、キーの初出順とする。
- txt2gpml 形式のテキストでも、`# nodes` / `# interactions` ブロックの見出し行に `attr:` 列を書ける。txt2gpml（Python 版）はこの列を無視する。

## アンカー表

| 列 | 必須 | 例 | 説明 |
|---|---|---|---|
| GraphId | ○（自動採番可） | `a0001` | |
| interaction | ○ | `i0001` | Anchor を置く Interaction |
| position | ○ | `0.5` | Interaction 上の位置（0–1） |

## 反応表（拡張案、TE-10）

1 行で 1 つの反応を書き、読み込むときにノード表・リレーション表・アンカー表へ展開する。

```
# reactions
substrate,product,enzyme,[reversible]
glucose,glucose 6-phosphate,LOC101745054|LOC101740398,false
```

展開の規則:

1. `substrate` / `product` は、ノードのラベル（または GraphId）で既存ノードを探し、見つからなければ Metabolite ノードとして新しく作る。
2. `substrate` から `product` へ mim-conversion の Interaction を作り、`position = 0.5` の Anchor を置く。
3. `enzyme` が `|` 区切りで複数ある場合は、それらを Group にまとめ、Group から Anchor へ mim-catalysis を引く。1 つの場合は、その GeneProduct ノードから直接引く。
4. `reversible = true` の場合の表現は未決である（requirements.md 10 章）。
