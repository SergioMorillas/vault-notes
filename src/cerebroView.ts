import { execFile } from 'child_process'
import { promises as fs } from 'fs'
import * as path from 'path'
import { promisify } from 'util'
import * as vscode from 'vscode'
import {
  addTextArgs,
  addUrlArgs,
  approveArgs,
  errorLine,
  inboxPath,
  isDuplicate,
  parseAdd,
  parsePendientes,
  parseSearch,
  pendientesArgs,
  rejectArgs,
  reindexArgs,
  searchArgs,
  splitAliases,
  vaultNotePath,
  type Pendiente,
  type SearchHit,
} from './cerebroCli'
import { cerebroPath, cerebroVault } from './config'
import { renderPage } from './webviewHtml'

const execFileAsync = promisify(execFile)
const MAX_OUTPUT_BYTES = 16 * 1024 * 1024

type PageToExtension =
  | { op: 'ready' }
  | { op: 'open'; ruta: string }
  | { op: 'approve' | 'reject'; nombre: string }

export class CerebroView implements vscode.WebviewViewProvider {
  static readonly viewType = 'vaultNotes.cerebro'

  private view: vscode.WebviewView | undefined
  private busy = false
  private status = ''
  private failed = false
  private hits: SearchHit[] = []
  private pendientes: Pendiente[] = []
  private lastQuery = ''

  constructor(private readonly extensionUri: vscode.Uri) {}

  register(context: vscode.ExtensionContext): void {
    context.subscriptions.push(vscode.window.registerWebviewViewProvider(CerebroView.viewType, this))
  }

  async resolveWebviewView(view: vscode.WebviewView): Promise<void> {
    this.view = view
    view.webview.options = { enableScripts: true }
    view.webview.html = await renderPage(this.extensionUri, 'cerebro.html')
    view.webview.onDidReceiveMessage((message: PageToExtension) => void this.onMessage(message))
    view.onDidDispose(() => {
      this.view = undefined
    })
  }

  async addUrl(): Promise<void> {
    const raw = await vscode.window.showInputBox({ prompt: 'URL to add' })
    const url = raw?.trim()
    if (!url) return
    await this.runAdd(addUrlArgs(url))
  }

  // VS Code no tiene entrada multilínea: se toma la selección del editor activo.
  async addText(): Promise<void> {
    const vault = this.requireVault()
    if (vault === undefined) return
    const editor = vscode.window.activeTextEditor
    const text = editor ? editor.document.getText(editor.selection) : ''
    if (text.trim() === '') {
      const draft = await vscode.workspace.openTextDocument({ language: 'markdown', content: '' })
      await vscode.window.showTextDocument(draft)
      void vscode.window.showInformationMessage(
        'Cerebro: write the text, select it and run "Cerebro Add Text" again.',
      )
      return
    }
    const raw = await vscode.window.showInputBox({ prompt: 'Source URL' })
    const url = raw?.trim()
    if (!url) return
    const file = inboxPath(vault, Math.floor(Date.now() / 1000))
    await fs.mkdir(path.dirname(file), { recursive: true })
    await fs.writeFile(file, text)
    await this.runAdd(addTextArgs(file, url))
  }

  async search(): Promise<void> {
    const raw = await vscode.window.showInputBox({ prompt: 'Search cerebro', value: this.lastQuery })
    const query = raw?.trim()
    if (!query) return
    this.lastQuery = query
    const stdout = await this.run(searchArgs(query), 'Cerebro: searching', vscode.ProgressLocation.Window)
    if (stdout === undefined) return
    this.guard(() => {
      this.hits = parseSearch(stdout)
      this.setStatus(`${this.hits.length} result(s)`)
    })
  }

  async refreshPending(): Promise<void> {
    const stdout = await this.run(pendientesArgs(), 'Cerebro: loading pending', vscode.ProgressLocation.Window)
    if (stdout === undefined) return
    this.guard(() => {
      this.pendientes = parsePendientes(stdout)
      this.setStatus(`${this.pendientes.length} pending`)
    })
  }

  async reindex(): Promise<void> {
    const stdout = await this.run(reindexArgs(), 'Cerebro: reindexing', vscode.ProgressLocation.Notification)
    if (stdout !== undefined) this.setStatus('Reindexed')
  }

