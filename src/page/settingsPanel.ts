// Panel de ajustes del grafo dentro del webview: deslizadores del layout, modo de color
// y editor de reglas de grupo. No guarda nada: avisa de cada cambio y la página lo reenvía a la extensión.

import {
  COLOR_BY_VALUES,
  NUMERIC_KEYS,
  NUMERIC_SETTINGS,
  type ColorBy,
  type GraphSettings,
  type GroupRule,
  type NumericKey,
  type SettingKey,
} from '../graphSettings'

const SLIDER_LABELS: Record<NumericKey, string> = {
  repulsion: 'Repulsion',
  linkDistance: 'Link distance',
  gravity: 'Centre force',
  nodeSize: 'Node size',
  linkOpacity: 'Link opacity',
  labelZoom: 'Label zoom',
}
const COLOR_BY_LABELS: Record<ColorBy, string> = {
  folder: 'By folder',
  rules: 'By rules',
  none: 'None',
}
const NEW_RULE_COLOR = '#3794ff'
const HEX_PICKER_COLOR = /^#[0-9a-fA-F]{6}$/
// `<input type="color">` solo entiende #rrggbb; un token de tema se muestra con este color neutro.
const TOKEN_PICKER_COLOR = '#888888'

export type SettingChange = (key: SettingKey, value: unknown) => void

export class SettingsPanel {
  private settings: GraphSettings
  private readonly sliders = new Map<NumericKey, { input: HTMLInputElement; readout: HTMLElement }>()
  private readonly colorBySelect = document.createElement('select')
  private readonly rulesList = document.createElement('div')
  private groupsSection!: HTMLElement
  private readonly rulesEditor = document.createElement('div')
  private readonly obsidianNotice = document.createElement('p')

  constructor(
    private readonly root: HTMLElement,
    initial: GraphSettings,
    private readonly onChange: SettingChange,
  ) {
    this.settings = initial
    this.build()
    this.show(initial)
  }

  toggle(): void {
    this.root.hidden = !this.root.hidden
  }

  isOpen(): boolean {
    return !this.root.hidden
  }

  show(settings: GraphSettings, groupsFromObsidian = false): void {
    this.settings = settings
    for (const key of NUMERIC_KEYS) this.showSlider(key, settings[key])
    this.colorBySelect.value = settings.colorBy
    this.groupsSection.hidden = settings.colorBy !== 'rules'
    this.rulesEditor.hidden = groupsFromObsidian
    this.obsidianNotice.hidden = !groupsFromObsidian
    this.renderRules()
  }

  private build(): void {
    const title = document.createElement('h3')
    title.textContent = 'Graph settings'
    this.root.append(title, this.colorSection(), this.groupsEditor(), this.layoutSection())
  }

  private section(heading: string): HTMLElement {
    const section = document.createElement('section')
    const label = document.createElement('h4')
    label.textContent = heading
    section.appendChild(label)
    return section
  }

  private colorSection(): HTMLElement {
    const section = this.section('Colour')
    for (const value of COLOR_BY_VALUES) this.colorBySelect.appendChild(new Option(COLOR_BY_LABELS[value], value))
    this.colorBySelect.title = 'Colour the nodes by folder, by your rules, or not at all'
    this.colorBySelect.addEventListener('change', () => {
      const colorBy = this.colorBySelect.value as ColorBy
      this.settings = { ...this.settings, colorBy }
      this.groupsSection.hidden = colorBy !== 'rules'
      this.onChange('colorBy', colorBy)
    })
    section.appendChild(this.colorBySelect)
    return section
  }

  private groupsEditor(): HTMLElement {
    const section = this.section('Groups')
    this.groupsSection = section
    this.rulesList.className = 'rules'
    const add = document.createElement('button')
    add.textContent = 'Add group'
    add.addEventListener('click', () => this.changeRules([...this.settings.groups, { color: NEW_RULE_COLOR }]))
    const hint = document.createElement('p')
    hint.className = 'hint'
    hint.textContent = 'First match wins. Folder: path start, e.g. wiki. Prefix: file name start, e.g. MOC .'
    this.rulesEditor.append(hint, this.rulesList, add)
    this.obsidianNotice.className = 'hint'
    this.obsidianNotice.textContent =
      'Groups come from .obsidian/graph.json. Choose another colour mode, or set groups in settings.json, to use your own.'
    section.append(this.obsidianNotice, this.rulesEditor)
    return section
  }

