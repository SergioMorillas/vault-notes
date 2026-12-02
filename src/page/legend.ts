// Leyenda de grupos sobre el grafo: color, nombre y número de notas. Pasar por encima resalta
// el grupo; pulsar lo fija (atenúa el resto) hasta pulsar de nuevo.

export interface LegendEntry {
  group: number
  name: string
  color: string
  count: number
}

export interface LegendHandlers {
  onHover(group: number): void
  onToggle(group: number): void
}

const NO_HOVER = -1

export class Legend {
  private collapsed = false
  private entries: LegendEntry[] = []
  private pinned = NO_HOVER

  constructor(
    private readonly root: HTMLElement,
    private readonly handlers: LegendHandlers,
  ) {}

  update(entries: LegendEntry[], pinned: number): void {
    this.entries = entries
    this.pinned = pinned
    this.root.hidden = entries.length === 0
    this.render()
  }

  private render(): void {
    this.root.replaceChildren(this.header(), ...(this.collapsed ? [] : [this.list()]))
  }

  private header(): HTMLElement {
    const header = document.createElement('button')
    header.className = 'legend-header'
    header.textContent = `${this.collapsed ? '▸' : '▾'} Groups (${this.entries.length})`
    header.title = this.collapsed ? 'Show the legend' : 'Hide the legend'
    header.addEventListener('click', () => {
      this.collapsed = !this.collapsed
      this.handlers.onHover(NO_HOVER)
      this.render()
    })
    return header
  }

  private list(): HTMLElement {
    const list = document.createElement('div')
    list.className = 'legend-list'
    for (const entry of this.entries) list.appendChild(this.row(entry))
    return list
  }

  private row(entry: LegendEntry): HTMLElement {
    const row = document.createElement('button')
    row.className = 'legend-row'
    row.classList.toggle('pinned', entry.group === this.pinned)
    const swatch = document.createElement('span')
    swatch.className = 'legend-swatch'
    swatch.style.background = entry.color
    const name = document.createElement('span')
    name.className = 'legend-name'
    name.textContent = entry.name
    const count = document.createElement('span')
    count.className = 'legend-count'
    count.textContent = String(entry.count)
    row.append(swatch, name, count)
    row.title = `${entry.name}: ${entry.count} notes`
    row.addEventListener('mouseenter', () => this.handlers.onHover(entry.group))
    row.addEventListener('mouseleave', () => this.handlers.onHover(NO_HOVER))
    row.addEventListener('click', () => this.handlers.onToggle(entry.group))
    return row
  }
}
