/**
 * IP Fingerprinting & Network Monitoring System
 * - IP Fingerprinting: Canvas, WebGL, Fonts, Audio, Hardware
 * - Network Monitoring: XHR, fetch, Beacon, WebSocket interception
 */

import { db } from '../config/firebase.js';
import { doc, setDoc, getDoc, serverTimestamp, collection, addDoc } from 'firebase/firestore';
import { showErrorCard } from './logger.js';

// ============================================
// IP FINGERPRINTING
// ============================================

/**
 * Generate comprehensive device fingerprint
 */
export const generateFingerprint = () => {
  const components = [];
  
  // Canvas fingerprint
  try {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    canvas.width = 200;
    canvas.height = 50;
    
    // Text with various styles
    ctx.textBaseline = 'top';
    ctx.font = '14px Arial';
    ctx.fillStyle = '#f60';
    ctx.fillRect(10, 10, 50, 30);
    ctx.fillStyle = '#069';
    ctx.fillText('IP Fingerprint: ' + Math.random().toString(36).substring(7), 10, 15);
    ctx.fillStyle = 'rgba(102, 204, 0, 0.7)';
    ctx.fillText('PPMS Security', 10, 30);
    
    // Add some complexity
    ctx.beginPath();
    ctx.arc(150, 25, 10, 0, Math.PI * 2);
    ctx.fillStyle = '#FF6B6B';
    ctx.fill();
    ctx.strokeStyle = '#4ECDC4';
    ctx.lineWidth = 2;
    ctx.stroke();
    
    components.push('canvas:' + canvas.toDataURL());
  } catch (e) {
    components.push('canvas:error');
  }
  
  // WebGL fingerprint
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
    if (gl) {
      const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
      if (debugInfo) {
        components.push('webgl_vendor:' + gl.getParameter(debugInfo.UNMASKED_VENDOR_WEBGL));
        components.push('webgl_renderer:' + gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL));
      }
      components.push('webgl_version:' + gl.getParameter(gl.VERSION));
      components.push('webgl_shader:' + gl.getParameter(gl.SHADING_LANGUAGE_VERSION));
    }
  } catch (e) {
    components.push('webgl:error');
  }
  
  // Audio fingerprint
  try {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (AudioContext) {
      const audioCtx = new AudioContext();
      const oscillator = audioCtx.createOscillator();
      const analyser = audioCtx.createAnalyser();
      const gainNode = audioCtx.createGain();
      const scriptProcessor = audioCtx.createScriptProcessor(4096, 1, 1);
      
      oscillator.type = 'triangle';
      oscillator.frequency.setValueAtTime(10000, audioCtx.currentTime);
      
      gainNode.gain.setValueAtTime(0, audioCtx.currentTime);
      
      oscillator.connect(analyser);
      analyser.connect(scriptProcessor);
      scriptProcessor.connect(gainNode);
      gainNode.connect(audioCtx.destination);
      
      oscillator.start(0);
      
      const audioData = [];
      scriptProcessor.onaudioprocess = (e) => {
        const inputData = e.inputBuffer.getChannelData(0);
        audioData.push(inputData[0]);
        if (audioData.length >= 50) {
          oscillator.stop();
          scriptProcessor.disconnect();
        }
      };
      
      components.push('audio:' + audioData.slice(0, 10).join(','));
      
      // Close the context
      setTimeout(() => audioCtx.close(), 100);
    }
  } catch (e) {
    components.push('audio:error');
  }
  
  // Font detection
  try {
    const fonts = ['Arial', 'Times New Roman', 'Helvetica', 'Georgia', 'Verdana', 
                   'Courier New', 'Comic Sans MS', 'Impact', 'Tahoma', 'Trebuchet MS'];
    const detected = [];
    const testString = 'mmmmmmmmmmlli';
    const testSize = '72px';
    
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    
    // Baseline with default font
    ctx.font = testSize + ' monospace';
    const baseline = ctx.measureText(testString).width;
    
    fonts.forEach(font => {
      ctx.font = testSize + ' "' + font + '", monospace';
      const width = ctx.measureText(testString).width;
      if (width !== baseline) {
        detected.push(font);
      }
    });
    
    components.push('fonts:' + detected.join(','));
  } catch (e) {
    components.push('fonts:error');
  }
  
  // Hardware info - ensure all values are strings
  components.push('cores:' + (navigator.hardwareConcurrency || 'unknown'));
  components.push('memory:' + (navigator.deviceMemory || 'unknown'));
  components.push('platform:' + (navigator.platform || 'unknown'));
  components.push('user_agent:' + (navigator.userAgent || 'unknown'));
  components.push('language:' + (navigator.language || 'unknown'));
  components.push('timezone:' + (Intl.DateTimeFormat().resolvedOptions().timeZone || 'unknown'));
  components.push('screen:' + (screen.width || 0) + 'x' + (screen.height || 0) + 'x' + (screen.colorDepth || 0));
  components.push('touch:' + ((navigator.maxTouchPoints || 0) > 0 ? 'yes' : 'no'));
  
  // Generate hash
  const fingerprint = components.join('|');
  return {
    raw: fingerprint,
    hash: simpleHash(fingerprint),
    components: {
      canvas: components.find(c => c.startsWith('canvas:'))?.split(':')[1]?.substring(0, 50) || 'n/a',
      webgl: components.find(c => c.startsWith('webgl_vendor:'))?.split(':')[1] || 'n/a',
      audio: components.find(c => c.startsWith('audio:')) !== 'audio:error' ? 'detected' : 'n/a',
      fonts: (components.find(c => c.startsWith('fonts:'))?.split(':')[1]?.split(',').length || 0) + ' fonts',
      cores: navigator.hardwareConcurrency,
      memory: navigator.deviceMemory || 'unknown'
    }
  };
};

