import WebSocket, { WebSocketServer } from 'ws';
import dns from 'dns';
import { promisify } from 'util';

let wss;
const clients = new Map(); 
const reverseLookup = promisify(dns.reverse);

async function getClientInfo(req) {
  const ip = req.socket.remoteAddress || req.headers['x-forwarded-for'] || 'unknown';
  const clientId = req.headers['sec-websocket-key']?.substring(0, 8) || 'unknown';
  const cleanIp = ip.replace(/^::ffff:/, ''); // Remove ipv6 prefix
  
  const origin = req.headers.origin || '';
  const userAgent = req.headers['user-agent'] || '';
  
  let hostname = 'Unknown';
  
  if (origin) {
    try {
      const url = new URL(origin);
      const host = url.hostname;
      if (host && host !== 'localhost' && host !== '127.0.0.1') {
        hostname = host.split('.')[0]; 
      }
    } catch {}
  }
  
  if (hostname === 'Unknown' && cleanIp && cleanIp !== 'unknown' && !cleanIp.startsWith('127.')) {
    try {
      const hostnames = await reverseLookup(cleanIp);
      if (hostnames && hostnames.length > 0) {
        hostname = hostnames[0].split('.')[0];
      }
    } catch (err) {
    }
  }
  
  if (hostname === 'Unknown') {
    if (userAgent.includes('Windows')) {
      hostname = 'Windows-Client';
    } else if (userAgent.includes('Mac')) {
      hostname = 'Mac-Client';
    } else if (userAgent.includes('Linux')) {
      hostname = 'Linux-Client';
    } else {
      // fallback
      hostname = `Client-${clientId.substring(0, 4)}`;
    }
  }
  
  return {
    id: clientId,
    hostname: hostname,
    ip: cleanIp,
    connectedAt: new Date().toISOString()
  };
}

function broadcastClientList() {
  const clientList = Array.from(clients.values()).map(client => ({
    id: client.id.substring(0, 8),
    hostname: client.hostname,
    ip: client.ip
  }));
  
  broadcast({
    type: 'client-list-update',
    count: clients.size,
    clients: clientList
  });
}

export function initWebSocket(server) {
  wss = new WebSocketServer({ server });

  wss.on('connection', async (ws, req) => {
    const clientInfo = await getClientInfo(req);
    clients.set(ws, clientInfo);
    
    console.log(`[WS] Client connected: ${clientInfo.hostname} (${clientInfo.ip})`);
    
    // Send welcome
    ws.send(JSON.stringify({
      type: 'welcome',
      yourId: clientInfo.id.substring(0, 8),
      hostname: clientInfo.hostname
    }));

    broadcast({ 
      type: 'client-join', 
      id: clientInfo.id.substring(0, 8),
      hostname: clientInfo.hostname,
      ip: clientInfo.ip
    });
    
    broadcastClientList();

    ws.on('message', (message) => {
      wss.clients.forEach(client => {
        if (client !== ws && client.readyState === WebSocket.OPEN) {
          client.send(message);
        }
      }); 
    });

    ws.on('close', () => {
      const clientInfo = clients.get(ws);
      if (clientInfo) {
        console.log(`[WS] Client disconnected: ${clientInfo.hostname} (${clientInfo.ip})`);
        broadcast({ 
          type: 'client-leave', 
          id: clientInfo.id.substring(0, 8),
          hostname: clientInfo.hostname
        });
        clients.delete(ws);
        broadcastClientList();
      }
    });

    ws.on('error', (error) => {
      const clientInfo = clients.get(ws);
      console.error(`[WS] Error for client ${clientInfo?.hostname || 'unknown'}:`, error);
    });
  });

  console.log('[INFO] WebSocket service initialized.');
}

export function broadcast(data) {
  const message = JSON.stringify(data);
  wss.clients.forEach(client => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(message);
    }
  });
}

export function getClientCount() {
  return clients.size;
}
