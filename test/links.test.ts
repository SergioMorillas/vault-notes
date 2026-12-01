import { describe, expect, it } from 'vitest'
import { extractLinks, joinRelative, type LinkTarget } from '../src/links'

const wiki = (name: string): LinkTarget => ({ kind: 'wiki', name })
const relative = (path: string): LinkTarget => ({ kind: 'relative', path })

describe('extractLinks', () => {
  it('wikilinks drop alias, section, block and extension', () => {
    const text = '[[uno]] [[dos|alias]] [[tres#Seccion]] [[cuatro^bloque]] [[cinco.md]] [[carpeta/seis|x]]'

    expect(extractLinks(text)).toEqual([
      wiki('uno'), wiki('dos'), wiki('tres'), wiki('cuatro'), wiki('cinco'), wiki('carpeta/seis'),
    ])
  })

  it('wikilink in a table cell with escaped pipe', () => {
    expect(extractLinks('| [[nota\\|alias]] |')).toEqual([wiki('nota')])
  })

  it('embeds of notes count and attachments do not', () => {
    expect(extractLinks('![[nota]] ![[foto.PNG]] ![[doc.pdf]]')).toEqual([wiki('nota')])
  })

  it('self section links and empty links are ignored', () => {
    expect(extractLinks('[[#Seccion]] [[]] [[|alias]]')).toEqual([])
  })

  it('markdown links keep only relative md paths', () => {
    const text = '[a](nota.md) [b](../otra%20nota.md#sec) [c](https://x.es/a.md) [d](img.png) [e](<con espacio.md>)'

    expect(extractLinks(text)).toEqual([relative('nota.md'), relative('../otra nota.md'), relative('con espacio.md')])
  })

  it('markdown link with title stops at the space', () => {
    expect(extractLinks('[a](nota.md "titulo")')).toEqual([relative('nota.md')])
  })

  it('decodes multibyte percent escapes', () => {
    expect(extractLinks('[a](ni%C3%B1o.md)')).toEqual([relative('niño.md')])
  })

  it('code is skipped', () => {
    const text = '`[[inline]]` y [[real]]\n```\n[[fenced]]\n```\n[[despues]]'

    expect(extractLinks(text)).toEqual([wiki('real'), wiki('despues')])
  })

  it('handles CRLF line endings', () => {
    expect(extractLinks('[[a]]\r\n```\r\n[[b]]\r\n```\r\n[[c]]')).toEqual([wiki('a'), wiki('c')])
  })
})

describe('joinRelative', () => {
  it('resolves dots and rejects escapes', () => {
    expect(joinRelative('a/b', '../c.md')).toBe('a/c.md')
    expect(joinRelative('', './c.md')).toBe('c.md')
    expect(joinRelative('a', '../../c.md')).toBeNull()
  })
})
