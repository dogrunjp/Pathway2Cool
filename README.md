# Pathway2Cool (Pathway too cool!)

**English** | [日本語](README.ja.md)

A browser-based tool for creating and editing GPML (GPML 2013a) metabolic pathways for use with QPX. *Under development; a proof of concept is available in [`apps/poc`](apps/poc/README.md).*

- **GUI editor**: add and place nodes on a canvas, create Interactions / Anchors, and edit attributes
- **Table editor**: add and edit elements in bulk from node, relation, and anchor tables in txt2gpml format

Both editors share the same pathway model, so edits in one are reflected in the other.

## Quick start

Requires Node.js 26.13.0 (LTS, 26.x) (see [Requirements](#requirements)).

```sh
git clone https://github.com/dogrunjp/Pathway2Cool.git
cd Pathway2Cool
npm install
npm run dev
```

Open the URL shown in the terminal (default: http://localhost:5173/). A sample with one glycolysis reaction (D-Glucose → Glucose-6-phosphate, catalyzed by HK1) is displayed. Press `Ctrl + C` in the terminal to stop.

---

## Proof of concept

[`apps/poc`](apps/poc/README.md) contains a prototype of the core functionality, with the GUI and table sharing a single model. See [`apps/poc/README.md`](apps/poc/README.md) for usage and the simplifications made in the PoC.

## Requirements

- Node.js 26.13.0 or later in the 26.x LTS line (includes npm)
- A recent version of Chrome, Edge, Firefox, or Safari

<details>
<summary>Installing Node.js</summary>

Install the LTS release using one of the following:

- **Installer (macOS / Windows)**: download the Node.js 26 LTS installer from [nodejs.org](https://nodejs.org/) and run it.
- **Homebrew (macOS)**: `brew install node@26`
- **winget (Windows)**: `winget install OpenJS.NodeJS.LTS`

Then open a new terminal and run `node -v` to confirm a version is printed.
</details>

## Using the latest Node.js

Use the latest patch release in the **26.x LTS** line (minimum: 26.13.0). `npm install` does not update Node.js itself.

On macOS, download the **26.x LTS macOS installer (`.pkg`)** from the [official download page](https://nodejs.org/en/download), run it, and reopen Terminal. Check `node -v` and `npm -v`, then run `npm install` and `npm run dev` in the repository root. nvm is optional and is not included with macOS. If you already use nvm, run `nvm install && nvm use` in the repository root first.

See the [Japanese update guide](README.ja.md#最新のnodejsでの利用方法) for detailed macOS installer, Homebrew, nvm, and troubleshooting steps.

## Running the PoC

1. Clone the repository and move to its root.

   ```sh
   git clone https://github.com/dogrunjp/Pathway2Cool.git
   cd Pathway2Cool
   ```

2. Install dependencies (only the first time and whenever `package-lock.json` changes). The project uses npm workspaces, so run this in the **repository root**, not in `apps/poc`.

   ```sh
   npm install
   ```

3. Start the development server.

   ```sh
   npm run dev
   ```

4. Open the URL shown in the terminal (default: http://localhost:5173/).

5. Press `Ctrl + C` in the terminal to stop.

If port 5173 is in use, Vite picks a free port automatically (open the URL shown in the terminal). To choose a port, pass it like `npm run dev -- --port 5180`.

## Opening an existing GPML

Click **Open GPML** in the toolbar, or drag and drop a GPML file onto the page. Only GPML 2013a (`http://pathvisio.org/GPML/2013a`) can be loaded. Download your edits with **Save GPML**.

## Opening txt2gpml text

Give Claude a pathway figure from a PMC article together with an instruction document to generate txt2gpml text, then import it into Pathway2Cool for editing. See the [figure conversion guide (Japanese)](docs/instruction/README.md) for details.

Drop a txt2gpml text file onto the **table pane**, or click **Open txt2gpml** above the table. This replaces the current pathway and updates both views. Undo restores the previous pathway; errors leave it unchanged. Nodes without coordinates receive an initial layout.

CSV / TSV sections `# pathway`, `# nodes`, `# interactions`, `# anchors`, and `# groups` are supported. `# reactions` is not supported yet. See the [table format specification (Japanese)](docs/table-format.md).

## Testing and building

```sh
npm test                           # unit tests for the model and GPML conversion (Vitest)
npm run build                      # type check and production build (output: apps/poc/dist)
npm run preview -w apps/poc        # preview the build locally
```

Round-trip tests using the WP550 and QPX sample GPML files run only when those files exist locally; otherwise they are skipped.

## Troubleshooting

| Symptom | Fix |
|---|---|
| `npm install` or `npm run dev` fails | Check the Node.js version with `node -v`. Use Node.js 26.13.0 or later in the 26.x LTS line; run `nvm install && nvm use` if using nvm. |
| Dependencies seem broken | Delete `node_modules` in the repository root and run `npm install` again. |

## Development documents (Japanese)

- [docs/requirements.md](docs/requirements.md): requirements specification
- [docs/existing-assets.md](docs/existing-assets.md): survey of existing assets (txt2gpml, qpx_widgets)
- [docs/table-format.md](docs/table-format.md): table input specification (draft)

## Related projects

- [txt2gpml](https://github.com/dogrun-inc/txt2gpml): Python tool that generates GPML from text
- [QPX](https://github.com/bonohu/qpx) / qpx_widgets: displays GPML pathways with expression data in Jupyter
