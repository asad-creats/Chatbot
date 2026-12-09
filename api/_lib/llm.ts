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
  keyEnv: string;
}

const PRESETS: Record<string, ProviderPreset> = {
  groq: { baseUrl: 'https://api.groq.com/openai/v1', model: 'openai/gpt-oss-120b', keyEnv: 'GROQ_API_KEY' },
  openai: { baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', keyEnv: 'OPENAI_API_KEY' },
};

function openAICompatible(name: string, baseUrl: string, apiKey: string, model: string): LLMProvider {
  const reasoning = /gpt-oss|qwen3|^o\d/i.test(model);
  return {
    name,
    model,
    async complete(messages, { json = false, maxTokens = 400, temperature = 0.2 } = {}) {
      const res = await fetch(`${baseUrl.replace(/\/$/, '')}/chat/completions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          messages,
          temperature,
          // Reasoning models (gpt-oss) spend part of max_tokens thinking before
          // they answer: keep the thinking short and leave room for the reply.
          max_tokens: reasoning ? maxTokens + 1200 : maxTokens,
          ...(reasoning ? { reasoning_effort: 'low' } : {}),
          ...(json ? { response_format: { type: 'json_object' } } : {}),
        }),
        signal: AbortSignal.timeout(20_000),
      });
      if (!res.ok) {
        const detail = await res.text().catch(() => '');
        throw new Error(`${name} API error ${res.status}: ${detail.slice(0, 300)}`);
      }
      const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
      return data.choices?.[0]?.message?.content ?? '';
    },
  };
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
  );
}