/**
 * Simple hash function for fingerprint
 */
const simpleHash = (str) => {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash;
  }
  return Math.abs(hash).toString(16);
};

/**
 * Save fingerprint to Firestore
 */
export const saveFingerprint = async (uuid) => {
  try {
    const fp = generateFingerprint();
    
    await setDoc(doc(db, '_fingerprints', uuid), {
      uuid,
      hash: fp.hash,
      raw: fp.raw.substring(0, 1000), // Limit size
      components: fp.components,
      timestamp: serverTimestamp(),
      ip: await getClientIP()
    });
    
    console.log('[Fingerprint] Saved for', uuid, 'hash:', fp.hash);
    return fp;
  } catch (e) {
    console.error('[Fingerprint] Save failed:', e);
    return null;
  }
};

/**
 * Check if fingerprint matches stored one
 */
export const verifyFingerprint = async (uuid) => {
  try {
    const current = generateFingerprint();
    const stored = await getDoc(doc(db, '_fingerprints', uuid));
    
    if (!stored.exists()) {
      // First login - save fingerprint
      await saveFingerprint(uuid);
      return { match: true, first: true };
    }
    
    const data = stored.data();
    const match = data.hash === current.hash;
    
    if (!match) {
      // Log suspicious activity
      await addDoc(collection(db, '_security_alerts'), {
        type: 'FINGERPRINT_MISMATCH',
        uuid,
        storedHash: data.hash,
        currentHash: current.hash,
        timestamp: serverTimestamp(),
        severity: 'medium'
      });
    }
    
    return { match, first: false, stored: data.components, current: current.components };
  } catch (e) {
    console.error('[Fingerprint] Verification failed:', e);
    return { match: true, error: e.message };
  }
};

// ============================================
// NETWORK MONITORING
// ============================================

let networkActivity = [];
let suspiciousRequests = [];

/**
 * Initialize network monitoring
 */
