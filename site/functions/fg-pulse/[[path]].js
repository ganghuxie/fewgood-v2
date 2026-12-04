import { handlePostHogProxy } from '../../src/lib/posthog-proxy.mjs';

export async function onRequest(context) {
  return handlePostHogProxy(context.request, { prefix: '/fg-pulse' });
}