  private async onMessage(message: PageToExtension): Promise<void> {
    switch (message.op) {
      case 'ready':
        return this.busy ? this.post() : this.refreshPending()
      case 'open':
        return this.openHit(message.ruta)
      case 'approve':
        return this.approve(message.nombre)
      case 'reject':
        return this.reject(message.nombre)
    }
  }

  private knowsPending(nombre: string): boolean {
    return this.pendientes.some((pendiente) => pendiente.nombre === nombre)
  }

  private async approve(nombre: string): Promise<void> {
    if (!this.knowsPending(nombre)) return
    const raw = await vscode.window.showInputBox({ prompt: 'Aliases (comma-separated, optional)' })
    if (raw === undefined) return
    const stdout = await this.run(approveArgs(nombre, splitAliases(raw)), 'Cerebro: approving', vscode.ProgressLocation.Window)
    if (stdout === undefined) return
    this.setStatus('Approved')
    await this.refreshPending()
  }

  private async reject(nombre: string): Promise<void> {
    if (!this.knowsPending(nombre)) return
    const stdout = await this.run(rejectArgs(nombre), 'Cerebro: rejecting', vscode.ProgressLocation.Window)
    if (stdout === undefined) return
    this.setStatus('Rejected')
    await this.refreshPending()
  }

  private async openHit(ruta: string): Promise<void> {
    if (!this.hits.some((hit) => hit.ruta === ruta)) return
    await this.openVaultNote(ruta)
  }

  private async openVaultNote(relative: string): Promise<void> {
    const vault = this.requireVault()
    if (vault === undefined) return
    const file = vaultNotePath(vault, relative)
    if (file === null) {
      this.fail(`cerebro: invalid note path ${JSON.stringify(relative)}`)
      return
    }
    await vscode.commands.executeCommand('vscode.open', vscode.Uri.file(file))
  }

  private async runAdd(args: string[]): Promise<void> {
    const stdout = await this.run(args, 'Cerebro: processing…', vscode.ProgressLocation.Notification)
    if (stdout === undefined) return
    try {
      const outcome = parseAdd(stdout)
      await this.openVaultNote(outcome.nota)
      const notice = isDuplicate(outcome) ? 'Already in the vault; opening the note' : 'Note added'
      void vscode.window.showInformationMessage(`Cerebro: ${notice}`)
      this.setStatus(`${outcome.estado}: ${outcome.nota}`)
    } catch (error) {
      this.fail((error as Error).message)
      return
    }
    await this.refreshPending()
  }

  // Ejecuta sin shell; resuelve al terminar el proceso. `undefined` si falla.
  private async run(args: string[], title: string, location: vscode.ProgressLocation): Promise<string | undefined> {
    const program = cerebroPath()
    if (program === '') return undefined
    if (this.busy) {
      void vscode.window.showInformationMessage('Cerebro: a task is still running.')
      return undefined
    }
    this.busy = true
    this.post()
    try {
      return await vscode.window.withProgress({ location, title }, async () => {
        const result = await execFileAsync(program, args, {
          env: this.childEnvironment(),
          maxBuffer: MAX_OUTPUT_BYTES,
        })
        return result.stdout
      })
    } catch (error) {
      this.fail(`cerebro: ${this.describeFailure(error)}`)
      return undefined
    } finally {
      this.busy = false
      this.post()
    }
  }

  private childEnvironment(): NodeJS.ProcessEnv {
    const vault = cerebroVault()
    return vault === '' ? process.env : { ...process.env, CEREBRO_VAULT: vault }
  }

  private describeFailure(error: unknown): string {
    const failure = error as { stderr?: string; message: string }
    return failure.stderr ? errorLine(failure.stderr) : failure.message
  }

  private requireVault(): string | undefined {
    const vault = cerebroVault()
    if (vault === '') {
      void vscode.window.showWarningMessage('Cerebro: set vaultNotes.cerebro.vault to its vault folder.')
      return undefined
    }
    return vault
  }

  private guard(update: () => void): void {
    try {
      update()
    } catch (error) {
      this.fail((error as Error).message)
    }
  }

  private setStatus(status: string): void {
    this.status = status
    this.failed = false
    this.post()
  }

  private fail(message: string): void {
    this.status = message
    this.failed = true
    void vscode.window.showWarningMessage(`Cerebro: ${message}`)
    this.post()
  }

  private post(): void {
    void this.view?.webview.postMessage({
      op: 'cerebro',
      busy: this.busy,
      status: this.status,
      error: this.failed,
      search: this.hits,
      pendientes: this.pendientes,
    })
  }
}
