export const MAX_IMPORT_BYTES = 256 * 1024;
export const MAX_TABLE_ROWS = 500;
export const MAX_FIELD_LENGTH = 2048;

// Shared RFC-4180-style table reader for workspace imports. Each agent validates
// its own columns after the generic shape and size checks.
export function parseTable(text, expectedHeader, { emptyMessage = 'Add at least one row below the header.' } = {}) {
  if (typeof text !== 'string' || new TextEncoder().encode(text).length > MAX_IMPORT_BYTES) {
    throw new Error('Choose a CSV smaller than 256 KB.');
  }
  text = text.replace(/^\uFEFF/, '');
  const rows = [];
  let row = [], cell = '', quoted = false, closed = false;
  const finishCell = () => { row.push(cell); cell = ''; closed = false; };
  const finishRow = () => {
    finishCell();
    if (row.some(value => value.trim() !== '')) rows.push(row);
    row = [];
    if (rows.length > MAX_TABLE_ROWS + 1) throw new Error('A file can contain at most 500 rows.');
  };
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (char === '"') { quoted = false; closed = true; }
      else cell += char;
    } else if (char === ',') finishCell();
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i++;
      finishRow();
    } else if (char === '"') {
      if (cell !== '' || closed) throw new Error('A CSV quote must start a field.');
      quoted = true;
    } else {
      if (closed) throw new Error('Unexpected text after a quoted CSV field.');
      cell += char;
    }
    if (cell.length > MAX_FIELD_LENGTH) throw new Error('A CSV field is too long.');
  }
  if (quoted) throw new Error('A quoted CSV field was not closed.');
  if (cell || row.length || closed) finishRow();
  if (rows.length < 2) throw new Error(emptyMessage);
  const header = rows.shift().map(value => value.trim());
  if (header.length !== expectedHeader.length || expectedHeader.some((key, index) => key !== header[index])) {
    throw new Error(`Use this CSV header: ${expectedHeader.join(',')}`);
  }
  return rows.map((values, index) => {
    if (values.length !== header.length) throw new Error(`Row ${index + 2} has the wrong number of fields.`);
    return values;
  });
}
