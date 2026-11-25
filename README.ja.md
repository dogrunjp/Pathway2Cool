# Pathway2Cool (Pathway too cool!)

[English](README.md) | **日本語**

QPX で使う代謝パスウェイの GPML（GPML 2013a）を、Web ブラウザだけで作成・編集するためのツール。

- **GUI エディタ**: キャンバス上でノードの追加・配置、Interaction / Anchor の作成、属性の編集を行う
- **テーブルエディタ**: txt2gpml 形式のノード表・リレーション表・アンカー表から、要素をまとめて追加・編集する

2 つのエディタは同じパスウェイモデルを共有し、編集内容は相互に反映される。

## クイックスタート

Node.js 26.13.0 以上の 26.x LTS が必要（[必要なもの](#必要なもの)参照）。

```sh
git clone https://github.com/dogrunjp/Pathway2Cool.git
cd Pathway2Cool
npm install
npm run dev
```

ターミナルに表示される URL（既定は http://localhost:5173/ ）をブラウザで開く。解糖系の 1 反応（D-Glucose → Glucose-6-phosphate を HK1 が触媒）のサンプルが表示される。終了するときはターミナルで `Ctrl + C`。

---

## 使い方

エディタの操作方法と現在の制約は、[アプリケーションの README](apps/poc/README.md) を参照。

## 必要なもの

- Node.js 26.13.0 以上の 26.x LTS（npm が付属する）
- 最新の Chrome / Edge / Firefox / Safari

## 最新のNode.jsでの利用方法

本プロジェクトは **Node.js 26.13.0 以上の 26.x LTS** を使用する（2026年11月11日に確認した最新 LTS は 26.13.0）。26.x の最新の修正版を使う。新しいメジャーバージョンへ移行する際は、プロジェクト側の対応確認と設定更新が必要になる。

まず、ターミナルで現在のバージョンを確認する。

```sh
node -v
npm -v
```

`v24.22.1` などの 24.x や 20.x が表示された場合、または `node` が見つからない場合は、以下の手順で更新・インストールする。`npm install` はプロジェクトの依存パッケージを入れるコマンドであり、Node.js 本体は更新しない。

### macOS：公式インストーラで更新する

nvm や Homebrew を使っていない場合は、この方法で更新できる。

1. [Node.js 公式ダウンロードページ](https://nodejs.org/en/download)で **26.x LTS** を選び、macOS 用の **Installer（`.pkg`）** をダウンロードする。
2. ダウンロードした `.pkg` を開き、画面の指示に従ってインストールする。公式インストーラで入れた古い Node.js も同じ手順で更新できる。
3. ターミナルを閉じて開き直し、`node -v` が **v26.13.0 以上の 26.x**、`npm -v` がバージョン番号を表示することを確認する。
4. プロジェクトのルート（`package.json` のあるフォルダ）で起動する。

   ```sh
   cd /path/to/Pathway2Cool  # 実際の保存場所に置き換える
   npm install
   npm run dev
   ```

ターミナルに表示された URL をブラウザで開く。終了は `Ctrl + C`。

### すでに nvm を使っている場合

プロジェクトのルートで次を実行する。`.nvmrc` に指定した検証済みのバージョンをインストールし、切り替える。

```sh
nvm install
nvm use
node -v
npm install
npm run dev
```

`zsh: command not found: nvm` は、nvm がインストールされていないか、シェルに読み込まれていないことを示す。nvm は macOS に標準では付属しない。nvm を利用していなければ、上記の公式インストーラの手順で進められる。

### Homebrew で管理している場合

既存の Node.js を Homebrew で管理している場合は、同じ方法で 26.x に更新する。

```sh
brew update
brew install node@26  # 未インストールの場合
brew upgrade node@26 # インストール済みの場合
export PATH="$(brew --prefix node@26)/bin:$PATH"
node -v
npm -v
```

以後のターミナルでも 26.x を使うには、上の `export PATH=...` の行を `~/.zshrc` に記載する。その後、プロジェクトのルートで `npm install` と `npm run dev` を実行する。

### 更新しても古いバージョンが表示される場合

```sh
which -a node
```

複数の Node.js が入っていると、先に見つかったものが使われる。nvm 利用時は `nvm use`、Homebrew 利用時は上記の PATH 設定を確認する。本プロジェクトは `.npmrc` の `engine-strict=true` により、対象外の Node.js での `npm install` を拒否する。

Windows では [公式ダウンロードページ](https://nodejs.org/en/download)から 26.x LTS の Windows 用インストーラを実行し、新しいターミナルでバージョンを確認する。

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

実験機能 **Auto layout (experimental)** で、開いている GPML 全体を階層・円形配置できる。Undo 1 回で実行前へ戻せる。[試し方・アルゴリズム・制約](docs/auto-layout-experiment.md)を参照。

## txt2gpml 形式のテキストを開く

Claude に PMC 論文のパスウェイ図と instruction ドキュメントを指定して変換を依頼すると、txt2gpml 形式のテキストを生成し、Pathway2Cool に読み込んで編集できる。手順は [図からの変換ガイド](docs/instruction/README.ja.md) を参照。

右側の**テーブル画面へテキストファイルをドロップ**するか、テーブル上部の **Open txt2gpml** で選ぶ。現在の内容を置き換え、キャンバスと表に反映する。座標がないノードには初期配置を行う。Undo（⌘Z）で読み込み前へ戻せる。読み込みエラー時は現在の内容を保持する。

CSV / TSV の `# pathway` / `# nodes` / `# interactions` / `# anchors` / `# groups` に対応する。`# reactions` は未対応。詳しくは [テーブル入力仕様](docs/table-format.md) を参照。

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
| `npm install` や `npm run dev` でエラーになる | `node -v` で Node.js のバージョンを確認する。Node.js 26.13.0 以上の 26.x LTS を使う。nvm 利用時は `nvm install && nvm use` で切り替える。 |
| 依存関係が壊れた | ルートの `node_modules` を消してから `npm install` をやり直す。 |

## 開発資料

- [docs/requirements.md](docs/requirements.md) — 要件定義書
- [docs/existing-assets.md](docs/existing-assets.md) — 既存資産（txt2gpml、qpx_widgets）の調査
- [docs/table-format.md](docs/table-format.md) — テーブル入力仕様（案）

## 関連プロジェクト

- [txt2gpml](https://github.com/dogrun-inc/txt2gpml) — テキストから GPML を生成する Python ツール
- [QPX](https://github.com/bonohu/qpx) / qpx_widgets — GPML のパスウェイと発現データを Jupyter で表示するツール
