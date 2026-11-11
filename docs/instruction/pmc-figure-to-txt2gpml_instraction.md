---
name: pmc-figure-to-txt2gpml
description: PMCのパスウェイ図（画像）からtxt2gpml入力形式のドラフトを作るとき（Pathway2Coolでレイアウトする前段）に使う。
---

# PMCパスウェイ図 → txt2gpml ドラフト変換

PMCオープンアクセス論文のパスウェイ図（jpeg/png）を読み取り、txt2gpml（https://github.com/dogrun-inc/txt2gpml）の入力テキストを作る。
出力はPathway2Coolで人が手直しする**ドラフト**。完璧さより、全図を同じルールで一貫して変換することを優先する。

## 1. 入力の受け取り

- アップロードでは元のファイル名が落ちて `image.jpg` になる。ファイル名（`PMC1234567_F1.jpg` 形式）はメッセージ本文のリストから取る。
- 画像はリストと同じ順で添付される前提で対応付ける。リストがなければ、変換前にPMC IDと図番号を尋ねる。
- 1枚目を扱うときに一度だけ、txt2gpmlのREADMEとdocs/を確認する（`git clone --depth 1 https://github.com/dogrun-inc/txt2gpml.git`）。

## 2. 出力

- ファイル名は `PMC<ID>_F<図番号>_txt2gpml.txt`。同じ論文から複数の図があっても衝突しないよう、図番号を必ず入れる。
- 形式は次のとおり。ブロック間は空行1つ。
  - `LineStyle` 列は、破線の反応が1本でもある図にだけ付ける。その場合、Broken以外の行も末尾にカンマを付けて列数をそろえる。

```
# pathway
name,organism
<図の内容を表す英語名>,<生物種の学名>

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

- IDの振り方：代謝物 `n0001`〜、遺伝子産物 `b0001`〜、反応 `i0001`〜、アンカー `a0001`〜。

## 3. 図の読み取りルール

**ノードの種類**
- 線の端点や途中にある化合物名（GLC、G6Pなど）は `Metabolite`。
- 線の上や横にある遺伝子・酵素名（glk、pglなど）は `GeneProduct`。触媒として反応線上のアンカーにつなぐ。
- 「TCA cycle」「PPP」のように経路全体を指す箱は `Pathway`。

**ノードのまとめ方**
- 同じラベルの代謝物が図中に何度出ても、1ノードにまとめる。
- ラベルが違えば、同じ化合物でも別ノードのままにする（例：GAPとG3P）。
- 細胞外と細胞内の同じ物質は、`GLC (ext)` と `GLC` のように分ける。

**反応の扱い**
- 遺伝子名は図の表記どおりに使う（`sdhABCD` などのオペロン表記も分解しない）。ただし `(pfkA, B)` のような省略形は `pfkA`、`pfkB` に展開する。
- 明らかな誤植は修正し、報告に書く（例：sugC→sucC）。
- 両矢印は、図の主な流れの向きで `Arrow` 1本にする。
- 逆向きの反応に別の酵素がある場合は、別の反応として入れる（例：pfkとfbp、ppcとpckA）。
- 破線は `LineStyle` を `Broken` にする。

**省略するもの**
- 補因子・通貨代謝物：ATP、ADP、AMP、NAD(P)(H)、CO₂、CoA、Pi、PPi、FAD(H2)、GTPなど。
- 調節因子、調節の線、発現値、色分け、遺伝子コンストラクトの図。
- 欠損記号（×、‖）は反映せず、反応は通常の線で入れる。

**2基質反応・副産物**
- 2基質反応（例：Ac-CoA + OXA → CIT）は、主反応を `OXA→CIT` とし、副基質からその反応のアンカーへ `Arrow` を張る。
- 副産物がその後の経路で重要な場合（例：pflのFormate）は、同じ遺伝子が触媒する別の反応 `Pyruvate→Formate` として入れる。

**図と生化学の扱い**
- 図と生化学が明らかに食い違う場合は、生化学を優先して報告する（例：リンゴ酸酵素の生成物はPYR）。
- 中間体が描かれていない区間は、図どおり1本にまとめる。

## 4. txt2gpmlの制約（守らないと変換が落ちる）

1. **1アンカーにつき触媒ノードは1つだけ。** レイアウト処理がアンカーの先の最初のノードしか配置しないため、2つ目以降でKeyErrorになる。複数の酵素がある反応は、酵素ごとにアンカーを作り、positionを `(j+1)/(n+1)` でずらす（0.33、0.67など）。
2. **アンカーとノードをつなぐ反応では、アンカーを必ず `end_point` 側に置く。**
3. **ラベルにカンマを使わない。** パーサーが単純に `split(',')` しているため。`1,3-BPG` は `1.3-BPG` に置き換える。
4. **すべてのノードが、有向BFSで反応線から到達できるようにする。** 副基質の矢印だけでつながる部分は配置されず、TypeErrorになる。その場合は主経路に反応を1本足してつなぐ。
5. **ラベルに改行を入れない。**

## 5. 生成スクリプト

図ごとに反応リストを `spec` として書き起こし、次の関数で書き出す。
ID・アンカー・列数の整合性は、このスクリプトが保証する。

```python
def clean(s):
    return s.replace(", ", ".").replace(",", ".")

def write(spec, outdir):
    # spec = dict(out="PMC2089068_F4", name="...", organism="Escherichia coli",
    #   rx=[(start, end, [genes]) or (start, end, [genes], "B")],   # "B" = 破線
    #   cosub=[(副基質, (start, end))],                              # 2基質反応
    #   types={"TCA cycle": "Pathway"})                              # 任意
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

## 6. 検証（全ファイル必須）

1. 必要なら依存を入れる：`pip install networkx matplotlib --break-system-packages`
2. 変換する：`cd txt2gpml/src && python3 txt2gpml.py -i <file> -o <out>.gpml`
3. 出力GPMLの `<DataNode` 数が「代謝物数＋遺伝子数」と一致することを確認する。一致しなければ配置漏れなので、4章の制約4を疑う。
4. 失敗したら原因を直して再実行する。直しても通らなければ、そのファイルの報告に書く。

## 7. 報告

- ファイルはまとめて送る。
- 本文には次を書く。
  - 全件共通の扱いを短く（organismを図から推定した場合はその旨も）。
  - ファイルごとに、主な代謝物を2〜4個（画像とファイル名の対応確認用）と、その図で判断・省略・修正した点を数行。
- 手順の経過は書かない。
