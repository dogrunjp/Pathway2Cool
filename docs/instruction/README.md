# Figure → txt2gpml instructions

**English** | [日本語](README.ja.md)

Give Claude a pathway figure from a PMC open-access article together with an instruction document to generate txt2gpml text, then import the result into Pathway2Cool.

## Instruction documents

- [English](pmc-figure-to-txt2gpml_en.md)
- [Japanese](pmc-figure-to-txt2gpml_instraction.md)

## Workflow

1. Prepare the pathway figure from the PMC article as a JPEG or PNG image.
2. Attach the figure and either instruction document to Claude, and ask it to convert the figure into txt2gpml format following the instructions. Include a file name identifying the PMC ID and figure number (for example, `PMC1234567_F1.jpg`) in your message. For multiple figures, list the file names in attachment order.
3. Save the generated `PMC<ID>_F<figure number>_txt2gpml.txt` file.
4. Start Pathway2Cool and drop the file onto the table pane on the right, or select it with **Open txt2gpml**.
5. Compare the nodes, connections, arrows, and labels in the table and canvas with the original figure. Adjust attributes and layout, then export with **Save GPML** as needed.

Example request:

```text
Convert the attached PMC pathway figure into txt2gpml format following the attached instruction document.
Image file name: PMC1234567_F1.jpg
```

Treat the output as a draft for human review and correction. Importing replaces the current pathway, so save any work you want to keep first. Undo restores the pathway from before the import.

See the [table format specification (Japanese)](../table-format.md) for supported text formats and limitations. Draft instructions and revised versions can also be placed in this directory.
