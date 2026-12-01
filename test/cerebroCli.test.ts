import { describe, expect, it } from 'vitest'
import {
  addTextArgs,
  addUrlArgs,
  approveArgs,
  errorLine,
  inboxFilename,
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
} from '../src/cerebroCli'

describe('parseAdd', () => {
  it('reports the note and whether it was a duplicate', () => {
    const ok = parseAdd('{"estado":"ok","nota":"notas/x.md","fuente":"fuentes/x.md","pendientes":[]}')
    expect(ok).toEqual({ estado: 'ok', nota: 'notas/x.md', fuente: 'fuentes/x.md' })
    expect(isDuplicate(ok)).toBe(false)

    const duplicate = parseAdd('{"estado":"duplicada","nota":"notas/x.md"}')
    expect(isDuplicate(duplicate)).toBe(true)
  })

  it('without a note is an error', () => {
    expect(() => parseAdd('{"estado":"ok"}')).toThrow()
    expect(() => parseAdd('not json')).toThrow()
  })
})

describe('parseSearch', () => {
  it('reads title and fragment', () => {
    const hits = parseSearch('[{"ruta":"notas/a.md","titulo":"A","fragmento":"texto"},{"ruta":"notas/b.md"}]')

    expect(hits).toEqual([
      { ruta: 'notas/a.md', titulo: 'A', fragmento: 'texto' },
      { ruta: 'notas/b.md', titulo: 'notas/b.md', fragmento: '' },
    ])
  })

  it('expects an array of notes', () => {
    expect(() => parseSearch('{"ruta":"notas/a.md"}')).toThrow()
    expect(() => parseSearch('[{"titulo":"sin ruta"}]')).toThrow()
  })
})

describe('parsePendientes', () => {
  it('reads name, date and origin', () => {
    const pendientes = parsePendientes('[{"nombre":"vLLM","fecha":"2026-11-30","origen":"notas/x.md"}]')

    expect(pendientes).toEqual([{ nombre: 'vLLM', fecha: '2026-11-30', origen: 'notas/x.md' }])
    expect(() => parsePendientes('[{"fecha":"2026-11-30"}]')).toThrow()
  })
})

describe('helpers', () => {
  it('errorLine is the first non-empty stderr line', () => {
    expect(errorLine('\n  cerebro: boom  \nmore\n')).toBe('cerebro: boom')
    expect(errorLine('   \n')).toBe('no error output')
  })

  it('aliases are trimmed and empties dropped', () => {
    expect(splitAliases(' vLLM, ,llm service ,')).toEqual(['vLLM', 'llm service'])
    expect(splitAliases('  ')).toEqual([])
  })

  it('inbox filename is UTC date and time', () => {
    expect(inboxFilename(1_704_067_200)).toBe('2024-01-01-000000.txt')
    expect(inboxFilename(1_704_067_200 + 3_661)).toBe('2024-01-01-010101.txt')
    expect(inboxFilename(1_709_164_800)).toBe('2024-02-29-000000.txt')
  })

  it('inbox path lives under the cerebro vault', () => {
    expect(inboxPath('/v/cerebro', 1_704_067_200)).toBe('/v/cerebro/inbox/2024-01-01-000000.txt')
  })

  it('note paths are relative to the vault or absolute inside it', () => {
    expect(vaultNotePath('/v/c', 'notas/a.md')).toBe('/v/c/notas/a.md')
    expect(vaultNotePath('/v/c', './notas/a.md')).toBe('/v/c/notas/a.md')
    expect(vaultNotePath('/v/c', '/v/c/notas/a.md')).toBe('/v/c/notas/a.md')
    expect(vaultNotePath('/v/c', '../fuera.md')).toBeNull()
    expect(vaultNotePath('/v/c', '/etc/passwd')).toBeNull()
    expect(vaultNotePath('/v/c', '')).toBeNull()
  })
})

describe('command arguments', () => {
  it('follow the CLI contract', () => {
    expect(addUrlArgs('https://x')).toEqual(['add', 'https://x', '--json'])
    expect(addTextArgs('/v/inbox/a.txt', 'https://x')).toEqual([
      'add', '--texto', '/v/inbox/a.txt', '--url', 'https://x', '--json',
    ])
    expect(searchArgs('llm')).toEqual(['buscar', 'llm', '--json'])
    expect(pendientesArgs()).toEqual(['pendientes', '--json'])
    expect(approveArgs('vLLM', ['llm'])).toEqual(['aprobar', 'vLLM', 'llm'])
    expect(rejectArgs('vLLM')).toEqual(['rechazar', 'vLLM'])
    expect(reindexArgs()).toEqual(['reindex'])
  })
})
