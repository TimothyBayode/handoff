import { formatDate, formatStroops, type Hire } from './data'

export type HireExportFormat = 'csv' | 'xlsx' | 'pdf'

function exportRows(hires: Hire[]) {
  return [
    ['Bot', 'Record', 'Category', 'Status', 'Cost (Pi)', 'Network', 'Date', 'Expires', 'Transaction hash'],
    ...hires.map((hire) => [
      hire.agent,
      hire.task,
      hire.category,
      hire.status,
      formatStroops(hire.amountStroops),
      hire.network,
      formatDate(hire.startedAt),
      hire.expiresAt ? formatDate(hire.expiresAt) : '',
      hire.txid ?? '',
    ]),
  ]
}

function csvCell(value: string) {
  const safe = /^[\s]*[=+\-@]|^[\t\r\n]/.test(value) ? `'${value}` : value
  return `"${safe.replaceAll('"', '""')}"`
}

function xmlText(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

async function hireWorkbook(rows: string[][]) {
  const { strToU8, zipSync } = await import('fflate')
  const sheetRows = rows.map((row, index) => {
    const cells = row.map((value, column) => {
      const address = `${String.fromCharCode(65 + column)}${index + 1}`
      return index > 0 && column === 4 && /^\d+(?:\.\d+)?$/.test(value)
        ? `<c r="${address}"><v>${value}</v></c>`
        : `<c r="${address}" t="inlineStr"><is><t xml:space="preserve">${xmlText(value)}</t></is></c>`
    })
    return `<row r="${index + 1}">${cells.join('')}</row>`
  }).join('')

  const office = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
  const sheet = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
  const relationships = 'http://schemas.openxmlformats.org/package/2006/relationships'
  return zipSync({
    '[Content_Types].xml': strToU8(`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
      <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
      <Default Extension="xml" ContentType="application/xml"/>
      <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
      <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
    </Types>`),
    '_rels/.rels': strToU8(`<Relationships xmlns="${relationships}"><Relationship Id="rId1" Type="${office}/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    'xl/workbook.xml': strToU8(`<workbook xmlns="${sheet}" xmlns:r="${office}"><sheets><sheet name="My Hires" sheetId="1" r:id="rId1"/></sheets></workbook>`),
    'xl/_rels/workbook.xml.rels': strToU8(`<Relationships xmlns="${relationships}"><Relationship Id="rId1" Type="${office}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`),
    'xl/worksheets/sheet1.xml': strToU8(`<worksheet xmlns="${sheet}"><sheetData>${sheetRows}</sheetData></worksheet>`),
  })
}

function download(file: Blob, name: string) {
  const url = URL.createObjectURL(file)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function printRows(rows: string[][]) {
  const popup = window.open('', '_blank')
  if (!popup) throw new Error('Allow pop-ups for Handoff to open the print view.')
  popup.opener = null
  const doc = popup.document
  doc.title = 'My Hires — Handoff'
  doc.body.className = 'hire-print-page'
  const title = doc.createElement('h1')
  title.textContent = 'My Hires'
  const note = doc.createElement('p')
  note.textContent = `Handoff account records · ${new Date().toISOString().slice(0, 10)} · Costs in Pi`
  const table = doc.createElement('table')
  const head = table.createTHead()
  const body = table.createTBody()
  for (const [index, row] of rows.entries()) {
    const line = (index === 0 ? head : body).insertRow()
    for (const value of row) {
      const cell = doc.createElement(index === 0 ? 'th' : 'td')
      cell.textContent = value
      line.append(cell)
    }
  }
  doc.body.append(title, note, table)

  const print = () => {
    popup.focus()
    popup.print()
  }
  const stylesheet = document.querySelector<HTMLLinkElement>('link[rel="stylesheet"]')
  if (!stylesheet) {
    print()
    return
  }
  const link = doc.createElement('link')
  link.rel = 'stylesheet'
  link.href = stylesheet.href
  link.onload = print
  link.onerror = print
  doc.head.append(link)
}

export async function exportHires(format: HireExportFormat, hires: Hire[]) {
  const rows = exportRows(hires)
  if (format === 'pdf') {
    printRows(rows)
    return
  }
  if (format === 'csv') {
    const csv = rows.map((row) => row.map(csvCell).join(',')).join('\r\n')
    download(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }), 'handoff-hires.csv')
    return
  }
  const bytes = await hireWorkbook(rows)
  download(new Blob([new Uint8Array(bytes)], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  }), 'handoff-hires.xlsx')
}
