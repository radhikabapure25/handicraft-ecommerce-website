import test from 'node:test';
import assert from 'node:assert/strict';
import { rateLimitPolicyFor, retryAfterSeconds } from './rateLimitPolicy';

test('high-cost and abuse-prone routes have route-specific distributed limits', () => {
  assert.deepEqual(rateLimitPolicyFor('/api/uploads/validate-photo'), {
    limit: 10,
    windowSeconds: 600,
  });
  assert.deepEqual(rateLimitPolicyFor('/api/payments/create-order'), {
    limit: 15,
    windowSeconds: 300,
  });
  assert.deepEqual(rateLimitPolicyFor('/api/orders/cancel'), {
    limit: 15,
    windowSeconds: 300,
  });
  assert.deepEqual(rateLimitPolicyFor('/api/logistics/serviceability'), {
    limit: 30,
    windowSeconds: 60,
  });
  assert.deepEqual(rateLimitPolicyFor('/api/chat'), {
    limit: 20,
    windowSeconds: 600,
  });
  assert.equal(rateLimitPolicyFor('/api/health'), undefined);
});

test('Retry-After is rounded up and never returns zero', () => {
  assert.equal(retryAfterSeconds(10_500, 10_000), 1);
  assert.equal(retryAfterSeconds(9_000, 10_000), 1);
});
