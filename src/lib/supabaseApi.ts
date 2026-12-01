import { supabase, supabasePublishableKey, supabaseUrl } from './supabase';

export async function apiFetch(
  path: string,
  init: RequestInit = {}
): Promise<Response> {
  if (!supabase) {
    throw new Error('Supabase is not configured. Add the project URL and publishable key.');
  }

  const parsedUrl = new URL(path, window.location.origin);
  const method = (init.method || 'GET').toUpperCase();
  const payload =
    typeof init.body === 'string' && init.body.length > 0
      ? JSON.parse(init.body)
      : undefined;
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;

  const headers = new Headers(init.headers);
  headers.set('Content-Type', 'application/json');
  headers.set('apikey', supabasePublishableKey);
  if (sessionData.session?.access_token) {
    headers.set('Authorization', `Bearer ${sessionData.session.access_token}`);
  }

  return fetch(`${supabaseUrl}/functions/v1/storefront-api`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      path: parsedUrl.pathname,
      method,
      query: Object.fromEntries(parsedUrl.searchParams.entries()),
      body: payload,
    }),
  });
}
