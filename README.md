# GPML2COOL

QPX で使う代謝パスウェイの GPML（GPML 2013a）を、Web ブラウザだけで作成・編集するためのツール（開発準備中）。

- **GUI エディタ**: キャンバス上でノードの追加・配置、Interaction / Anchor の作成、属性の編集を行う
- **テーブルエディタ**: txt2gpml 形式のノード表・リレーション表・アンカー表から、要素をまとめて追加・編集する

2 つのエディタは同じパスウェイモデルを共有し、編集内容は相互に反映される。

## 試作（PoC）

[apps/poc](apps/poc/README.md) に、GUI とテーブルが同じモデルを共有する基本機能の試作がある。

```sh
npm install
npm run dev
```

## 開発資料

- [docs/requirements.md](docs/requirements.md) — 要件定義書
- [docs/existing-assets.md](docs/existing-assets.md) — 既存資産（txt2gpml、qpx_widgets）の調査
- [docs/table-format.md](docs/table-format.md) — テーブル入力仕様（案）

## 関連プロジェクト

- txt2gpml — テキストから GPML を生成する Python ツール
- QPX / qpx_widgets — GPML のパスウェイと発現データを Jupyter で表示するツール