export const initNetworkMonitoring = () => {
  // Monitor XHR
  monitorXHR();
  
  // Monitor fetch
  monitorFetch();
  
  // Monitor Beacon API
  monitorBeacon();
  
  // Monitor WebSocket
  monitorWebSocket();
  
  console.log('[NetworkMonitor] Initialized');
};

/**
 * Monitor XMLHttpRequest
 */
const monitorXHR = () => {
  const originalXHR = window.XMLHttpRequest;
  
  function MonitoredXHR() {
    const xhr = new originalXHR();
    const originalOpen = xhr.open;
    const originalSend = xhr.send;
    
    let url = '';
    let method = '';
    
    xhr.open = function(m, u, ...args) {
      method = m;
      url = u;
      return originalOpen.apply(this, [m, u, ...args]);
    };
    
    xhr.send = function(body) {
      const startTime = Date.now();
      
      logNetworkRequest({
        type: 'XHR',
        method,
        url,
        body: body ? String(body).substring(0, 500) : null,
        timestamp: startTime
      });
      
      xhr.addEventListener('loadend', () => {
        const duration = Date.now() - startTime;
        
        // Check for suspicious patterns
        if (isSuspiciousRequest(url, body, xhr.responseText)) {
          reportSuspicious('XHR', { url, body, response: xhr.responseText.substring(0, 500) });
        }
      });
      
      return originalSend.apply(this, arguments);
    };
    
    return xhr;
  }
  
  // Copy static properties
  Object.setPrototypeOf(MonitoredXHR, originalXHR);
  MonitoredXHR.prototype = originalXHR.prototype;
  
  window.XMLHttpRequest = MonitoredXHR;
};

/**
 * Monitor fetch API
 */
const monitorFetch = () => {
  const originalFetch = window.fetch;
  
  window.fetch = async (...args) => {
    const [url, options = {}] = args;
    const startTime = Date.now();
    
    logNetworkRequest({
      type: 'fetch',
      method: options.method || 'GET',
      url: String(url),
      body: options.body ? String(options.body).substring(0, 500) : null,
      timestamp: startTime
    });
    
    try {
      const response = await originalFetch.apply(window, args);
      
      // Clone response to read it
      const clone = response.clone();
      const text = await clone.text();
      
      if (isSuspiciousRequest(String(url), options.body, text)) {
        reportSuspicious('fetch', { url: String(url), body: options.body, response: text.substring(0, 500) });
      }
      
      return response;
    } catch (error) {
      console.warn('[NetworkMonitor] Fetch failed:', error);
      throw error;
    }
  };
};

/**
 * Monitor Beacon API
 */
const monitorBeacon = () => {
  const originalSendBeacon = navigator.sendBeacon;
  
  navigator.sendBeacon = (url, data) => {
    logNetworkRequest({
      type: 'beacon',
      method: 'POST',
      url: String(url),
      body: data ? String(data).substring(0, 500) : null,
      timestamp: Date.now()
    });
    
    if (isSuspiciousRequest(String(url), data, null)) {
      reportSuspicious('beacon', { url: String(url), data });
    }
    
    return originalSendBeacon.apply(navigator, arguments);
  };
};

/**
 * Monitor WebSocket
 */
const monitorWebSocket = () => {
  const OriginalWebSocket = window.WebSocket;
  
  function MonitoredWebSocket(url, protocols) {
    const ws = new OriginalWebSocket(url, protocols);
    
    logNetworkRequest({
      type: 'websocket',
      method: 'CONNECT',
      url: String(url),
      timestamp: Date.now()
    });
    
    // Check if URL is suspicious
    if (isSuspiciousRequest(String(url), null, null)) {
      reportSuspicious('websocket', { url: String(url) });
    }
    
    const originalSend = ws.send;
    ws.send = function(data) {
      logNetworkRequest({
        type: 'websocket_message',
        method: 'SEND',
        url: String(url),
        body: String(data).substring(0, 500),
        timestamp: Date.now()
      });
      
      return originalSend.apply(this, arguments);
    };
    
    return ws;
  }
  
  Object.setPrototypeOf(MonitoredWebSocket, OriginalWebSocket);
  MonitoredWebSocket.prototype = OriginalWebSocket.prototype;
  
  window.WebSocket = MonitoredWebSocket;
};

