import * as path from 'path'

export interface FolderContext {
  // Carpeta contra la que se resuelven los enlaces.
  root: string
  // Carpeta elegida relativa a `root`, con `/`; '' si es la propia raíz.
  folderRelative: string
}

// Los enlaces se resuelven contra el vault que contiene la carpeta; si no hay
// vault, contra la carpeta del workspace que la contiene; si tampoco, la propia carpeta.
export function resolveFolderContext(folder: string, vaults: string[], workspaceFolders: string[]): FolderContext {
  const root = innermostContaining(folder, vaults) ?? innermostContaining(folder, workspaceFolders) ?? folder
  const relative = path.relative(root, folder).split(path.sep).join('/')
  return { root, folderRelative: relative }
}

function innermostContaining(folder: string, candidates: string[]): string | undefined {
  const containing = candidates.filter((candidate) => isInside(folder, candidate))
  containing.sort((a, b) => b.length - a.length)
  return containing[0]
}

export function isInside(child: string, parent: string): boolean {
  const relative = path.relative(parent, child)
  return !relative.startsWith('..') && !path.isAbsolute(relative)
}
