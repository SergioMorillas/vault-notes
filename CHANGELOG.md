# Changelog

## 0.1.5

- Graph: hides what Obsidian's graph hides. Notes matching `userIgnoreFilters` (`.obsidian/app.json`, Excluded files; `/regex/` or path prefix) and the `search` filter and `hideUnresolved` of `graph.json` no longer appear in the global and local graph; legend counts follow. Both files are watched.
- Graph: queries (colour groups and the `search` filter) now support `-` negation and `OR`. Unsupported terms are skipped one by one and logged in the Vault Notes output channel, instead of dropping the whole query.

## 0.1.4

- Fix: moving a graph slider after updating the extension showed "… is not a registered configuration". The window keeps the old settings list until it is reloaded; the graph now says so and offers **Reload Window** instead of failing.
- Graph: reads `.obsidian/graph.json` (read only, live): colour groups (`path:`, `file:`, `tag:`), forces, node and link size, orphans. Your own VS Code settings win. New setting `vaultNotes.graph.useObsidianSettings`.
- Graph: the legend shows Obsidian groups with their query.
- Graph: links stay visible in big graphs (no more fade above 300 nodes), are drawn in a stronger colour, and `linkOpacity` has a floor of 0.25.

## 0.1.3

- Graph: colour groups. Nodes are coloured per top-level folder by default; `vaultNotes.graph.colorBy` `rules` and `vaultNotes.graph.groups` colour by folder and file-name prefix.
- Graph: legend with group colours and note counts; hover highlights a group, click keeps the rest dimmed.
- Graph: settings panel (⚙ in the toolbar) with layout sliders, colour mode and a group rules editor; changes apply live and are written to your settings. Editing `settings.json` updates the graph too.
- Graph: new settings `repulsion`, `linkDistance`, `gravity`, `nodeSize`, `linkOpacity` and `labelZoom`.
- Graph: spacing adapts to the node count, node circles no longer overlap, and in graphs over 300 nodes links fade and hovering a node shows its links in full.

## 0.1.2

- Graph: canvas renderer instead of SVG; it redraws only when something changes and the animation loop stops once the layout settles (no idle CPU).
- Graph: Barnes–Hut repulsion and time-sliced layout, so big vaults stay responsive while they settle; a "laying out…" indicator shows meanwhile.
- Graph: the view fits when the layout settles and on panel resize, and there is a Fit button.
- Graph: labels no longer overlap; hubs, the hovered node and its neighbours, the centre and search matches get priority, and labels hide when zoomed far out.
- Graph: global mode draws up to 5000 nodes (was 500).
- Graph: hub notes with hundreds of links no longer blow the layout up.

## 0.1.1

- Marketplace keywords for search (obsidian, backlinks, zettelkasten, pkm, knowledge graph).

## 0.1.0

- Notes view: folder and note tree of a vault, vault picker remembered across sessions, New Note, Project Note, Refresh.
- Graph view: local, global and folder modes; wikilinks, relative `.md` links, ghost nodes; refresh on save and file changes.
- Graph from Folder: graph any folder's notes plus the notes they link to, optionally one more hop.
- Cerebro view (optional): add URL or text, search, approve or reject pending entries, reindex, through the `cerebro` CLI.
