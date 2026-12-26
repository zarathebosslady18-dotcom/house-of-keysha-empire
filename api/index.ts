import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApp } from '../src/server/app.ts';

type VercelRequest = IncomingMessage & { url?: string };
type VercelResponse = ServerResponse & {
  status: (code: number) => VercelResponse;
  json: (body: unknown) => VercelResponse;
};

let app: ReturnType<typeof createApp> | undefined;

function getApp() {
  if (!app) app = createApp();
  return app;
}

export default function handler(req: VercelRequest, res: VercelResponse) {
  try {
    const requestUrl = new URL(req.url ?? '/', 'https://house-of-keysha-staging.local');
    const route = requestUrl.searchParams.get('route');

    if (route === 'health') {
      req.url = '/health';
    } else if (route) {
      req.url = `/api/${route}`;
    }

    return getApp()(req, res);
  } catch (error) {
    console.error('Vercel Express adapter initialization failed:', error);
    return res.status(500).json({
      error: 'Staging API failed to initialize.',
      detail: error instanceof Error ? error.message : String(error),
    });
  }
}
