import { HandoffError, demand } from './errors.js';

const MAX_RESPONSE_BYTES = 64_000;
const MAX_QUESTION_LENGTH = 120;
const QUESTION = /^[^.!?\p{N}\p{Sc}\x00-\x1f\x7f\u2028\u2029]+\?$/u;

async function boundedText(response, limit = MAX_RESPONSE_BYTES) {
  const reader = response.body?.getReader();
  if (!reader) return '';
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) {
        await reader.cancel();
        throw new HandoffError('MODEL_OUTPUT_INVALID', 'The model response was too large.', 502);
      }
      text += decoder.decode(value, { stream: true });
    }
    return text + decoder.decode();
  } finally {
    reader.releaseLock();
  }
}

export function providerEndpoint(value) {
  demand(typeof value === 'string' && value.trim() !== '', 'BAD_AI_URL',
    'Set HANDOFF_AI_BASE_URL to an HTTP(S) inference endpoint.');
  let url;
  try { url = new URL(value.trim()); } catch {
    throw new HandoffError('BAD_AI_URL', 'Set HANDOFF_AI_BASE_URL to a valid HTTP(S) inference endpoint.');
  }
  demand(['http:', 'https:'].includes(url.protocol) && !url.username && !url.password &&
    !url.search && !url.hash, 'BAD_AI_URL',
  'The AI endpoint must be a plain HTTP(S) URL without credentials, query, or hash.');
  return url.href.replace(/\/$/, '');
}

export function parseDraftResponse(value, invoices) {
  demand(typeof value === 'string' && value.length <= 16_000,
    'MODEL_OUTPUT_INVALID', 'The model returned an invalid draft response.', 502);
  let result;
  try { result = JSON.parse(value); }
  catch { throw new HandoffError('MODEL_OUTPUT_INVALID', 'The model did not return valid draft JSON.', 502); }
  demand(result && Array.isArray(result.drafts) && result.drafts.length === invoices.length,
    'MODEL_OUTPUT_INVALID', 'The model did not return the requested drafts.', 502);
  return result.drafts.map((draft, index) => {
    const question = typeof draft?.text === 'string' ? draft.text.trim() : '';
    demand(draft?.row === index + 1 && question.length >= 10 && question.length <= MAX_QUESTION_LENGTH && QUESTION.test(question),
      'MODEL_OUTPUT_INVALID', 'The model returned an unexpected row or invalid follow-up question.', 502);
    return { invoiceId: invoices[index].id, question };
  });
}

function draftFormat(count) {
  return {
    type: 'json_schema',
    json_schema: {
      name: 'follow_up_drafts', strict: true,
      schema: {
        type: 'object', required: ['drafts'], additionalProperties: false,
        properties: {
          drafts: {
            type: 'array', minItems: count, maxItems: count,
            prefixItems: Array.from({ length: count }, (_, index) => ({
              type: 'object', required: ['row', 'text'], additionalProperties: false,
              properties: {
                row: { const: index + 1 },
                text: { type: 'string', minLength: 10, maxLength: MAX_QUESTION_LENGTH,
                  pattern: "^(Could|Would|Can) you [A-Za-z ,'-]{6,95}\\?$" }
              }
            }))
          }
        }
      }
    }
  };
}

