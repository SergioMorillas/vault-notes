import { describe, expect, it } from 'vitest'
import { resolveFolderContext } from '../src/folderContext'

describe('resolveFolderContext', () => {
  it('uses the vault that contains the folder', () => {
    const context = resolveFolderContext('/v/uno/docs/sub', ['/v/otro', '/v/uno'], ['/w'])

    expect(context).toEqual({ root: '/v/uno', folderRelative: 'docs/sub' })
  })

  it('prefers the innermost vault', () => {
    const context = resolveFolderContext('/v/uno/dentro/x', ['/v/uno', '/v/uno/dentro'], [])

    expect(context).toEqual({ root: '/v/uno/dentro', folderRelative: 'x' })
  })

  it('falls back to the workspace folder that contains it', () => {
    const context = resolveFolderContext('/w/proyecto/notas', ['/v/uno'], ['/w/proyecto', '/w/otro'])

    expect(context).toEqual({ root: '/w/proyecto', folderRelative: 'notas' })
  })

  it('with no vault and no workspace the folder is its own root', () => {
    const context = resolveFolderContext('/suelta/carpeta', [], [])

    expect(context).toEqual({ root: '/suelta/carpeta', folderRelative: '' })
  })

  it('does not confuse sibling folders sharing a prefix', () => {
    const context = resolveFolderContext('/v/uno-extra/x', ['/v/uno'], [])

    expect(context.root).toBe('/v/uno-extra/x')
  })

  it('the vault folder itself has an empty relative path', () => {
    expect(resolveFolderContext('/v/uno', ['/v/uno'], [])).toEqual({ root: '/v/uno', folderRelative: '' })
  })
})
