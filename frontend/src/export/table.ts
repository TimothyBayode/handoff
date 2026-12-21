export type TableExportFormat = 'csv' | 'xlsx' | 'pdf'

export type TableExportOptions = {
  rows: string[][]
  title: string
  note: string
  filename: string
  sheetName: string
  numberColumns?: number[]
}

function csvCell(value: string) {
  const safe = /^[\s]*[=+\-@]|^[\t\r\n]/.test(value) ? `'${value}` : value
  return `"${safe.replaceAll('"', '""')}"`
}

function xmlText(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

function columnName(index: number) {
  let name = ''
  let current = index + 1
  while (current > 0) {
    const remainder = (current - 1) % 26
    name = String.fromCharCode(65 + remainder) + name
    current = Math.floor((current - 1) / 26)
  }
  return name
}

async function workbook(rows: string[][], sheetName: string, numberColumns: number[] = []) {
  const { strToU8, zipSync } = await import('fflate')
  const sheetRows = rows.map((row, index) => {
    const cells = row.map((value, column) => {
      const address = `${columnName(column)}${index + 1}`
      return index > 0 && numberColumns.includes(column) && /^\d+(?:\.\d+)?$/.test(value)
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
    'xl/workbook.xml': strToU8(`<workbook xmlns="${sheet}" xmlns:r="${office}"><sheets><sheet name="${xmlText(sheetName)}" sheetId="1" r:id="rId1"/></sheets></workbook>`),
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

function printRows(rows: string[][], title: string, note: string) {
  const popup = window.open('', '_blank')
  if (!popup) throw new Error('Allow pop-ups for Handoff to open the print view.')
  popup.opener = null
  const doc = popup.document
  doc.title = `${title} — Handoff`
  doc.body.className = 'hire-print-page'
  const heading = doc.createElement('h1')
  heading.textContent = title
  const summary = doc.createElement('p')
  summary.textContent = note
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
  doc.body.append(heading, summary, table)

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

export async function exportTable(format: TableExportFormat, options: TableExportOptions) {
  const { rows, title, note, filename, sheetName, numberColumns } = options
  if (format === 'pdf') {
    printRows(rows, title, note)
    return
  }
  if (format === 'csv') {
    const csv = rows.map((row) => row.map(csvCell).join(',')).join('\r\n')
    download(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }), `${filename}.csv`)
    return
  }
  const bytes = await workbook(rows, sheetName, numberColumns)
  download(new Blob([new Uint8Array(bytes)], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  }), `${filename}.xlsx`)
}