export function createModel({ url = '', apiKey = '', name = '', timeoutMs = 45_000 } = {}) {
  const configured = Boolean(url || apiKey || name);
  demand(!configured || (url && apiKey && name), 'AI_CONFIG_INCOMPLETE',
    'Set HANDOFF_AI_BASE_URL, HANDOFF_AI_API_KEY, and HANDOFF_AI_MODEL together, or leave all three empty.');
  const endpoint = configured ? providerEndpoint(url) : null;
  demand(!configured || (typeof apiKey === 'string' && apiKey.length >= 8 && apiKey.length <= 512 &&
    !/[\s\x00-\x1f\x7f]/.test(apiKey)), 'BAD_AI_KEY',
  'Set HANDOFF_AI_API_KEY to the provider API key.');
  demand(!configured || (typeof name === 'string' && name.trim().length > 0 && name.length <= 200 &&
    !/[\x00-\x1f\x7f]/.test(name)), 'BAD_AI_MODEL', 'Set HANDOFF_AI_MODEL to a provider model ID.');
  const timeout = Number.isInteger(timeoutMs) && timeoutMs >= 1000 && timeoutMs <= 55_000 ? timeoutMs : 45_000;

  async function request(path, payload, signal, timeoutMsOverride) {
    let response;
    try {
      response = await fetch(endpoint + path, {
        method: payload === undefined ? 'GET' : 'POST',
        redirect: 'error',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          ...(payload === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        body: payload === undefined ? undefined : JSON.stringify(payload),
        signal: AbortSignal.any([signal ?? new AbortController().signal, AbortSignal.timeout(timeoutMsOverride ?? timeout)]),
      });
    } catch {
      throw new HandoffError('MODEL_UNAVAILABLE',
        'Hosted AI drafting did not finish. No credit was used.', 503);
    }
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      throw new HandoffError('MODEL_UNAVAILABLE',
        'Hosted AI drafting did not finish. No credit was used.', 503);
    }
    return response;
  }

  async function completion(payload, signal) {
    demand(configured, 'MODEL_UNAVAILABLE', 'Hosted AI is not configured.', 503);
    const response = await request('/chat/completions', payload, signal);
    let text;
    try { text = await boundedText(response); }
    catch (error) {
      if (error instanceof HandoffError) throw error;
      throw new HandoffError('MODEL_UNAVAILABLE',
        'Hosted AI drafting did not finish. No credit was used.', 503);
    }
    let result;
    try { result = JSON.parse(text); }
    catch { throw new HandoffError('MODEL_OUTPUT_INVALID', 'The model response was not valid JSON.', 502); }
    const content = result.choices?.[0]?.message?.content;
    demand(typeof content === 'string' && content.length <= 16_000,
      'MODEL_OUTPUT_INVALID', 'The model returned an invalid response.', 502);
    return content;
  }

  return {
    configured,
    name: configured ? name.trim() : null,
    async health() {
      if (!configured) return { configured: false, available: false, name: null };
      try {
        const response = await request('/models', undefined, undefined, 3000);
        const result = JSON.parse(await boundedText(response));
        const available = Array.isArray(result.data) && result.data.some(model => model.id === name.trim());
        return { configured: true, available, name: name.trim() };
      } catch {
        return { configured: true, available: false, name: name.trim() };
      }
    },
    async draft(invoices, signal) {
      demand(configured, 'MODEL_UNAVAILABLE', 'Hosted AI is not configured.', 503);
      const payload = {
        model: name.trim(), temperature: 0, max_tokens: 16 + invoices.length * 48,
        response_format: draftFormat(invoices.length),
        messages: [
          { role: 'system', content: `Write ${invoices.length} short questions asking for an invoice update. One question per row, up to twelve words. No names, payment directions, or amounts. Example: {"drafts":[{"row":1,"text":"Could you share an update on the invoice?"}]}. Return JSON only.` },
          { role: 'user', content: JSON.stringify(invoices.map((invoice, index) => ({
            row: index + 1, overdue_days: invoice.overdueDays
          }))) }
        ]
      };
      const content = await completion(payload, signal);
      return parseDraftResponse(content, invoices);
    },
    async complete(spec, signal) {
      demand(configured, 'MODEL_UNAVAILABLE', 'Hosted AI is not configured.', 503);
      const payload = {
        model: name.trim(), temperature: 0,
        max_tokens: spec.maxTokens ?? Math.max(64, 32 + spec.rows.length * 96),
        response_format: { type: 'json_schema',
          json_schema: { name: spec.name, strict: true, schema: spec.schema } },
        messages: [
          { role: 'system', content: spec.system },
          { role: 'user', content: JSON.stringify(spec.rows) }
        ]
      };
      const content = await completion(payload, signal);
      let parsed;
      try { parsed = JSON.parse(content); }
      catch { throw new HandoffError('MODEL_OUTPUT_INVALID', 'The model did not return valid JSON.', 502); }
      try { return spec.parse(parsed); }
      catch (error) {
        if (error instanceof HandoffError) throw error;
        throw new HandoffError('MODEL_OUTPUT_INVALID',
          error.message || 'The model returned an invalid response.', 502);
      }
    }
  };
}
