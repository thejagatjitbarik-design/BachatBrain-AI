import 'dotenv/config';
import { initDatabase } from './db.js';
import { createApp } from './app.js';

const PORT = Number(process.env.PORT || 4177);
const HOST = process.env.HOST || '0.0.0.0';
const db = initDatabase();
const app = createApp(db);

const server = app.listen(PORT, HOST, () => {
  console.log(`BachatBrain AI API server running at http://${HOST}:${PORT}`);
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`Port ${PORT} is already in use. Set a different PORT in .env.`);
    process.exit(1);
  }
  throw err;
});
