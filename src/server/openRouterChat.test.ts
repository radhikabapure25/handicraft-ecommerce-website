import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CHAT_FALLBACK_REPLY,
  generateOpenRouterReply,
  OPENROUTER_FREE_CHAT_MODELS,
} from './openRouterChat';

test('tries the next free model after rate limits and server errors', async () => {
  const attemptedModels: string[] = [];
  const result = await generateOpenRouterReply({
    apiKey: 'test-key',
    messages: [{ role: 'user', content: 'When will my order arrive?' }],
    fetchImpl: async (_url, init) => {
      const request = JSON.parse(String(init?.body)) as { model: string };
      attemptedModels.push(request.model);

      if (attemptedModels.length === 1) return new Response(null, { status: 429 });
      if (attemptedModels.length === 2) return new Response(null, { status: 503 });
      return new Response(
        JSON.stringify({ choices: [{ message: { content: 'Check the PIN-code estimate at checkout.' } }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    },
  });

  assert.deepEqual(attemptedModels, OPENROUTER_FREE_CHAT_MODELS.slice(0, 3));
  assert.equal(result.reply, 'Check the PIN-code estimate at checkout.');
  assert.equal(result.modelUsed, OPENROUTER_FREE_CHAT_MODELS[2]);
});

test('returns a helpful fallback when no free model succeeds', async () => {
  const result = await generateOpenRouterReply({
    apiKey: 'test-key',
    messages: [{ role: 'user', content: 'What is your return policy?' }],
    fetchImpl: async () => new Response(null, { status: 429 }),
    totalTimeoutMs: 5000,
  });

  assert.equal(result.reply, CHAT_FALLBACK_REPLY);
  assert.equal(result.modelUsed, 'fallback');
});

test('returns the fallback without a server API key', async () => {
  let fetchCalled = false;
  const result = await generateOpenRouterReply({
    messages: [{ role: 'user', content: 'Hello' }],
    fetchImpl: async () => {
      fetchCalled = true;
      return new Response(null, { status: 200 });
    },
  });

  assert.equal(fetchCalled, false);
  assert.equal(result.reply, CHAT_FALLBACK_REPLY);
});

test('tries another free model after a request timeout', async () => {
  let requestCount = 0;
  const result = await generateOpenRouterReply({
    apiKey: 'test-key',
    messages: [{ role: 'user', content: 'Hello' }],
    requestTimeoutMs: 10,
    totalTimeoutMs: 100,
    fetchImpl: async (_url, init) => {
      requestCount += 1;
      if (requestCount === 1) {
        return await new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            const error = new Error('Request aborted');
            error.name = 'AbortError';
            reject(error);
          });
        });
      }

      return new Response(
        JSON.stringify({ choices: [{ message: { content: 'Hello!' } }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    },
  });

  assert.equal(requestCount, 2);
  assert.equal(result.reply, 'Hello!');
  assert.equal(result.modelUsed, OPENROUTER_FREE_CHAT_MODELS[1]);
});
