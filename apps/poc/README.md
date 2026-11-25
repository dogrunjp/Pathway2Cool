# Pathway2Cool

GUI エディタとテーブルエディタが 1 つのパスウェイモデルを共有する、GPML の作成・編集ツール（[requirements.md](../../docs/requirements.md) 3・6 章）。

## 動かし方

```sh
npm install        # リポジトリのルートで
npm run dev        # http://localhost:5173/
npm test           # モデル・GPML 変換の単体テスト
```

Node.js 26.13.0 以上の 26.x LTS を使用する。ルートの `.nvmrc` / `.node-version` は 26.13.0 を指定している。nvm 利用時はルートで `nvm install && nvm use` を実行する。

## できること

| 操作 | 内容 |
|---|---|
| ノード追加 | ツールバーの「＋ Metabolite / GeneProduct / Pathway」で、表示中の中心付近に置く |
| エッジ追加 | 「Conversion / Catalysis / Arrow / Inhibition」で未接続のエッジを置く。ノードを 2 つ選んで（Shift + クリック）押すと、その 2 つを最寄りの接続点でつなぐ |
| 接続点 | ノードにマウスを乗せると、四隅と各辺の中点に接続点（○）が出る。ここからドラッグするとエッジを作れる |
| 端点の付け替え | エッジを選ぶと両端にハンドルが出る。ノードの近くで離すと最寄りの接続点（RelX / RelY）に、Anchor の上で離すと Anchor に、別のエッジの線上で離すと Anchor を作ってそこに接続する |
| Anchor | 選んだエッジに「◦ Anchor」で中点に置く。ドラッグで線に沿って動かせる |
| ドラッグ | ノード（複数選択可）、未接続のエッジ、Anchor を動かせる。つながっている端点の X/Y は自動で再計算される |
| 整列 | ノードを 2 つ以上選んで「⇹ Middle」（縦位置の中心揃え: CenterY を揃えて横一列）または「⇵ Center」（横位置の中心揃え: CenterX を揃えて縦一列）を押す。揃える先は、選択したノード全体の外接矩形の中心。エッジ・Anchor は対象外で、つながっている端点は追従する |
| 自動レイアウト（実験） | 「Auto layout (experimental)」で開いている経路全体を階層・円形配置する。Group と接続を保ち、Undo 1 回で元に戻せる。[実験手順と制約](../../docs/auto-layout-experiment.md)を参照 |
| 属性編集 | ダブルクリック（キャンバスでもテーブルの行でも）で属性ダイアログを開く。属性は WP550 で使われている DataNode / Interaction / Anchor の属性と、追加属性（`<Attribute Key Value>`） |
| パスウェイの属性 | テーブル側の「Pathway」タブで、Name, Organism, Source（GPML の Data-Source）, Author を編集する。Enter またはフォーカス移動で確定する。Name は必須で、空にすると元の値に戻る。Name はツールバーでも編集できる |
| テーブル | ノード / エッジ / アンカーの 3 表。キャンバスでの編集はすぐに表へ反映される。セルを直接編集すると、Enter またはフォーカス移動で確定してキャンバスへ反映される |
| 選択の同期 | キャンバスで選ぶと該当する表に切り替わり、行が強調される。行をクリックするとキャンバス側も選択される |
| 画面の言語 | ボタン・タブ・ダイアログなど、画面の表示は英語（requirements.md 7 章の国際化。最初は英語のみ） |
| その他 | Undo / Redo（⌘Z / ⇧⌘Z）、Delete で削除、ホイールでズーム、背景ドラッグでパン、GPML を開く（ドラッグ＆ドロップ可）・保存 |

## txt2gpml ファイルを開く

右側のテーブル画面に txt2gpml 形式のテキストファイルをドロップするか、テーブル上部の **Open txt2gpml** で選ぶ。現在のパスウェイを読み込んだ内容で置き換え、キャンバスと表の両方に反映する。Undo（⌘Z）で読み込み前へ戻せる。エラー時は現在の内容を保持する。

`# pathway` / `# nodes` / `# interactions` / `# anchors` / `# groups` の CSV・TSV に対応する。座標がないノードには簡易の初期配置を行う。`# reactions`、テキストへの書き出し、TSV の貼り付けは未対応。詳細は [テーブル入力仕様](../../docs/table-format.md) を参照。

GPML は従来どおり **Open GPML** またはドラッグ＆ドロップで開ける。

## 構成

```
src/
  model/        UI に依存しない部分（将来 packages/gpml-core へ移す）
    types.ts        Pathway モデル
    commands.ts     編集コマンド（GUI とテーブルの両方がこれを呼ぶ）
    attributes.ts   属性定義。ダイアログの項目とテーブルの列は、どちらもここから作る
    geometry.ts     接続点・Anchor・Elbow 経路の計算、端点 X/Y の再計算
    layout.ts       GPML の接続に基づく実験用の階層・円形レイアウト
    gpml.ts         GPML 2013a の読み書き
  store.ts      唯一の正本（状態、Undo / Redo、選択）
  ui/           Canvas（SVG）、TablePanel、AttributeDialog、AttrInput（セルとダイアログ共通の入力欄）
```

## 現在の制約

- Label・Shape・Biopax など、モデル化していない要素は生 XML のまま保持して書き戻す（表示はするが編集はできない）。
- DataNode・Interaction・Point・Anchor（とその Graphics・Xref）の未対応の XML 属性（FontName、Align など）は `extra` に保持して書き戻すが、画面には出さず編集もできない。ラウンドトリップのテストでは、元ファイルのすべての要素が属性の値まで含めて書き出しに残ることを確かめている。
- Elbow は中間点のない 2 点の場合だけ、端点の辺の向きから直角の経路を組み立てる（PathVisio で外側へ回り込む経路は未対応）。中間点の編集もできない。
- 矩形選択、中心揃え以外の整列（左・右・上・下揃え、等間隔配置）、コピー＆ペースト、TSV の貼り付けは未実装。自動再レイアウトは経路全体への実験機能のみで、未配置・選択ノードだけの配置は未対応。

## 未実装の機能

要件に含まれているが、まだ実装されていない機能。

| 機能 | 要件 | 現状 | 必要なこと |
|---|---|---|---|
| Group（複数のノードをまとめる GPML の構造） | GE-10, TE-11, RD-04 | 読み込んだ Group は生 XML のまま書き戻し、枠の表示と端点の参照先としてだけ扱う。ノードの GroupRef には既存の Group を選べる | 選択したノードから Group / Complex を作る・解除する、メンバーの追加・削除、Style などの Group の属性の編集、Group ごとの移動、Group 表 |
| パスウェイの属性（GPML のルート要素）の残り | AT-07 | Name, Organism, Data-Source, Author は「Pathway」タブで編集できる（AT-06）。そのほかの属性と、Pathway 直下の Comment は保持して書き戻すだけ | Maintainer, Email, Version, License, Last-Modified と Pathway 直下の Comment を「Pathway」タブで編集できるようにする |
