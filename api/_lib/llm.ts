/**
 * Swappable LLM provider.
 *
 * Groq (default) and OpenAI both speak the OpenAI Chat Completions protocol,
 * so one small client covers them — and any other compatible host (Together,
 * OpenRouter, a local Ollama…) via LLM_BASE_URL. To add a non-compatible
 * provider, implement `LLMProvider` and return it from `getProvider()`.
 */

export interface LLMMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface CompletionOptions {
  json?: boolean;
  maxTokens?: number;
  temperature?: number;
}

export interface LLMProvider {
  name: string;
  model: string;
  complete(messages: LLMMessage[], options?: CompletionOptions): Promise<string>;
}

interface ProviderPreset {
  baseUrl: string;
  model: string;
  /** Tried straight away when the main model is rate-limited (it has its own quota). */
  fallbackModel?: string;
  keyEnv: string;
}

const PRESETS: Record<string, ProviderPreset> = {
  groq: {
    baseUrl: 'https://api.groq.com/openai/v1',
    model: 'openai/gpt-oss-120b',
    fallbackModel: 'openai/gpt-oss-20b',
    keyEnv: 'GROQ_API_KEY',
  },
  openai: { baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', keyEnv: 'OPENAI_API_KEY' },
};

function openAICompatible(name: string, baseUrl: string, apiKey: string, model: string, fallbackModel?: string): LLMProvider {
  return {
    name,
    model,
    async complete(messages, { json = false, maxTokens = 400, temperature = 0.2 } = {}) {
      const send = (m: string) => {
        const reasoning = /gpt-oss|qwen3|^o\d/i.test(m);
        return fetch(`${baseUrl.replace(/\/$/, '')}/chat/completions`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: m,
            messages,
            temperature,
            // Reasoning models (gpt-oss) spend part of max_tokens thinking before
            // they answer: keep the thinking short and leave room for the reply.
            max_tokens: reasoning ? maxTokens + 500 : maxTokens,
            ...(reasoning ? { reasoning_effort: 'low' } : {}),
            ...(json ? { response_format: { type: 'json_object' } } : {}),
          }),
          signal: AbortSignal.timeout(20_000),
        });
      };

      let res = await send(model);
      // Free tiers have a per-minute token limit. Try the fallback model (its own
      // quota) at once; otherwise wait if the provider asks for only a few seconds.
      if (res.status === 429) {
        if (fallbackModel && fallbackModel !== model) {
          res = await send(fallbackModel);
        }
        if (res.status === 429) {
          const wait = retryAfterSeconds(res.headers.get('retry-after'), await res.clone().text().catch(() => ''));
          if (wait !== null && wait <= 8) {
            await new Promise((r) => setTimeout(r, Math.ceil(wait * 1000) + 250));
            res = await send(fallbackModel ?? model);
          }
        }
      }
      if (!res.ok) {
        const detail = await res.text().catch(() => '');
        // JSON mode: Groq rejects a reply that isn't valid JSON but returns the
        // text it generated. Hand that back and let the caller parse it leniently.
        if (res.status === 400) {
          const failed = failedGeneration(detail);
          if (failed) return failed;
        }
        throw new Error(`${name} API error ${res.status}: ${detail.slice(0, 300)}`);
      }
      const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
      return data.choices?.[0]?.message?.content ?? '';
    },
  };
}

function failedGeneration(body: string): string | null {
  try {
    const parsed = JSON.parse(body) as { error?: { failed_generation?: unknown } };
    const text = parsed.error?.failed_generation;
    return typeof text === 'string' && text.trim() ? text : null;
  } catch {
    return null;
  }
}

/** Seconds to wait from a Retry-After header or a "try again in 2.73s" message. */
export function retryAfterSeconds(header: string | null, body: string): number | null {
  const fromHeader = header !== null ? Number(header) : NaN;
  if (Number.isFinite(fromHeader)) return fromHeader;
  const m = /try again in ([\d.]+)\s*(ms|s)\b/i.exec(body);
  if (!m) return null;
  return m[2].toLowerCase() === 'ms' ? Number(m[1]) / 1000 : Number(m[1]);
}

/** Returns the configured provider, or null when no API key is set. */
export function getProvider(): LLMProvider | null {
  const name = (process.env.LLM_PROVIDER || 'groq').toLowerCase();
  const preset = PRESETS[name] ?? PRESETS.openai;
  const apiKey = process.env[preset.keyEnv] || process.env.LLM_API_KEY;
  if (!apiKey) return null;
  return openAICompatible(
    name,
    process.env.LLM_BASE_URL || preset.baseUrl,
    apiKey,
    process.env.LLM_MODEL || preset.model,
    process.env.LLM_FALLBACK_MODEL || preset.fallbackModel,
  );
}
