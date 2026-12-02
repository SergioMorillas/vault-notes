import { randomBytes } from 'crypto'
import { promises as fs } from 'fs'
import * as path from 'path'
import type * as vscode from 'vscode'

// Plantilla de `media/` con CSP estricta: sin recursos remotos, solo el script
// y el estilo inline de la plantilla (por nonce). `scriptFile` (de `dist/`) se
// incrusta donde la plantilla pone `{{script}}`.
export async function renderPage(extensionUri: vscode.Uri, fileName: string, scriptFile?: string): Promise<string> {
  const template = await fs.readFile(path.join(extensionUri.fsPath, 'media', fileName), 'utf8')
  const nonce = randomBytes(16).toString('base64')
  const csp = `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}';`
  const script = scriptFile === undefined ? '' : await fs.readFile(path.join(extensionUri.fsPath, 'dist', scriptFile), 'utf8')
  return template
    .replace(/\{\{nonce\}\}/g, nonce)
    .replace(/\{\{csp\}\}/g, csp)
    .replace('{{script}}', () => script.replace(/<\/script/gi, '<\\/script'))
}
