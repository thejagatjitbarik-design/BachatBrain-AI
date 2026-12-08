import 'dotenv/config';
import { createStore } from './store.js';
import { createApp } from './app.js';

const PORT = Number(process.env.PORT || 4177);
const HOST = process.env.HOST || '0.0.0.0';

async function start() {
  const store = await createStore();
  const app = await createApp(store);

  const server = app.listen(PORT, HOST, () => {
    const publicUrl =
      process.env.RENDER_EXTERNAL_URL ||
      `http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`;
    console.log(`BachatBrain AI running (${store.kind} storage) -> ${publicUrl}`);
  });

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`Port ${PORT} is already in use. Set a different PORT in .env.`);
      process.exit(1);
    }
    throw err;
  });
}

start().catch((err) => {
  console.error('Failed to start BachatBrain AI:', err);
  process.exit(1);
});