/**
 * Log network request
 */
const logNetworkRequest = (request) => {
  networkActivity.push(request);
  
  // Keep only last 100 requests
  if (networkActivity.length > 100) {
    networkActivity.shift();
  }
  
  // Log to console for debugging
  if (process.env.NODE_ENV === 'development') {
    console.log('[NetworkMonitor]', request.type, request.method, request.url.substring(0, 100));
  }
};

/**
 * Check if request is suspicious
 */
const isSuspiciousRequest = (url, body, response) => {
  const suspiciousPatterns = [
    /eval\s*\(/i,
    /function\s*\(\s*\)\s*{\s*return\s+this\s*}/i,
    /debugger/i,
    /document\.write/i,
    /innerHTML\s*=/i,
    /constructor\s*\(\s*\)\s*{\s*\[\s*"return/i,
    /__proto__/i,
    /prototype\s*\.\s*constructor/i,
    /import\s*\(/i,
    /new\s+Function\s*\(/i,
    /setInterval\s*\(\s*function/i,
    /setTimeout\s*\(\s*function/i,
    /atob\s*\(/i,
    /btoa\s*\(/i,
    /String\.fromCharCode/i,
    /unescape\s*\(/i,
    /escape\s*\(/i,
    /decodeURIComponent\s*\(/i,
    /encodeURIComponent\s*\(/i,
    /XMLHttpRequest/i,
    /WebSocket/i,
    /RTCPeerConnection/i,
    /createObjectURL/i,
    /revokeObjectURL/i,
    /navigator\.geolocation/i,
    /localStorage\s*\[\s*['"]/i,
    /sessionStorage\s*\[\s*['"]/i,
    /indexedDB/i,
    /openDatabase/i,
    /document\.cookie/i,
    /document\.createElement\s*\(\s*['"]script/i
  ];
  
  const checkString = (str) => {
    if (!str) return false;
    return suspiciousPatterns.some(pattern => pattern.test(str));
  };
  
  return checkString(url) || checkString(body) || checkString(response);
};

/**
 * Report suspicious network activity
 */
const reportSuspicious = (type, details) => {
  const report = {
    type: 'SUSPICIOUS_NETWORK',
    requestType: type,
    details,
    timestamp: Date.now(),
    url: window.location.href,
    fingerprint: generateFingerprint().hash
  };
  
  suspiciousRequests.push(report);
  
  console.warn('[Security] Suspicious network activity detected:', report);
  
  // Send to Firestore
  try {
    addDoc(collection(db, '_security_alerts'), {
      ...report,
      timestamp: serverTimestamp()
    });
  } catch (e) {
    console.error('[Security] Failed to report:', e);
  }
  
  // Show warning to user
  showErrorCard('보안', 'SUSPICIOUS_ACTIVITY', '의심스러운 네트워크 활동이 감지되었습니다.');
};

/**
 * Get client IP address
 */
const getClientIP = async () => {
  try {
    const response = await fetch('https://api.ipify.org?format=json');
    const data = await response.json();
    return data.ip;
  } catch (e) {
    return 'unknown';
  }
};

/**
 * Get network activity report
 */
export const getNetworkActivity = () => {
  return {
    requests: networkActivity,
    suspicious: suspiciousRequests,
    summary: {
      total: networkActivity.length,
      suspicious: suspiciousRequests.length,
      lastActivity: networkActivity[networkActivity.length - 1]?.timestamp || null
    }
  };
};

/**
 * Clear network monitoring data
 */
export const clearNetworkData = () => {
  networkActivity = [];
  suspiciousRequests = [];
};

export default {
  generateFingerprint,
  saveFingerprint,
  verifyFingerprint,
  initNetworkMonitoring,
  getNetworkActivity,
  clearNetworkData
};
