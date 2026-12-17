export function requireModelText(value, { min, max, pattern, message }) {
  if (typeof value !== 'string') throw new Error(message);
  const text = value.trim();
  if (text.length < min || text.length > max || /[\x00-\x1f\x7f]/.test(text) || (pattern && !pattern.test(text))) {
    throw new Error(message);
  }
  return text;
}

export function textItemsSchema(count, { minLength, maxLength, pattern, key = 'items' }) {
  return {
    type: 'object', required: [key], additionalProperties: false,
    properties: {
      [key]: {
        type: 'array', minItems: count, maxItems: count,
        prefixItems: Array.from({ length: count }, (_, index) => ({
          type: 'object', required: ['row', 'text'], additionalProperties: false,
          properties: {
            row: { const: index + 1 },
            text: { type: 'string', minLength, maxLength, ...(pattern ? { pattern } : {}) }
          }
        }))
      }
    }
  };
}

export function parseTextItems(value, count, { min, max, pattern, message, key = 'items' }) {
  if (!value || !Array.isArray(value[key]) || value[key].length !== count) throw new Error(message);
  return value[key].map((item, index) => {
    if (item?.row !== index + 1) throw new Error(message);
    return requireModelText(item.text, { min, max, pattern, message });
  });
}
