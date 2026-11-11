---
name: pmc-figure-to-txt2gpml
description: Use when drafting txt2gpml input files from pathway figures (images) in PMC open-access articles, as the step before layout in Pathway2Cool.
---

# PMC pathway figure → txt2gpml draft conversion

This guide tells Claude how to read pathway figures (jpeg/png) from PMC open-access articles and write input text for txt2gpml (https://github.com/dogrun-inc/txt2gpml).

The output is a **draft** that a person will refine in Pathway2Cool. Convert every figure under the same rules, even at the cost of some accuracy in individual figures.

## 1. Receiving input

- Uploaded images may lose their original file names (they arrive as `image.jpg`). Take file names in the form `PMC1234567_F1.jpg` from the list in the message text.
- Assume the images are attached in the same order as the list, and match them up that way.
- If there is no list, ask for the PMC ID and figure number before converting.
- When handling the first figure, check the txt2gpml README and `docs/` once:
  `git clone --depth 1 https://github.com/dogrun-inc/txt2gpml.git`

## 2. Output

- Name each file `PMC<ID>_F<figure number>_txt2gpml.txt`. Always include the figure number, so that files from several figures of the same article do not collide.
- Use the format below, with one blank line between blocks.

```
# pathway
name,organism
<English name describing the figure>,<scientific name of the organism>

# nodes
Label,BiologicalType,GraphId
GLC,Metabolite,n0001
glk,GeneProduct,b0001

# interactions
start_point,end_point,BiologicalType,GraphId[,LineStyle]
n0001,n0002,Arrow,i0001
b0001,a0001,mim-catalysis,i0002

# anchors
interaction,position,GraphId
i0001,0.5,a0001
```

- Add the `LineStyle` column only when the figure has at least one dashed reaction. In that case, end every non-Broken line with a trailing comma so that all lines have the same number of columns.
- ID scheme: metabolites `n0001`…, gene products `b0001`…, interactions `i0001`…, anchors `a0001`….

## 3. Rules for reading the figure

**Node types**
- Compound names at the ends or along a line (GLC, G6P, etc.) are `Metabolite`.
- Gene or enzyme names on or beside a line (glk, pgl, etc.) are `GeneProduct`. Connect them as catalysts to an anchor on that reaction line.
- Boxes that stand for a whole pathway, such as "TCA cycle" or "PPP", are `Pathway`.

**Merging nodes**
- If a metabolite with the same label appears several times in a figure, make it one node.
- Keep differently labeled nodes separate, even when they are the same compound (e.g. GAP and G3P).
- Split the same substance inside and outside the cell, as in `GLC (ext)` and `GLC`.

**Reactions**
- Use gene names exactly as written in the figure; do not split operon notations such as `sdhABCD`. Expand shorthand such as `(pfkA, B)` into `pfkA` and `pfkB`.
- Correct obvious typos and mention them in the report (e.g. sugC → sucC).
- Represent a double-headed arrow as a single `Arrow` in the direction of the figure's main flow.
- When the reverse direction has a different enzyme, add it as a separate reaction (e.g. pfk and fbp, ppc and pckA).
- Set `LineStyle` to `Broken` for dashed lines.

**What to omit**
- Cofactors and currency metabolites: ATP, ADP, AMP, NAD(P)(H), CO₂, CoA, Pi, PPi, FAD(H2), GTP, etc.
- Regulators, regulatory lines, expression values, color coding, and drawings of genetic constructs.
- Deletion marks (×, ‖). Enter those reactions as ordinary lines.

**Two-substrate reactions and by-products**
- For a two-substrate reaction (e.g. Ac-CoA + OXA → CIT), make `OXA→CIT` the main reaction and draw an `Arrow` from the co-substrate to that reaction's anchor.
- If a by-product matters further along the pathway (e.g. Formate from pfl), add it as a separate reaction catalyzed by the same gene, `Pyruvate→Formate`.

**Figure versus biochemistry**
- When the figure clearly conflicts with biochemistry, follow biochemistry and mention it in the report (e.g. the product of malic enzyme is PYR).
- Where no intermediates are drawn, keep the section as one reaction, as in the figure.

## 4. txt2gpml constraints (conversion fails if these are broken)

1. **One catalyst node per anchor.** The layout step places only the first node attached to an anchor, so a second one causes a KeyError. For a reaction with several enzymes, create one anchor per enzyme and spread the positions with `(j+1)/(n+1)` (0.33, 0.67, …).
2. **In an interaction that joins a node and an anchor, always put the anchor at `end_point`.**
3. **No commas in labels.** The parser simply calls `split(',')`. Replace `1,3-BPG` with `1.3-BPG`.
4. **Every node must be reachable from the reaction lines by a directed BFS.** Parts connected only through co-substrate arrows are not placed and cause a TypeError. In that case, add one reaction to the main pathway to connect them.
5. **No line breaks in labels.**

## 5. Generator script

Write each figure's reactions as a `spec` and output it with the function below. The script keeps IDs, anchors and column counts consistent.

```python
def clean(s):
    return s.replace(", ", ".").replace(",", ".")

def write(spec, outdir):
    # spec = dict(out="PMC2089068_F4", name="...", organism="Escherichia coli",
    #   rx=[(start, end, [genes]) or (start, end, [genes], "B")],   # "B" = dashed line
    #   cosub=[(co_substrate, (start, end))],                        # two-substrate reactions
    #   types={"TCA cycle": "Pathway"})                              # optional
    rx = spec["rx"]; cosub = spec.get("cosub", []); types = spec.get("types", {})
    mets = []
    for r in rx:
        for m in r[:2]:
            if m not in mets: mets.append(m)
    for sub, _ in cosub:
        if sub not in mets: mets.append(sub)
    genes = []
    for r in rx:
        for g in r[2]:
            if g not in genes: genes.append(g)
    mid = {m: f"n{i+1:04d}" for i, m in enumerate(mets)}
    gid = {g: f"b{i+1:04d}" for i, g in enumerate(genes)}
    broken = any(len(r) > 3 and r[3] == "B" for r in rx)
    cosub_rx = [c[1] for c in cosub]
    main, cat, anch = [], [], []
    k = a = 0; rxanchor = {}
    for r in rx:
        s, e, g = r[0], r[1], r[2]
        k += 1; iid = f"i{k:04d}"
        ls = ",Broken" if (len(r) > 3 and r[3] == "B") else ("," if broken else "")
        main.append(f"{mid[s]},{mid[e]},Arrow,{iid}{ls}")
        gs = g if g else ([None] if (s, e) in cosub_rx and (s, e) not in rxanchor else [])
        n = len(gs)
        for j, x in enumerate(gs):
            a += 1; aid = f"a{a:04d}"
            anch.append(f"{iid},{round((j+1)/(n+1), 2)},{aid}")
            rxanchor.setdefault((s, e), aid)
            if x: cat.append([gid[x], aid])
    for c in cat:
        k += 1; c.append(f"i{k:04d}")
    cat = [f"{c[0]},{c[1]},mim-catalysis,{c[2]}" + ("," if broken else "") for c in cat]
    co = []
    for sub, r in cosub:
        k += 1; co.append(f"{mid[sub]},{rxanchor[r]},Arrow,i{k:04d}" + ("," if broken else ""))
    L = ["# pathway", "name,organism", f"{clean(spec['name'])},{spec['organism']}", "",
         "# nodes", "Label,BiologicalType,GraphId"]
    L += [f"{clean(m)},{types.get(m, 'Metabolite')},{mid[m]}" for m in mets]
    L += [f"{clean(g)},GeneProduct,{gid[g]}" for g in genes]
    L += ["", "# interactions", "start_point,end_point,BiologicalType,GraphId" + (",LineStyle" if broken else "")]
    L += main + cat + co
    L += ["", "# anchors", "interaction,position,GraphId"] + anch
    path = f"{outdir}/{spec['out']}_txt2gpml.txt"
    open(path, "w").write("\n".join(L) + "\n")
    return path, len(mets), len(genes), len(rx)
```

## 6. Validation (required for every file)

1. Install dependencies if needed: `pip install networkx matplotlib`
2. Convert: `cd txt2gpml/src && python3 txt2gpml.py -i <file> -o <out>.gpml`
3. Check that the number of `<DataNode` elements in the output GPML equals the number of metabolites plus the number of genes. A mismatch means some nodes were not placed; suspect constraint 4 in section 4.
4. If conversion fails, fix the cause and rerun. If it still fails, say so in that file's report.

## 7. Reporting

- Deliver all files together.
- In the message, include:
  - A short note on handling common to all files, including whether the organism was inferred from the figure.
  - For each file, 2–4 main metabolites (so the user can check that images and file names match) and a few lines on what was decided, omitted or corrected for that figure.
- Do not narrate the steps taken.