  private layoutSection(): HTMLElement {
    const section = this.section('Layout')
    for (const key of NUMERIC_KEYS) section.appendChild(this.slider(key))
    return section
  }

  private slider(key: NumericKey): HTMLElement {
    const range = NUMERIC_SETTINGS[key]
    const row = document.createElement('label')
    row.className = 'slider'
    const name = document.createElement('span')
    name.textContent = SLIDER_LABELS[key]
    const input = document.createElement('input')
    input.type = 'range'
    input.min = String(range.min)
    input.max = String(range.max)
    input.step = String(range.step)
    const readout = document.createElement('span')
    readout.className = 'readout'
    input.addEventListener('input', () => {
      const value = Number(input.value)
      readout.textContent = formatNumber(value)
      this.settings = { ...this.settings, [key]: value }
      this.onChange(key, value)
    })
    row.append(name, input, readout)
    this.sliders.set(key, { input, readout })
    return row
  }

  private showSlider(key: NumericKey, value: number): void {
    const slider = this.sliders.get(key)
    if (slider === undefined) return
    slider.input.value = String(value)
    slider.readout.textContent = formatNumber(value)
  }

  private changeRules(groups: GroupRule[]): void {
    this.settings = { ...this.settings, groups }
    this.renderRules()
    this.onChange('groups', groups)
  }

  private renderRules(): void {
    const rows = this.settings.groups.map((rule, position) => this.ruleRow(rule, position))
    this.rulesList.replaceChildren(...rows)
  }

  private ruleRow(rule: GroupRule, position: number): HTMLElement {
    const row = document.createElement('div')
    row.className = 'rule'
    const color = document.createElement('input')
    color.type = 'color'
    color.value = HEX_PICKER_COLOR.test(rule.color) ? rule.color : TOKEN_PICKER_COLOR
    color.title = rule.color
    color.addEventListener('input', () => this.editRule(position, { color: color.value }))
    const folder = this.textField('folder', rule.folder, position)
    const prefix = this.textField('prefix', rule.prefix, position)
    row.append(
      color,
      folder,
      prefix,
      this.moveButton('↑', 'Move up', position, -1),
      this.moveButton('↓', 'Move down', position, 1),
      this.removeButton(position),
    )
    return row
  }

  private textField(field: 'folder' | 'prefix', value: string | undefined, position: number): HTMLInputElement {
    const input = document.createElement('input')
    input.type = 'text'
    input.placeholder = field
    input.value = value ?? ''
    input.spellcheck = false
    input.addEventListener('input', () => this.editRule(position, { [field]: input.value }))
    return input
  }

  // Edita en sitio sin repintar la lista: repintar mientras se escribe le quitaría el foco al campo.
  private editRule(position: number, changes: Partial<GroupRule>): void {
    const groups = this.settings.groups.map((rule, slot) => (slot === position ? { ...rule, ...changes } : rule))
    this.settings = { ...this.settings, groups }
    this.onChange('groups', groups)
  }

  private moveButton(symbol: string, title: string, position: number, step: number): HTMLButtonElement {
    const button = document.createElement('button')
    button.textContent = symbol
    button.title = title
    const target = position + step
    button.disabled = target < 0 || target >= this.settings.groups.length
    button.addEventListener('click', () => {
      const groups = [...this.settings.groups]
      groups.splice(target, 0, groups.splice(position, 1)[0])
      this.changeRules(groups)
    })
    return button
  }

  private removeButton(position: number): HTMLButtonElement {
    const button = document.createElement('button')
    button.textContent = '✕'
    button.title = 'Remove'
    button.addEventListener('click', () => this.changeRules(this.settings.groups.filter((_, slot) => slot !== position)))
    return button
  }
}

function formatNumber(value: number): string {
  return String(Math.round(value * 100) / 100)
}
