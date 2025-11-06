import http from 'http';
import app from './src/app.js';
import { initWebSocket } from './src/services/websocket.js';
import config from './src/config/index.js';

const server = http.createServer(app);

initWebSocket(server);

server.listen(config.port, () => {
  console.log(`[INFO] Server running on http://localhost:${config.port}`);
  console.log(`[INFO] WebSocket server is listening on ws://localhost:${config.port}`);
});