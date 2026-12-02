import { promises as fs } from 'fs'
import * as path from 'path'
import * as vscode from 'vscode'
import { affectsGraphSettings, configuredVaults, graphSettings, isGraphSettingRegistered, writeGraphSetting } from './config'
import { validateUpdate, type SettingKey } from './graphSettings'
import { filterGraph, invalidIgnoreEntries, parseIgnoreFilters } from './graphFilters'
import { OBSIDIAN_APP_FILE, OBSIDIAN_GRAPH_FILE, parseObsidianGraph, type ObsidianGraph } from './obsidianGraph'
import { usesTags, type ResolvedSettings } from './resolveSettings'
import { resolveFolderContext, isInside } from './folderContext'
import {
  MAX_LOCAL_DEPTH,
  indexOfKey,
  linkNotes,
  pageMessage,
  visible,
  type Graph,
  type Mode,
  type PageMessage,
  type Scope,
} from './graph'
import { readNotes } from './vaultFs'
import type { VaultState } from './vaultState'
import { renderPage } from './webviewHtml'

const REFRESH_DEBOUNCE_MS = 300
const WHOLE_VAULT = '*'
const FOCUS_COMMAND = 'vaultNotes.graph.focus'
const RELOAD_COMMAND = 'workbench.action.reloadWindow'
const RELOAD_LABEL = 'Reload Window'
const OBSIDIAN_FILES_PATTERN = '.obsidian/{app,graph}.json'

interface GraphSource {
  root: string
  // Carpeta elegida relativa a `root`; solo en modo carpeta.
  folderRelative: string
  label: string
}

type PageToExtension =
  | { op: 'ready' | 'refresh' | 'current' | 'pickFolder' }
  | { op: 'mode'; value: string }
  | { op: 'depth'; value: number }
  | { op: 'folder'; value: string }
  | { op: 'open'; key: string }
  | { op: 'setting'; key: unknown; value: unknown }

export class GraphView implements vscode.WebviewViewProvider {
  static readonly viewType = 'vaultNotes.graph'

  private view: vscode.WebviewView | undefined
  private cache: { root: string; graph: Graph } | undefined
  private mode: Mode
  private depth = 1
  private folderFilter: string | null = null
  private centerFile: string | undefined
  private refreshTimer: NodeJS.Timeout | undefined
  private watcher: vscode.FileSystemWatcher | undefined
  private watchedRoot: string | undefined
  private postCounter = 0
  private obsidian: { root: string; graph: ObsidianGraph | null; ignore: string[] } | undefined
  private filtered: { graph: Graph; signature: string; result: Graph } | undefined
  private obsidianWatcher: vscode.FileSystemWatcher | undefined
  private output: vscode.OutputChannel | undefined
  // Lo que cambia la forma del grafo enviado (no solo cómo se pinta).
  private postedShape: string | undefined
  private reloadPrompt: Thenable<unknown> | undefined

  constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly state: VaultState,
  ) {
    this.mode = state.graphMode()
  }

  register(context: vscode.ExtensionContext): void {
    context.subscriptions.push(
      vscode.window.registerWebviewViewProvider(GraphView.viewType, this),
      vscode.window.onDidChangeActiveTextEditor((editor) => this.followEditor(editor)),
      vscode.workspace.onDidSaveTextDocument((document) => this.onSaved(document)),
      vscode.workspace.onDidChangeConfiguration((event) => {
        if (affectsGraphSettings(event)) void this.postSettings()
      }),
      { dispose: () => this.disposeWatcher() },
      { dispose: () => this.obsidianWatcher?.dispose() },
    )
    this.followEditor(vscode.window.activeTextEditor, false)
  }

  async resolveWebviewView(view: vscode.WebviewView): Promise<void> {
    this.view = view
    view.webview.options = { enableScripts: true }
    view.webview.html = await renderPage(this.extensionUri, 'graph.html', 'graphPage.js')
    view.webview.onDidReceiveMessage((message: PageToExtension) => void this.onMessage(message))
    view.onDidDispose(() => {
      this.view = undefined
    })
  }

  // Comando "Graph from Folder…": `folder` viene del menú del Explorer; sin él se abre el selector.
  async graphFromFolder(folder?: vscode.Uri): Promise<void> {
    const chosen = folder ?? (await this.askFolder())
    if (chosen === undefined) return
    await this.state.setLastFolder(chosen.fsPath)
    await this.setMode('folder')
    await vscode.commands.executeCommand(FOCUS_COMMAND)
    await this.post()
  }

  refresh(): void {
    this.cache = undefined
    void this.post()
  }

  private async askFolder(): Promise<vscode.Uri | undefined> {
    const last = this.state.lastFolder()
    const picked = await vscode.window.showOpenDialog({
      canSelectFolders: true,
      canSelectFiles: false,
      canSelectMany: false,
      openLabel: 'Graph this folder',
      defaultUri: last === undefined ? undefined : vscode.Uri.file(last),
    })
    return picked?.[0]
  }

  private async onMessage(message: PageToExtension): Promise<void> {
    switch (message.op) {
      case 'ready':
        await this.postSettings()
        return this.post()
      case 'setting':
        return this.changeSetting(message.key, message.value)
      case 'refresh':
        return this.refresh()
      case 'mode':
        return this.changeMode(message.value)
      case 'depth':
        this.depth = Math.min(Math.max(message.value, 1), MAX_LOCAL_DEPTH)
        return this.post()
      case 'folder':
        this.folderFilter = message.value === WHOLE_VAULT ? null : message.value
        return this.post()
      case 'current':
        return this.showCurrentNote()
      case 'pickFolder':
        return this.graphFromFolder()
      case 'open':
        return this.openNode(message.key)
    }
  }

  private async resolveSettings(): Promise<ResolvedSettings> {
    const root = this.currentSource()?.root
    if (root === undefined) return graphSettings(null, [])
    const { graph, ignore } = await this.obsidianFiles(root)
    return graphSettings(graph, ignore)
  }

  private async obsidianFiles(root: string): Promise<{ graph: ObsidianGraph | null; ignore: string[] }> {
    if (this.obsidian?.root === root) return this.obsidian
    const graph = parseObsidianGraph((await readOptional(path.join(root, OBSIDIAN_GRAPH_FILE))) ?? '')
    const ignore = parseIgnoreFilters((await readOptional(path.join(root, OBSIDIAN_APP_FILE))) ?? '')
    this.obsidian = { root, graph, ignore }
    this.watchObsidian(root)
    for (const line of graph?.ignored ?? []) this.log(`graph.json: ignored ${line}`)
    for (const entry of invalidIgnoreEntries(ignore)) this.log(`app.json: invalid regex in userIgnoreFilters ${entry}`)
    return this.obsidian
  }

  private watchObsidian(root: string): void {
    this.obsidianWatcher?.dispose()
    const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(vscode.Uri.file(root), OBSIDIAN_FILES_PATTERN))
    const reload = (): void => {
      this.obsidian = undefined
      void this.postSettings()
    }
    watcher.onDidCreate(reload)
    watcher.onDidChange(reload)
    watcher.onDidDelete(reload)
    this.obsidianWatcher = watcher
  }

  private log(line: string): void {
    this.output ??= vscode.window.createOutputChannel('Vault Notes')
    this.output.appendLine(line)
  }

  private async postSettings(): Promise<void> {
    const resolved = await this.resolveSettings()
    const { settings, groupsFromObsidian, lineWidth } = resolved
    await this.view?.webview.postMessage({ op: 'settings', settings, groupsFromObsidian, lineWidth })
    if (this.postedShape !== undefined && this.postedShape !== shapeOf(resolved)) await this.post()
  }

  private promptReload(): void {
    if (this.reloadPrompt !== undefined) return
    const message = 'Vault Notes was updated but this window still has the old settings list. Reload the window to save graph settings.'
    this.reloadPrompt = vscode.window.showWarningMessage(message, RELOAD_LABEL).then((choice) => {
      this.reloadPrompt = undefined
      if (choice === RELOAD_LABEL) void vscode.commands.executeCommand(RELOAD_COMMAND)
    })
  }

  private async changeSetting(key: unknown, value: unknown): Promise<void> {
    const checked = validateUpdate(key, value)
    if (!checked.ok) return this.postSettings()
    if (!isGraphSettingRegistered(key as SettingKey)) return this.promptReload()
    try {
      await writeGraphSetting(key as SettingKey, checked.value)
    } catch (error) {
      void vscode.window.showErrorMessage(`Vault Notes: could not save the setting (${String(error)})`)
      await this.postSettings()
    }
  }

  private async changeMode(value: string): Promise<void> {
    if (value === 'folder' && this.state.lastFolder() === undefined) {
      await this.graphFromFolder()
      return this.post()
    }
    await this.setMode(value === 'global' || value === 'folder' ? value : 'local')
    return this.post()
  }

  private async setMode(mode: Mode): Promise<void> {
    this.mode = mode
    this.folderFilter = null
    await this.state.setGraphMode(mode)
  }

  private async showCurrentNote(): Promise<void> {
    this.followEditor(vscode.window.activeTextEditor, false)
    if (this.centerFile === undefined) {
      void vscode.window.showInformationMessage('Vault Notes: open a note from the vault first.')
    }
    await this.setMode('local')
    return this.post()
  }

  private currentSource(): GraphSource | undefined {
    if (this.mode === 'folder') {
      const folder = this.state.lastFolder()
      if (folder === undefined) return undefined
      const workspaces = (vscode.workspace.workspaceFolders ?? []).map((entry) => entry.uri.fsPath)
      const context = resolveFolderContext(folder, configuredVaults(), workspaces)
      return { root: context.root, folderRelative: context.folderRelative, label: path.basename(folder) }
    }
    const vault = this.state.current()
    if (vault === undefined) return undefined
    return { root: vault, folderRelative: '', label: path.basename(vault) }
  }

  private async graphFor(root: string): Promise<Graph> {
    if (this.cache?.root === root) return this.cache.graph
    const graph = linkNotes(await readNotes(root))
    this.cache = { root, graph }
    this.watch(root)
    return graph
  }

  private keyOf(root: string, file: string): string | undefined {
    if (!isInside(file, root)) return undefined
    return path.relative(root, file).split(path.sep).join('/')
  }

  private scopeFor(source: GraphSource): Scope {
    const centerKey = this.centerFile === undefined ? null : (this.keyOf(source.root, this.centerFile) ?? null)
    const folder = this.mode === 'folder' ? source.folderRelative : this.folderFilter
    return { mode: this.mode, depth: this.depth, folder, centerKey }
  }

  private async post(): Promise<void> {
    const view = this.view
    if (view === undefined) return
    const ticket = ++this.postCounter
    const source = this.currentSource()
    if (source === undefined) {
      await view.webview.postMessage(this.emptyMessage())
      return
    }
    const graph = await this.graphFor(source.root)
    if (ticket !== this.postCounter) return
    const resolved = await this.resolveSettings()
    if (ticket !== this.postCounter) return
    const visibleGraph = this.withFilters(graph, resolved)
    const scope = this.scopeFor(source)
    this.postedShape = shapeOf(resolved)
    const options = { withTags: usesTags(resolved.settings), showOrphans: resolved.showOrphans }
    const message = pageMessage(visibleGraph, scope, visible(visibleGraph, scope), options)
    await view.webview.postMessage({ ...message, source: source.label, sourceTitle: source.root })
  }

  private withFilters(graph: Graph, resolved: ResolvedSettings): Graph {
    const signature = JSON.stringify(resolved.filters)
    if (this.filtered?.graph === graph && this.filtered.signature === signature) return this.filtered.result
    const result = filterGraph(graph, resolved.filters)
    this.filtered = { graph, signature, result }
    return result
  }

  private emptyMessage(): PageMessage & { source: string } {
    const notice = 'No vault selected. Choose a vault, or use Graph from Folder…'
    return {
      op: 'graph', mode: this.mode, depth: this.depth, folder: null, folders: [],
      center: null, notice, nodes: [], edges: [], source: '',
    }
  }

  private async openNode(key: string): Promise<void> {
    const source = this.currentSource()
    if (source === undefined || this.cache?.root !== source.root) return
    // La página no es de fiar con rutas: solo se abren notas del grafo actual.
    const position = indexOfKey(this.cache.graph, key)
    if (position === -1 || this.cache.graph.nodes[position].ghost) return
    const file = path.join(source.root, key)
    this.centerFile = file
    await vscode.commands.executeCommand('vscode.open', vscode.Uri.file(file))
    if (this.mode === 'local') await this.post()
  }

  private followEditor(editor: vscode.TextEditor | undefined, redraw = true): void {
    const document = editor?.document
    if (document === undefined || document.uri.scheme !== 'file' || !document.fileName.endsWith('.md')) return
    const vault = this.state.current()
    if (vault === undefined || !isInside(document.fileName, vault)) return
    this.centerFile = document.fileName
    if (redraw && this.mode === 'local') void this.post()
  }

  private onSaved(document: vscode.TextDocument): void {
    const source = this.currentSource()
    if (source === undefined || !document.fileName.endsWith('.md')) return
    if (isInside(document.fileName, source.root)) this.scheduleRefresh()
  }

  private watch(root: string): void {
    if (this.watchedRoot === root) return
    this.disposeWatcher()
    const pattern = new vscode.RelativePattern(vscode.Uri.file(root), '**/*.md')
    const watcher = vscode.workspace.createFileSystemWatcher(pattern)
    watcher.onDidCreate(() => this.scheduleRefresh())
    watcher.onDidChange(() => this.scheduleRefresh())
    watcher.onDidDelete(() => this.scheduleRefresh())
    this.watcher = watcher
    this.watchedRoot = root
  }

  private disposeWatcher(): void {
    this.watcher?.dispose()
    this.watcher = undefined
    this.watchedRoot = undefined
    clearTimeout(this.refreshTimer)
  }

  private scheduleRefresh(): void {
    clearTimeout(this.refreshTimer)
    this.refreshTimer = setTimeout(() => {
      this.cache = undefined
      if (this.view?.visible) void this.post()
    }, REFRESH_DEBOUNCE_MS)
  }
}

function shapeOf(resolved: ResolvedSettings): string {
  return `${usesTags(resolved.settings)}|${resolved.showOrphans}|${JSON.stringify(resolved.filters)}`
}

async function readOptional(file: string): Promise<string | undefined> {
  try {
    return await fs.readFile(file, 'utf8')
  } catch {
    return undefined
  }
}
