(() => {
  const startBtn = document.getElementById('startBtn');
  const statusText = document.getElementById('statusText');
  const streamBadge = document.getElementById('streamBadge');
  const playButton = document.getElementById('playButton');
  const fps = document.getElementById('fps');
  const fpsValue = document.getElementById('fpsValue');
  const resolution = document.getElementById('resolution');
  const format = document.getElementById('format');
  const logPanel = document.getElementById('logPanel');
  const connectBtn = document.getElementById('connectBtn');
  const disconnectBtn = document.getElementById('disconnectBtn');
  const serverIcon = document.getElementById('serverIcon');
  const copyUrlBtn = document.getElementById('copyUrlBtn');
  const serverUrl = document.getElementById('serverUrl');
  const clientCount = document.getElementById('clientCount');
  const clientsList = document.getElementById('clientsList');

  // --- Webcam/streaming state ---
  let streaming = false;
  const videoContainer = document.querySelector('.aspect-video');
  const debugPreviewContainer = document.getElementById('debug-preview-container');
  const previewRes = document.getElementById('previewRes');
  let videoElement = null;
  let canvasContext = null;
  let previewCanvas = null; // Visible canvas for preview
  let streamInterval = null;
  let ws;

  const now = () => {
    const d = new Date();
    return d.toTimeString().slice(0, 8);
  };

  function appendLog(level, message) {
    const row = document.createElement('div');
    row.className = 'flex gap-2';
    const tag = document.createElement('span');
    tag.textContent = `[${level}]`;
    tag.className = level === 'ERROR' ? 'text-red-500' : level === 'WARN' ? 'text-yellow-400' : 'text-green-400';
    const time = document.createElement('span');
    time.className = 'text-white/50';
    time.textContent = now();
    const text = document.createElement('p');
    text.className = 'text-white/90';
    text.textContent = message;
    row.appendChild(tag);
    row.appendChild(time);
    row.appendChild(text);
    logPanel.appendChild(row);
    while (logPanel.children.length > 200) logPanel.removeChild(logPanel.firstChild);
    logPanel.scrollTop = logPanel.scrollHeight;
  }

  function updateRangeFill() {
    if (!fps) return;
    const min = Number(fps.min || 1);
    const max = Number(fps.max || 10);
    const val = Number(fps.value || 3);
    const percent = ((val - min) * 100) / (max - min);
    fps.style.backgroundSize = `${percent}% 100%`;
  }

  function isWsOpen() {
    return ws && ws.readyState === WebSocket.OPEN;
  }

  async function setStreamingState(nextState) {
    if (nextState && !isWsOpen()) {
      appendLog('WARN', 'Cannot start stream: not connected. Click CONNECT first.');
      return;
    }
    if (nextState) {
      if (streaming) return;
      const started = await startWebcam();
      if (!started) return;
      streaming = true;
      const interval = 1000 / Number(fps?.value || 3);
      clearInterval(streamInterval);
      streamInterval = setInterval(streamLoop, interval);
    } else {
      if (!streaming) return;
      streaming = false;
      clearInterval(streamInterval);
      stopWebcam();
    }
    startBtn.querySelector('span').textContent = streaming ? 'STOP STREAM' : 'START STREAM';
    const res = resolution?.value || '32x32';
    const fmt = format?.value || 'RGB565';
    const fpsStr = fps?.value || '3';
    statusText.textContent = streaming
      ? `Status: Streaming ${res} ${fmt} @ ${fpsStr} FPS`
      : 'Status: Idle | Model: Object Detection';
    streamBadge.classList.toggle('bg-red-500/80', !streaming);
    streamBadge.classList.toggle('bg-blue-600/80', streaming);
    streamBadge.querySelector('p').textContent = streaming ? 'LIVE' : 'STOPPED';
    startBtn.disabled = !isWsOpen() && !streaming;
    appendLog('INFO', streaming ? 'Stream started.' : 'Stream stopped.');
  }

  // --- Webcam helpers ---
  async function startWebcam() {
    try {
      // Request maximum resolution for main preview (always high quality)
      appendLog('INFO', 'Requesting maximum webcam resolution for preview...');
      const media = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 1920, min: 1280 },
          height: { ideal: 1080, min: 720 },
          frameRate: { ideal: 30, min: 24 } // High FPS for smooth preview
        },
        audio: false,
      });
      
      // Log actual resolution obtained
      const track = media.getVideoTracks()[0];
      const settings = track.getSettings();
      appendLog('INFO', `Webcam active: ${settings.width}x${settings.height} @ ${settings.frameRate || 'N/A'} FPS`);
      
      // Create/attach video element - main preview always shows full quality
      videoElement = document.createElement('video');
      videoElement.srcObject = media;
      videoElement.muted = true;
      await videoElement.play();
      videoElement.className = 'w-full h-full object-cover rounded-lg';
      if (videoContainer) {
        videoContainer.innerHTML = '';
        videoContainer.appendChild(videoElement);
      }
      
      // Get selected processing resolution
      const [procWidth, procHeight] = (resolution?.value || '32x32').split('x').map(Number);
      
      // Hidden canvas for processing - uses selected resolution
      const canvas = document.createElement('canvas');
      canvas.width = procWidth;
      canvas.height = procHeight;
      canvasContext = canvas.getContext('2d', { willReadFrequently: true });
      
      // Visible preview canvas for ESP32 preview - CSS handles sizing with object-fit
      previewCanvas = document.createElement('canvas');
      previewCanvas.width = procWidth; // Process at selected resolution
      previewCanvas.height = procHeight;
      
      // CSS handles all sizing with object-fit: contain - no manual sizing needed
      if (debugPreviewContainer) {
        debugPreviewContainer.innerHTML = '';
        debugPreviewContainer.appendChild(previewCanvas);
      }
      
      if (previewRes) {
        previewRes.textContent = `${procWidth}x${procHeight}`;
      }
      
      appendLog('INFO', `Webcam started. Preview: HD | Processing: ${procWidth}x${procHeight}`);
      return true;
    } catch (err) {
      appendLog('ERROR', `Could not start webcam: ${err.message || err}`);
      return false;
    }
  }

  function stopWebcam() {
    try {
      if (videoElement && videoElement.srcObject) {
        videoElement.srcObject.getTracks().forEach(t => t.stop());
      }
    } catch {}
    if (videoElement) {
      try { videoElement.remove(); } catch {}
      videoElement = null;
    }
    canvasContext = null;
    previewCanvas = null;
    
    // Clear preview
    if (debugPreviewContainer) {
      debugPreviewContainer.innerHTML = '<p class="text-white/40 text-xs text-center">Preview will appear when streaming starts</p>';
    }
    
    // Restore simple placeholder
    if (videoContainer) {
      videoContainer.innerHTML = `
        <div class="absolute inset-3 md:inset-4 border-2 border-dashed border-primary/70 rounded-lg flex items-center justify-center">
          <p class="text-primary/70 text-xs md:text-sm font-medium bg-background-dark/50 px-2 py-1 rounded">Processing Area</p>
        </div>
        <button id="playButton" class="flex shrink-0 items-center justify-center rounded-full size-12 md:size-14 bg-black/40 text-white z-10">
          <span class="material-symbols-outlined text-3xl md:text-4xl">play_arrow</span>
        </button>`;
    }
  }

  function streamLoop() {
    if (!streaming || !canvasContext || !isWsOpen() || !videoElement) return;

    const [width, height] = (resolution?.value || '32x32').split('x').map(Number);
    const selectedFormat = format?.value || 'RGB565';

    try {
      // --- Step 1: Capture the frame from the webcam ---
      canvasContext.drawImage(videoElement, 0, 0, width, height);
      const frame = canvasContext.getImageData(0, 0, width, height);
      const rgbaBytes = frame.data; // The source is always 4 bytes per pixel (R, G, B, A)

      let bufferToSend; // This will hold our final, correctly formatted data

      // --- Step 2: Convert the data based on the selected format ---
      if (selectedFormat === 'RGB565') {
        // Create a new buffer that is half the size (2 bytes per pixel)
        bufferToSend = new Uint16Array(width * height);
        for (let i = 0; i < rgbaBytes.length / 4; i++) {
          const r = rgbaBytes[i * 4 + 0] >> 3; // Keep top 5 bits of Red
          const g = rgbaBytes[i * 4 + 1] >> 2; // Keep top 6 bits of Green
          const b = rgbaBytes[i * 4 + 2] >> 3; // Keep top 5 bits of Blue
          
          // Pack the bits into a 16-bit number (RRRRRGGGGGGBBBBB)
          bufferToSend[i] = (r << 11) | (g << 5) | b;
        }

      } else if (selectedFormat === 'RGB888') {
        // Create a new buffer that is 3/4 the size (3 bytes per pixel)
        bufferToSend = new Uint8Array(width * height * 3);
        for (let i = 0; i < rgbaBytes.length / 4; i++) {
          bufferToSend[i * 3 + 0] = rgbaBytes[i * 4 + 0]; // Red
          bufferToSend[i * 3 + 1] = rgbaBytes[i * 4 + 1]; // Green
          bufferToSend[i * 3 + 2] = rgbaBytes[i * 4 + 2]; // Blue
          // We discard the Alpha byte
        }

      } else if (selectedFormat === 'Grayscale') {
        // Create a new buffer that is 1/4 the size (1 byte per pixel)
        bufferToSend = new Uint8Array(width * height);
        for (let i = 0; i < rgbaBytes.length / 4; i++) {
          const r = rgbaBytes[i * 4 + 0];
          const g = rgbaBytes[i * 4 + 1];
          const b = rgbaBytes[i * 4 + 2];
          // Use the standard luminance formula for a good grayscale conversion
          bufferToSend[i] = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
        }
      
      } else {
        // Default or unknown format, just send RGBA
        bufferToSend = rgbaBytes;
      }

      // --- Step 3: Send the correctly formatted buffer ---
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(bufferToSend.buffer);
      }

      // --- Step 4: THE CORRECTED PREVIEW LOGIC ---
      // Build preview from the converted bufferToSend, not the original color data
      if (previewCanvas) {
        const previewCtx = previewCanvas.getContext('2d');
        
        // We ALWAYS create a temporary RGBA buffer for the canvas to display
        const previewImageData = previewCtx.createImageData(width, height);
        const previewData = previewImageData.data;

        // NOW, we build the preview from our FINAL converted data, not the original color data
        if (selectedFormat === 'Grayscale') {
          for (let i = 0; i < bufferToSend.length; i++) {
            const grayValue = bufferToSend[i];
            previewData[i * 4 + 0] = grayValue; // R
            previewData[i * 4 + 1] = grayValue; // G
            previewData[i * 4 + 2] = grayValue; // B
            previewData[i * 4 + 3] = 255;       // A
          }
        } else if (selectedFormat === 'RGB565') {
          for (let i = 0; i < bufferToSend.length; i++) {
            const pixel = bufferToSend[i];
            const r = (pixel >> 11) & 0b11111;
            const g = (pixel >> 5) & 0b111111;
            const b = pixel & 0b11111;
            previewData[i * 4 + 0] = r << 3;
            previewData[i * 4 + 1] = g << 2;
            previewData[i * 4 + 2] = b << 3;
            previewData[i * 4 + 3] = 255;
          }
        } else if (selectedFormat === 'RGB888') {
          for (let i = 0; i < bufferToSend.length / 3; i++) {
            previewData[i * 4 + 0] = bufferToSend[i * 3 + 0];
            previewData[i * 4 + 1] = bufferToSend[i * 3 + 1];
            previewData[i * 4 + 2] = bufferToSend[i * 3 + 2];
            previewData[i * 4 + 3] = 255;
          }
        } else {
          // If it was RGBA, just use the original
          previewData.set(rgbaBytes);
        }
        
        // Draw the accurately converted preview to the canvas
        previewCtx.putImageData(previewImageData, 0, 0);
      }

    } catch (err) {
      appendLog('WARN', `Frame processing/send failed: ${err.message || err}`);
    }
  }

  function updateConnectionUI(connected) {
    if (serverIcon) {
      serverIcon.textContent = connected ? 'link' : 'link_off';
      serverIcon.classList.toggle('text-blue-400', connected);
      serverIcon.classList.toggle('text-red-400', !connected);
    }
    if (connectBtn) connectBtn.disabled = connected;
    if (disconnectBtn) disconnectBtn.disabled = !connected;
    startBtn.disabled = !connected && !streaming;
    if (!connected && streaming) setStreamingState(false);
    if (!connected) {
      // Clear client list when disconnected
      updateClientList(0, []);
    }
  }

  function updateClientList(count, clients) {
    if (clientCount) {
      clientCount.textContent = count.toString();
    }
    if (clientsList) {
      if (count === 0) {
        clientsList.innerHTML = '<p class="text-white/40 text-xs text-center py-2">No clients connected</p>';
      } else {
        clientsList.innerHTML = clients.map(client => `
          <div class="flex items-center justify-between text-white/80 text-xs px-2 py-1 rounded bg-[#1a1a1a]">
            <div class="flex items-center gap-2">
              <span class="material-symbols-outlined text-sm text-blue-400">person</span>
              <span class="truncate">${client.hostname || `Client-${client.id || 'unknown'}`}</span>
            </div>
            <span class="text-white/50 text-[10px]">${client.ip || ''}</span>
          </div>
        `).join('');
      }
    }
  }

  startBtn?.addEventListener('click', () => setStreamingState(!streaming));
  
  // Use event delegation for playButton since it's recreated dynamically
  videoContainer?.addEventListener('click', (e) => {
    if (e.target.closest('#playButton')) {
      setStreamingState(!streaming);
    }
  });
  fps?.addEventListener('input', (e) => {
    const v = String(e.target.value);
    fpsValue.textContent = `${v} FPS`;
    updateRangeFill();
    if (streaming) {
      appendLog('INFO', `FPS changed to ${v}. Updating stream interval...`);
      const interval = 1000 / Number(v || '3');
      clearInterval(streamInterval);
      streamInterval = setInterval(streamLoop, interval);
      // Update status line with new FPS
      const res = resolution?.value || '32x32';
      const fmt = format?.value || 'RGB565';
      statusText.textContent = `Status: Streaming ${res} ${fmt} @ ${v} FPS`;
    }
  });
  resolution?.addEventListener('change', (e) => {
    const res = e.target.value;
    const [width, height] = res.split('x').map(Number);
    appendLog('INFO', `Processing resolution set to ${res}`);
    
    if (previewRes) {
      previewRes.textContent = res;
    }
    
    // Update processing canvas size if streaming (no need to restart webcam)
    if (streaming && canvasContext && previewCanvas) {
      // Resize hidden processing canvas
      const canvas = canvasContext.canvas;
      canvas.width = width;
      canvas.height = height;
      
      // Resize ESP32 preview canvas (processing resolution)
      // CSS handles display sizing with object-fit: contain - no manual sizing needed
      previewCanvas.width = width;
      previewCanvas.height = height;
      
      appendLog('INFO', `Processing resolution updated to ${res} (main preview unchanged)`);
    }
  });
  format?.addEventListener('change', (e) => {
    const fmt = e.target.value;
    appendLog('INFO', `Format set to ${fmt}`);
    if (streaming && statusText) {
      // Update status line with new format
      const res = resolution?.value || '32x32';
      const fpsStr = fps?.value || '3';
      statusText.textContent = `Status: Streaming ${res} ${fmt} @ ${fpsStr} FPS`;
    }
  });
  function wsUrl() {
    try {
      const url = new URL(window.location.href);
      url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
      return url.origin;
    } catch {
      return 'ws://localhost:3000';
    }
  }

  function connectWebSocket() {
    if (isWsOpen()) return;
    try {
      ws = new WebSocket(wsUrl());
    } catch (e) {
      appendLog('ERROR', `WS init failed: ${String(e)}`);
      return;
    }
    ws.addEventListener('open', () => {
      appendLog('INFO', 'Connected to WebSocket server.');
      updateConnectionUI(true);
    });
    ws.addEventListener('message', (event) => {
      try {
        const data = JSON.parse(event.data);
        switch (data?.type) {
          case 'client-join':
            appendLog('INFO', `Client joined: ${data.hostname || data.id || 'unknown'}`);
            break;
          case 'client-leave':
            appendLog('WARN', `Client left: ${data.hostname || data.id || 'unknown'}`);
            break;
          case 'client-list-update':
            updateClientList(data.count || 0, data.clients || []);
            break;
          case 'welcome':
            appendLog('INFO', `Connected as: ${data.hostname || data.yourId || 'unknown'}`);
            break;
          default:
            appendLog('INFO', `WS message: ${event.data}`);
        }
      } catch {
        appendLog('INFO', `WS message: ${event.data}`);
      }
    });
    ws.addEventListener('close', () => {
      appendLog('WARN', 'WebSocket connection closed.');
      updateConnectionUI(false);
    });
    ws.addEventListener('error', () => {
      appendLog('ERROR', 'WebSocket error occurred.');
    });
  }

  function disconnectWebSocket() {
    try { ws?.close(); } catch {}
  }

  connectBtn?.addEventListener('click', connectWebSocket);
  disconnectBtn?.addEventListener('click', disconnectWebSocket);
  copyUrlBtn?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(serverUrl?.textContent?.trim() || '');
      appendLog('INFO', 'Server URL copied to clipboard.');
    } catch {
      appendLog('WARN', 'Clipboard copy failed.');
    }
  });

  // Settings Panel Toggle
  const settingsBtn = document.getElementById('settingsBtn');
  const closeSettingsBtn = document.getElementById('closeSettingsBtn');
  const settingsPanel = document.getElementById('settingsPanel');
  const settingsOverlay = document.getElementById('settingsOverlay');

  function openSettings() {
    settingsPanel?.classList.add('open');
    if (settingsOverlay) {
      settingsOverlay.classList.remove('opacity-0', 'pointer-events-none');
      settingsOverlay.classList.add('opacity-100', 'pointer-events-auto');
    }
    document.body.style.overflow = 'hidden'; // Prevent background scrolling
  }

  function closeSettings() {
    settingsPanel?.classList.remove('open');
    if (settingsOverlay) {
      settingsOverlay.classList.add('opacity-0', 'pointer-events-none');
      settingsOverlay.classList.remove('opacity-100', 'pointer-events-auto');
    }
    document.body.style.overflow = ''; // Restore scrolling
  }

  settingsBtn?.addEventListener('click', openSettings);
  closeSettingsBtn?.addEventListener('click', closeSettings);
  settingsOverlay?.addEventListener('click', closeSettings); // Click overlay to close
  
  // Close on ESC key
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && settingsPanel?.classList.contains('open')) {
      closeSettings();
    }
  });

  // Initialize defaults (do not auto-connect; user controls it)
  updateConnectionUI(false);
  setStreamingState(false);
  // Set server URL display
  if (serverUrl) {
    try {
      const url = new URL(window.location.href);
      url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
      serverUrl.textContent = url.origin;
    } catch {
      serverUrl.textContent = 'ws://localhost:3000';
    }
  }
  // Ensure slider visuals match defaults
  if (fps) {
    fps.value = '3';
    fpsValue.textContent = '3 FPS';
    updateRangeFill();
  }

  // No auto-connect
})();


