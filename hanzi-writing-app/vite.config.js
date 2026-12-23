import { defineConfig, loadEnv } from 'vite';
import auth from './api/auth.js';
import history from './api/history.js';
import progress from './api/progress.js';
import search from './api/search.js';
import translate from './api/translate.js';

const handlers = { auth, history, progress, search, translate };

// Chạy các hàm trong api/ khi `npm run dev`, giả lập req.query, req.body, res.status, res.json của Vercel
const vercelApi = {
  name: 'vercel-api-dev-server',
  configureServer(server) {
    server.middlewares.use(async (req, res, next) => {
      const url = new URL(req.url, 'http://localhost');
      const handler = handlers[url.pathname.match(/^\/api\/(\w+)$/)?.[1]];
      if (!handler) return next();

      res.status = (code) => {
        res.statusCode = code;
        return res;
      };
      res.json = (data) => {
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(data));
        return res;
      };
      try {
        req.query = Object.fromEntries(url.searchParams);
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        req.body = Buffer.concat(chunks).toString('utf8');
        await handler(req, res);
      } catch (err) {
        console.error(err);
        res.status(500).json({ error: err.message });
      }
    });
  }
};

export default defineConfig(({ mode }) => {
  // Nạp .env / .env.local vào process.env để các hàm trong api/ đọc được khi chạy ở máy
  Object.assign(process.env, loadEnv(mode, process.cwd(), ''));
  return { plugins: [vercelApi] };
});
