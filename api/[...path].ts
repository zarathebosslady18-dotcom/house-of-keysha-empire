import { createApp } from '../src/server/app';

const app = createApp();

export default function handler(req: Parameters<typeof app>[0], res: Parameters<typeof app>[1]) {
  // Vercel rewrites the public /health probe into the /api function namespace.
  // Restore the Express health route while preserving all existing /api/* routes.
  if (req.url === '/api/health' || req.url?.startsWith('/api/health?')) {
    req.url = req.url.replace(/^\/api/, '');
  }

  return app(req, res);
}
