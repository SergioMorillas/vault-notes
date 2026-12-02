# Vault Notes

Browse and link-graph the Markdown notes of Obsidian-style Markdown vaults without leaving VS Code. A vault is a plain folder of `.md` files; nothing else needs to be running.

Not affiliated with, endorsed by or sponsored by Obsidian. "Obsidian" is a trademark of its owner; the name is used only to describe the Markdown format this extension reads.

No telemetry. The extension makes no network calls.

## Features

### Graph from folder

Pick any folder (command **Vault Notes: Graph from Folder…** or right-click a folder in the Explorer) and get the graph of every `.md` under it plus every note they link to.

- Works with no vault configured: the folder itself is the root.
- Links resolve against the vault that contains the folder; if it is not inside a configured vault, against the workspace folder that contains it; otherwise against the folder.
- Notes outside the folder are drawn muted; unresolved links are dashed ghost nodes.
- Depth 1 shows what the folder's notes link to; depth 2 adds one more hop.
- The last folder is remembered. Refresh and file changes apply to it.

### Notes

Activity bar view **Vault Notes** with the folders and notes of the selected vault. `.obsidian/`, `.trash/` and hidden entries are skipped. Notes open as normal Markdown files, so VS Code handles preview, saving and on-disk conflicts.

- **Choose Vault**: pick one of `vaultNotes.vaults`, or add a folder. The choice is remembered.
- **New Note**: asks for a name and creates `<name>.md` containing `# <name>` in the selected folder, or the vault root.
- **Project Note**: opens or creates `<vault>/<projectNotesFolder>/<workspace name>.md`, creating the folder if needed.
- **Refresh**.

### Graph

Panel view **Graph**. Nodes are notes; dashed hollow nodes are links to notes that do not exist. Node size follows the number of links. Rendered on a canvas; layout runs in short time slices and stops when settled, so big vaults stay responsive and idle costs nothing.

- Links: `[[note]]`, `[[note|alias]]`, `[[note#section]]`, `![[note]]` and Markdown links to relative `.md` paths. Names resolve case-insensitively by file name; with several matches the shortest path wins. Links inside code are ignored.
- **Local**: the current note (the active editor, when it is inside the vault) and its neighbours to depth 1 or 2.
- **Global**: the whole vault, with a folder filter and a name search. Over 5000 nodes nothing is drawn until a folder is chosen.
- **Folder**: see above.
- Click a node to open the note. Hover highlights neighbours; wheel zooms; drag the background to pan and a node to move it. **Fit** frames the whole graph. Labels never overlap: the most connected, hovered and matched notes get priority and the rest appear as you zoom in.
- Rebuilds on save and when `.md` files change.
- The **⚙** button in the graph toolbar opens a settings panel: layout sliders, colour mode and the group rules. Changes apply live and are saved to your settings.
- Big graphs open up on their own: links get longer and repulsion stronger with the node count, circles never overlap, and links stay visible at any size, and hovering a node highlights them.

### Colour groups

Nodes are coloured by top-level folder by default, with a stable colour per folder (the theme chart colours first, then derived hues). A legend in the corner lists each group and its note count: hover an entry to highlight the group, click it to keep the rest dimmed, and collapse the legend with its header. Ghost nodes stay hollow and dashed; notes outside the chosen folder keep their colour, muted.

Set `vaultNotes.graph.colorBy` to `rules` to colour with your own rules. First match wins; notes that match no rule keep their folder colour.

```jsonc
"vaultNotes.graph.colorBy": "rules",
"vaultNotes.graph.groups": [
  { "prefix": "MOC ", "color": "#e5c07b" },              // file name starts with "MOC "
  { "folder": "wiki", "color": "charts.green" },         // path starts with wiki/
  { "folder": "raw/2024", "prefix": "2024-", "color": "#7f848e" } // both must match
]
```

`folder` matches the start of the note's path inside the vault; `prefix` matches the start of the file name, ignoring case. `color` is `#rrggbb` or a theme colour such as `charts.blue`. The settings panel has an editor for the list: add, remove, reorder and pick colours.

### Obsidian graph settings

If the vault has `.obsidian/graph.json`, the graph follows it. The file is only read, never written, and changes to it apply live.

| Obsidian | Becomes |
| --- | --- |
| `colorGroups` | colour rules, same order, first match wins; the legend shows each group's query |
| `repelStrength` (default 10) | `repulsion` = value / 10 |
| `linkDistance` (default 250) | `linkDistance` = value / 250 |
| `centerStrength` (default 0.5187) | `gravity` = value / 0.5187 |
| `nodeSizeMultiplier` | `nodeSize` |
| `lineSizeMultiplier` | link width (0.5–3) |
| `showOrphans` | `false` hides notes without links |
| `search` (Filters box) | notes that do not match are hidden |
| `hideUnresolved` | `true` hides the nodes for notes that do not exist |
| `userIgnoreFilters` in `.obsidian/app.json` (Excluded files) | matching notes are hidden |

