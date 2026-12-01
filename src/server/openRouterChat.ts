export const OPENROUTER_FREE_CHAT_MODELS = [
  'openrouter/free',
  'nvidia/nemotron-3-ultra-550b-a55b:free',
  'baidu/ernie-5.5-flash-preview:free',
  'nvidia/nemotron-3.5-super-vl:free',
  'perplexity/pplx-decider-v1.3:free',
  'particle-ai/particle-1:free',
  'nvidia/nemotron-3.5-lightning:free',
  'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
  'recursive/flint-v1.0:free',
  'liquid/lfm-3-1.7b:free',
  'perplexity/pplx-decider-flash-v1.3:free',
  'google/gemma-4-26b-a4b-it:free',
  'google/gemma-4-31b-it:free',
] as const;

export const CHAT_FALLBACK_REPLY =
  'Sorry, I can’t reach the live helpline right now. Please try again shortly. For an order-specific or returns question, contact the store team before acting.';

export interface OpenRouterMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

interface OpenRouterReply {
  reply: string;
  modelUsed: string;
}

interface OpenRouterChatOptions {
  apiKey?: string;
  httpReferer?: string;
  messages: OpenRouterMessage[];
  fastMode?: boolean;
  fetchImpl?: typeof fetch;
  requestTimeoutMs?: number;
  totalTimeoutMs?: number;
}

function extractReply(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') return null;

  const choices = (payload as { choices?: unknown }).choices;
  if (!Array.isArray(choices) || choices.length === 0) return null;

  const firstChoice = choices[0];
  if (!firstChoice || typeof firstChoice !== 'object') return null;

  const message = (firstChoice as { message?: unknown }).message;
  if (!message || typeof message !== 'object') return null;

  const content = (message as { content?: unknown }).content;
  return typeof content === 'string' && content.trim() ? content.trim() : null;
}

export async function generateOpenRouterReply({
  apiKey,
  httpReferer,
  messages,
  fastMode = false,
  fetchImpl = fetch,
  requestTimeoutMs = 6000,
  totalTimeoutMs = 20000,
}: OpenRouterChatOptions): Promise<OpenRouterReply> {
  const token = apiKey?.trim();
  if (!token || token === 'YOUR_OPENROUTER_API_KEY') {
    return { reply: CHAT_FALLBACK_REPLY, modelUsed: 'fallback' };
  }

  const startedAt = Date.now();

  for (const model of OPENROUTER_FREE_CHAT_MODELS) {
    const remainingMs = totalTimeoutMs - (Date.now() - startedAt);
    if (remainingMs <= 0) break;

    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      Math.min(requestTimeoutMs, remainingMs)
    );

    try {
      const response = await fetchImpl('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': httpReferer || 'http://localhost:3000',
          'X-Title': 'Handicraft Customer Helpline',
        },
        body: JSON.stringify({
          model,
          messages,
          max_tokens: fastMode ? 150 : 220,
          temperature: 0.2,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        console.warn(`OpenRouter model ${model} returned HTTP ${response.status}.`);
        if (response.status === 429 || response.status >= 500) continue;
        break;
      }

      const reply = extractReply(await response.json());
      if (reply) return { reply, modelUsed: model };

      console.warn(`OpenRouter model ${model} returned no chat content.`);
    } catch {
      console.warn(`OpenRouter model ${model} request failed or timed out.`);
    } finally {
      clearTimeout(timeout);
    }
  }

  return { reply: CHAT_FALLBACK_REPLY, modelUsed: 'fallback' };
}
