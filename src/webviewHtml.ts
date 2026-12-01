import { randomBytes } from 'crypto'
import { promises as fs } from 'fs'
import * as path from 'path'
import type * as vscode from 'vscode'

// Plantilla de `media/` con CSP estricta: sin recursos remotos, solo el script
// y el estilo inline de la plantilla (por nonce).
export async function renderPage(extensionUri: vscode.Uri, fileName: string): Promise<string> {
  const template = await fs.readFile(path.join(extensionUri.fsPath, 'media', fileName), 'utf8')
  const nonce = randomBytes(16).toString('base64')
  const csp = `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}';`
  return template.replace(/\{\{nonce\}\}/g, nonce).replace(/\{\{csp\}\}/g, csp)
}
