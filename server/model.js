import { HandoffError, demand } from './errors.js';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]',
  'modelrunner.docker.internal', 'model-runner.docker.internal']);
const MAX_QUESTION_LENGTH = 120;
const QUESTION = /^[^.!?\p{N}\p{Sc}\x00-\x1f\x7f\u2028\u2029]+\?$/u;

async function boundedText(response, limit = 64_000) {
  const reader = response.body?.getReader();
  if (!reader) return '';
  const decoder = new TextDecoder();
  let bytes = 0, text = '';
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
  } finally { reader.releaseLock(); }
}

export function localEndpoint(value) {
  if (!value) return null;
  const url = new URL(value);
  demand(url.protocol === 'http:' && LOCAL_HOSTS.has(url.hostname) && !url.username &&
    !url.password && !url.search && !url.hash, 'BAD_MODEL_URL',
    'Use a loopback or Docker Model Runner HTTP endpoint. Cloud endpoints are not supported.');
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
            prefixItems: Array.from({length:count}, (_, index) => ({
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

export function createModel({ url = '', name = '' } = {}) {
  const endpoint = localEndpoint(url);
  demand(Boolean(endpoint) === Boolean(name), 'MODEL_CONFIG_INCOMPLETE',
    'Set both HANDOFF_MODEL_URL and HANDOFF_MODEL_NAME, or leave both empty.');
  const configured = Boolean(endpoint);
  return {
    configured,
    name: name || null,
    async health() {
      if (!configured) return { configured: false, available: false, name: null };
      try {
        const response = await fetch(`${endpoint}/models`, {
          signal: AbortSignal.timeout(3000), redirect: 'error'
        });
        const result = JSON.parse(await boundedText(response));
        const available = response.ok && Array.isArray(result.data) && result.data.some(model => model.id === name);
        return { configured: true, available, name };
      } catch { return { configured: true, available: false, name }; }
    },
    async draft(invoices, signal) {
      demand(configured, 'MODEL_UNAVAILABLE',
        'No local model is configured. Choose the labelled template workflow instead.', 503);
      const payload = {
        model: name, temperature: 0, max_tokens: 16 + invoices.length * 48,
        response_format: draftFormat(invoices.length),
        messages: [
          { role: 'system', content: `Write ${invoices.length} short questions asking for an invoice update. One question per row, up to twelve words. No names, payment directions, or amounts. Example: {"drafts":[{"row":1,"text":"Could you share an update on the invoice?"}]}. Return JSON only.` },
          { role: 'user', content: JSON.stringify(invoices.map((invoice, index) => ({
            row: index + 1, overdue_days: invoice.overdueDays
          }))) }
        ]
      };
      let response;
      try {
        response = await fetch(`${endpoint}/chat/completions`, {
          method: 'POST', redirect: 'error',
          headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
          signal: AbortSignal.any([signal, AbortSignal.timeout(30_000)])
        });
      } catch {
        throw new HandoffError('MODEL_UNAVAILABLE', 'Local drafting did not finish. No cloud fallback was used.', 503);
      }
      demand(response.ok, 'MODEL_UNAVAILABLE', 'The local model could not draft this batch. No cloud fallback was used.', 503);
      let text;
      try { text = await boundedText(response); }
      catch (error) {
        if (error instanceof HandoffError) throw error;
        throw new HandoffError('MODEL_UNAVAILABLE', 'Local drafting did not finish. No cloud fallback was used.', 503);
      }
      let result;
      try { result = JSON.parse(text); }
      catch { throw new HandoffError('MODEL_OUTPUT_INVALID', 'The model response was not valid JSON.', 502); }
      return parseDraftResponse(result.choices?.[0]?.message?.content, invoices);
    },
    async complete(spec, signal) {
      demand(configured, 'MODEL_UNAVAILABLE',
        'No local model is configured. Choose the labelled template workflow instead.', 503);
      const payload = {
        model: name, temperature: 0,
        max_tokens: spec.maxTokens ?? Math.max(64, 32 + spec.rows.length * 96),
        response_format: { type: 'json_schema',
          json_schema: { name: spec.name, strict: true, schema: spec.schema } },
        messages: [
          { role: 'system', content: spec.system },
          { role: 'user', content: JSON.stringify(spec.rows) }
        ]
      };
      let response;
      try {
        response = await fetch(`${endpoint}/chat/completions`, {
          method: 'POST', redirect: 'error',
          headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
          signal: AbortSignal.any([signal, AbortSignal.timeout(30_000)])
        });
      } catch {
        throw new HandoffError('MODEL_UNAVAILABLE', 'Local drafting did not finish. No cloud fallback was used.', 503);
      }
      demand(response.ok, 'MODEL_UNAVAILABLE', 'The local model could not draft this batch. No cloud fallback was used.', 503);
      let text;
      try { text = await boundedText(response); }
      catch (error) {
        if (error instanceof HandoffError) throw error;
        throw new HandoffError('MODEL_UNAVAILABLE', 'Local drafting did not finish. No cloud fallback was used.', 503);
      }
      let result;
      try { result = JSON.parse(text); }
      catch { throw new HandoffError('MODEL_OUTPUT_INVALID', 'The model response was not valid JSON.', 502); }
      const content = result.choices?.[0]?.message?.content;
      demand(typeof content === 'string' && content.length <= 16_000,
        'MODEL_OUTPUT_INVALID', 'The model returned an invalid response.', 502);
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
