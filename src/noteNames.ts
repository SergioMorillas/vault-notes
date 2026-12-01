const NOTE_EXT = '.md'

// Nombre de fichero para una nota nueva; `null` si el nombre no es válido.
export function normalizeNoteName(raw: string): string | null {
  const name = raw.trim()
  if (name === '' || name.startsWith('.') || /[/\\]/.test(name)) return null
  return name.endsWith(NOTE_EXT) ? name : `${name}${NOTE_EXT}`
}

export function noteTitle(fileName: string): string {
  return fileName.endsWith(NOTE_EXT) ? fileName.slice(0, -NOTE_EXT.length) : fileName
}

// El nombre del espacio de trabajo puede llevar caracteres que un fichero no admite.
export function safeFileStem(name: string): string {
  return name.replace(/[/\\:*?"<>|]/g, '-').trim()
}
