# Pathway2Cool

QPX で使う代謝パスウェイの GPML 2013a を、ブラウザ上で作成・編集する Web ツール。GUI エディタとテーブルエディタ（ノード / リレーション / アンカー表）の 2 つのビューが、1 つのパスウェイモデルを共有する。

## 資料

- 要件・技術方針・未決事項: [docs/requirements.md](docs/requirements.md)
- テーブル / テキスト入力の列仕様: [docs/table-format.md](docs/table-format.md)
- 既存資産の調査（開発開始時点のスナップショット）: [docs/existing-assets.md](docs/existing-assets.md)

仕様を変えたら、該当する docs も同じ変更の中で更新する。

## 関連リポジトリ（ローカル）

- txt2gpml（Python。入力形式と BFS レイアウトの参照実装）: `/Users/oec/Dropbox/workspace/bio/txt2gpml`
- QPX（GPML の利用先）: `/Users/oec/Dropbox/workspace/qps/qpx`
  - 描画: `qpx_widgets/src/widget.ts`（`PathwayD3View`）
  - 読み込み: `qpx_widgets/qpx_widgets/gpml_parser.py`
  - サンプル GPML: `gpml/*.gpml`

## 守るべき不変条件

出力する GPML は、QPX でそのまま正しく描画・選択できなければならない。QPX の現在の実装から、次の制約がある。QPX のパーサや描画を変更する場合は、この節も見直す。

- 名前空間は `http://pathvisio.org/GPML/2013a` にする（QPX はほかの名前空間を読まない）。
- **Point の X/Y を常に正確に書き出す**。QPX は `GraphRef` を解決せず、X/Y の値をそのまま描画に使う。ノードや Anchor を動かしたら、参照している端点の X/Y を再計算する。
- QPX は Xref の `ID` を使って、ノードの選択と発現データの結び付けを行う。GeneProduct の Xref ID が空のものは、検証で警告する。
- 読み込んだ GPML のうち、モデルが対応していない要素・属性は保持し、そのまま書き戻す（ラウンドトリップで情報を失わない）。既存の GraphId は書き換えない。

## 規約

- ドキュメントは日本語で書く。
