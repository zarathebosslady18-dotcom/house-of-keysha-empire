import { createApp } from '../src/server/app';

const app = createApp();

export default function handler(req: Parameters<typeof app>[0], res: Parameters<typeof app>[1]) {
  const requestUrl = new URL(req.url ?? '/', 'https://house-of-keysha-staging.local');
  const route = requestUrl.searchParams.get('route');

  if (route === 'health') {
    req.url = '/health';
  } else if (route) {
    req.url = `/api/${route}`;
  }

  return app(req, res);
}