Supported queries are `path:"…"` and `file:"…"` (case-insensitive, text contained in the path or file name, as in Obsidian) and `tag:#name` (frontmatter `tags:` or inline `#tag`; `#a` also matches `#a/b`). Values can be quoted, `-` negates a term (`-path:raw`), terms separated by spaces must all match, and `OR` separates alternatives (`path:raw OR path:fuentes`; `OR` binds looser than the space). Parentheses, regex, plain words and the other operators are skipped term by term, with a line in the **Vault Notes** output channel. The colour alpha, `showArrow` and the other display options are ignored. This applies to colour groups and to the `search` filter alike.

### Hidden notes

Whatever Obsidian's graph hides is hidden here too, in the global and the local graph (the Notes tree is not filtered, and the legend counts the filtered graph):

- **Excluded files** (`userIgnoreFilters` in `.obsidian/app.json`). An entry between slashes (`/…/`) is a regular expression tested against the vault-relative path. Any other entry matches the start of that path, case-sensitive: `raw/` hides the folder, `index` hides `index.md` and `index-old.md` at the root. A regex that does not compile is skipped and logged.
- **Filters → search** (`search` in `graph.json`).
- **`hideUnresolved`**. A missing note's node also disappears when every note that linked to it is hidden.
- **`showAttachments`** has no effect: attachments are never drawn.

Both files are watched; saving them in Obsidian updates the graph. These filters follow `vaultNotes.graph.useObsidianSettings` and have no VS Code setting of their own, so there is nothing that overrides them.

Precedence: a graph setting you set yourself in VS Code (user or workspace) wins over `graph.json`, which wins over the defaults. Groups come from the file unless `vaultNotes.graph.colorBy` is set. Turn all of this off with `vaultNotes.graph.useObsidianSettings`.

### Cerebro (optional)

For people who use the `cerebro` knowledge-vault CLI. Set `vaultNotes.cerebro.path` and the **Cerebro** panel view appears. It runs the program directly (no shell) and never polls.

- **Add URL**: `cerebro add <url> --json`, then opens the resulting note.
- **Add Text**: sends the selected text of the active editor, with a source URL, through a file in `<cerebro vault>/inbox/`. With no selection it opens an empty draft to write in.
- **Search**: `cerebro buscar <query> --json`; click a result to open it.
- **Pending**: lists `cerebro pendientes --json`; **Aprobar** (optional aliases) and **Rechazar**.
- **Reindex**: `cerebro reindex`.

Disabled in untrusted workspaces.

## Settings

| Setting | Default | Description |
| --- | --- | --- |
| `vaultNotes.vaults` | `[]` | Absolute paths of the vaults. If empty, the picker offers **Add vault folder…**. |
| `vaultNotes.projectNotesFolder` | `Proyectos` | Folder inside the vault for Project Note. |
| `vaultNotes.graph.useObsidianSettings` | `true` | Use `.obsidian/graph.json` and `app.json` of the vault (groups, forces, sizes, orphans, hidden notes). Your own settings win where there is an equivalent. |
| `vaultNotes.graph.colorBy` | `folder` | `folder`, `rules` or `none`. |
| `vaultNotes.graph.groups` | `[]` | Colour rules: `{ "folder"?, "prefix"?, "color" }`, first match wins. |
| `vaultNotes.graph.repulsion` | `1` | Repulsion multiplier (0.2–5); it also scales with the node count. |
| `vaultNotes.graph.linkDistance` | `1` | Link length multiplier (0.3–4); it also scales with the node count. |
| `vaultNotes.graph.gravity` | `1` | Pull towards the centre (0–4). |
| `vaultNotes.graph.nodeSize` | `1` | Node size multiplier (0.4–3). |
| `vaultNotes.graph.linkOpacity` | `1` | Link opacity (0.25–1). |
| `vaultNotes.graph.labelZoom` | `0.8` | Zoom from which every label shows (0.1–4). |
| `vaultNotes.cerebro.path` | `""` | Path to the `cerebro` executable. Empty hides the Cerebro view. |
| `vaultNotes.cerebro.vault` | `""` | Vault folder of `cerebro`; passed to it as `CEREBRO_VAULT`. |

## Screenshots

![Notes view](media/screenshots/01-notes.png)

![Local graph](media/screenshots/02-graph-local.png)

![Graph from folder](media/screenshots/03-graph-folder.png)

![Global graph with search](media/screenshots/04-graph-global.png)

![Markdown preview next to the graph](media/screenshots/05-preview-graph.png)

![Global graph of a 1200-note vault](media/screenshots/06-big-vault.png)

![Colour groups by prefix and folder](media/screenshots/07-groups-rules.png)

![Graph settings panel](media/screenshots/08-settings-panel.png)

![Colour groups from .obsidian/graph.json](media/screenshots/09-obsidian-groups.png)

![Notes hidden by Obsidian's filters (index.md and log.md excluded)](media/screenshots/10-obsidian-filters.png)

## Development

```sh
npm ci
npm run build
npm test
npx @vscode/vsce package
```

## License

MIT
