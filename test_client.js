// test_client.js
import WebSocket from 'ws';

// --- CONFIGURATION ---
// IMPORTANT: If you run this script on a DIFFERENT computer than the server,
// you must change 'localhost' to the server's local network IP address (e.g., '192.168.1.12').
const SERVER_URL = 'ws://localhost:3000';
// ---------------------

console.log(`[CLIENT] Attempting to connect to server at ${SERVER_URL}...`);

const ws = new WebSocket(SERVER_URL);
let frameCount = 0;
let lastFrameTime = Date.now();

ws.on('open', () => {
    console.log('[CLIENT] Successfully connected to the server!');
    console.log('[CLIENT] Waiting for data stream to start...');
});

ws.on('message', (message) => {
    const now = Date.now();
    const timeSinceLastFrame = now - lastFrameTime;
    lastFrameTime = now;
    
    // Check if the message is binary data (a video frame)
    if (message instanceof Buffer) {
        frameCount++;
        
        // Use process.stdout.write for a cleaner, single-line updating log
        process.stdout.write(
            `[CLIENT] Received Frame #${frameCount} | ` +
            `Size: ${(message.length / 1024).toFixed(2)} KB | ` +
            `Time since last: ${timeSinceLastFrame} ms\r`
        );

    } else {
        // Handle non-binary messages, like JSON status updates
        try {
            const data = JSON.parse(message.toString());
            console.log('\n[CLIENT] Received JSON message:', data);
        } catch (e) {
            console.log('\n[CLIENT] Received text message:', message.toString());
        }
    }
});

ws.on('close', () => {
    console.log('\n[CLIENT] Connection to the server was closed.');
});

ws.on('error', (error) => {
    console.error('\n[CLIENT] WebSocket Error:', error.message);
    console.error('[CLIENT] Is the server running? Check the URL and firewall.');
});