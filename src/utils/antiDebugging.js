/**
 * Advanced Anti-Debugging System
 * Detects and prevents debugging attempts - SAFE MODE
 */

import { showErrorCard } from './logger.js';

let debuggerDetected = false;
let detectionActive = false;

/**
 * Initialize anti-debugging measures - SAFE MODE (no crash)
 */
export const initAntiDebugging = () => {
  // Skip on localhost for development
  if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
    console.log('[AntiDebug] Skipped on localhost');
    return;
  }
  
  // Already initialized
  if (detectionActive) return;
  detectionActive = true;
  
  console.log('[AntiDebug] Initialized (SAFE MODE)');
};

/**
 * Stop anti-debugging
 */
export const stopAntiDebugging = () => {
  debuggerDetected = false;
  detectionActive = false;
};

export default {
  initAntiDebugging,
  stopAntiDebugging
};
