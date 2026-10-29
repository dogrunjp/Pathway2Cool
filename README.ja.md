# Pathway2Cool (Pathway too cool!)

[English](README.md) | **日本語**

QPX で使う代謝パスウェイの GPML（GPML 2013a）を、Web ブラウザだけで作成・編集するためのツール。*開発準備中。試作（PoC）は [`apps/poc`](apps/poc/README.md) にある。*

- **GUI エディタ**: キャンバス上でノードの追加・配置、Interaction / Anchor の作成、属性の編集を行う
- **テーブルエディタ**: txt2gpml 形式のノード表・リレーション表・アンカー表から、要素をまとめて追加・編集する

2 つのエディタは同じパスウェイモデルを共有し、編集内容は相互に反映される。

## クイックスタート

Node.js 20.13 以上が必要（[必要なもの](#必要なもの)参照）。

```sh
git clone https://github.com/dogrunjp/Pathway2Cool.git
cd Pathway2Cool
npm install
npm run dev
```

ターミナルに表示される URL（既定は http://localhost:5173/ ）をブラウザで開く。解糖系の 1 反応（D-Glucose → Glucose-6-phosphate を HK1 が触媒）のサンプルが表示される。終了するときはターミナルで `Ctrl + C`。

---

## 試作（PoC）

[`apps/poc`](apps/poc/README.md) に、GUI とテーブルが同じモデルを共有する基本機能の試作がある。操作方法と、PoC で割り切った点は [`apps/poc/README.md`](apps/poc/README.md) を参照。

## 必要なもの

- Node.js 20.13 以上（npm が付属する）
- 最新の Chrome / Edge / Firefox / Safari

<details>
<summary>Node.js のインストール</summary>

次のどれかの方法で LTS 版を入れる。

- **インストーラ（macOS / Windows 共通）**: [nodejs.org](https://nodejs.org/) から LTS 版のインストーラをダウンロードして実行する。
- **Homebrew（macOS）**: `brew install node`
- **winget（Windows）**: `winget install OpenJS.NodeJS.LTS`

入れたら、新しく開いたターミナルで `node -v` を実行し、バージョンが表示されることを確かめる。
</details>

## 起動手順

1. リポジトリを取得し、ルートのディレクトリへ移動する。

   ```sh
   git clone https://github.com/dogrunjp/Pathway2Cool.git
   cd Pathway2Cool
   ```

2. 依存パッケージを入れる（初回と、`package-lock.json` が変わったときだけ）。npm workspaces を使っているので、`apps/poc` ではなく、**リポジトリのルート**で実行する。

   ```sh
   npm install
   ```

3. 開発サーバーを起動する。

   ```sh
   npm run dev
   ```

4. ターミナルに表示される URL（既定は http://localhost:5173/ ）をブラウザで開く。

5. 終了するときは、ターミナルで `Ctrl + C` を押す。

ポート 5173 がほかのアプリで使われている場合は、Vite が空いているポートを自動で選ぶ（ターミナルに表示される URL を開く）。ポートを指定したい場合は `npm run dev -- --port 5180` のように渡す。

## 既存の GPML を開く

ツールバーの **Open GPML** でファイルを選ぶか、GPML ファイルをブラウザの画面へドラッグ＆ドロップする。GPML 2013a（`http://pathvisio.org/GPML/2013a`）だけを読み込める。編集した結果は **Save GPML** でダウンロードできる。

## テストとビルド

```sh
npm test                           # モデル・GPML 変換の単体テスト（Vitest）
npm run build                      # 型検査と本番ビルド（apps/poc/dist に出力）
npm run preview -w apps/poc        # ビルド結果をローカルで確認
```

WP550 と QPX のサンプル GPML を使うラウンドトリップテストは、ローカルにそのファイルがある場合だけ実行され、ない場合はスキップされる。

## うまく動かないとき

| 症状 | 対処 |
|---|---|
| `npm install` や `npm run dev` でエラーになる | `node -v` で Node.js のバージョンを確認する。Node 20.13 で動くように Vite 6 / Vitest 3 を使っている（Vite 7 以降に上げる場合は Node 20.19 以上が必要）。 |
| 依存関係が壊れた | ルートの `node_modules` を消してから `npm install` をやり直す。 |

## 開発資料

- [docs/requirements.md](docs/requirements.md) — 要件定義書
- [docs/existing-assets.md](docs/existing-assets.md) — 既存資産（txt2gpml、qpx_widgets）の調査
- [docs/table-format.md](docs/table-format.md) — テーブル入力仕様（案）

## 関連プロジェクト

- [txt2gpml](https://github.com/dogrun-inc/txt2gpml) — テキストから GPML を生成する Python ツール
- [QPX](https://github.com/bonohu/qpx) / qpx_widgets — GPML のパスウェイと発現データを Jupyter で表示するツール
