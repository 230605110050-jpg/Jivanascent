// Regression tests for: web-push@3.6.7 upgrade
import { afterEach, describe, expect, it, vi } from 'vitest';
import webpush from 'web-push';

const vapidKeys = webpush.generateVAPIDKeys();

async function loadHandler(publicKey: string, privateKey: string) {
  vi.resetModules();
  vi.stubEnv('SUPABASE_URL', 'https://example.test');
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'test-service-key');
  vi.stubEnv('VAPID_PUBLIC_KEY', publicKey);
  vi.stubEnv('VAPID_PRIVATE_KEY', privateKey);
  vi.stubEnv('VAPID_SUBJECT', 'mailto:test@example.test');

  const storeApi = await import('./store-api.js');
  return storeApi.handler;
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('push configuration', () => {
  it('reports valid VAPID keys as configured', async () => {
    const handler = await loadHandler(vapidKeys.publicKey, vapidKeys.privateKey);
    const result = await handler({
      httpMethod: 'GET',
      headers: {},
      queryStringParameters: { action: 'push-config' }
    });

    expect(result.statusCode).toBe(200);
    expect(JSON.parse(result.body)).toEqual({
      publicKey: vapidKeys.publicKey,
      configured: true
    });
  });

  it('reports invalid VAPID keys as not configured', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const handler = await loadHandler('invalid-public-key', 'invalid-private-key');
    const result = await handler({
      httpMethod: 'GET',
      headers: {},
      queryStringParameters: { action: 'push-config' }
    });

    expect(result.statusCode).toBe(200);
    expect(JSON.parse(result.body)).toEqual({
      publicKey: 'invalid-public-key',
      configured: false
    });
  });
});
