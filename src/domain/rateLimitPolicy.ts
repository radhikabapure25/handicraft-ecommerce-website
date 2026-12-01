export interface RateLimitPolicy {
  limit: number;
  windowSeconds: number;
}

const policies: Record<string, RateLimitPolicy> = {
  '/api/maps/config': { limit: 20, windowSeconds: 600 },
  '/api/logistics/serviceability': { limit: 30, windowSeconds: 60 },
  '/api/uploads/validate-photo': { limit: 10, windowSeconds: 600 },
  '/api/uploads/signed-url': { limit: 20, windowSeconds: 600 },
  '/api/checkout/validate': { limit: 15, windowSeconds: 300 },
  '/api/payments/create-order': { limit: 15, windowSeconds: 300 },
  '/api/payments/verify': { limit: 25, windowSeconds: 600 },
  '/api/orders/create': { limit: 15, windowSeconds: 300 },
  '/api/orders/cancel': { limit: 15, windowSeconds: 300 },
  '/api/orders/update-status': { limit: 30, windowSeconds: 300 },
  '/api/orders/seller': { limit: 30, windowSeconds: 300 },
  '/api/corporate-quotes/create': { limit: 10, windowSeconds: 600 },
  '/api/admin/corporate-quotes/update-status': { limit: 30, windowSeconds: 300 },
  '/api/seller/products/create': { limit: 30, windowSeconds: 300 },
  '/api/seller/onboarding': { limit: 10, windowSeconds: 600 },
  '/api/admin/sellers/approve': { limit: 30, windowSeconds: 300 },
  '/api/admin/store-policy/update': { limit: 30, windowSeconds: 300 },
  '/api/notifications/subscribe': { limit: 5, windowSeconds: 3600 },
  '/api/notifications/summary': { limit: 30, windowSeconds: 60 },
  '/api/chat': { limit: 20, windowSeconds: 600 },
  '/api/maps/grounding': { limit: 20, windowSeconds: 600 },
};

export function rateLimitPolicyFor(path: string): RateLimitPolicy | undefined {
  return policies[path];
}

export function retryAfterSeconds(resetAt: number, now = Date.now()): number {
  return Math.max(1, Math.ceil((resetAt - now) / 1000));
}
