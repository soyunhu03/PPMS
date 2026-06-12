import CryptoJS from 'crypto-js';
import { signOut } from 'firebase/auth';
import { auth } from '../config/firebase.js';
import { showErrorCard } from './logger.js';

// Critical files to monitor for integrity
const CRITICAL_FILES = [
  '/src/main.js',
  '/src/config/firebase.js',
  '/src/config/constants.js',
  '/src/pages/auth.js',
  '/src/pages/home.js',
  '/src/components/sidebar.js',
  '/src/utils/security.js'
];

// Store file hashes
let fileHashes = {};
let integrityCheckInterval = null;

/**
 * Calculate hash of current script content
 * Uses inline script content hash for runtime integrity
 */
export const calculateScriptHash = () => {
  try {
    // Get all loaded script tags
    const scripts = document.querySelectorAll('script[type="module"]');
    const hashes = {};
    
    scripts.forEach((script, index) => {
      if (script.src) {
        // For external scripts, hash the src URL
        hashes[`script_${index}`] = CryptoJS.SHA256(script.src).toString();
      } else if (script.textContent) {
        // For inline scripts, hash the content
        const content = script.textContent.trim();
        if (content.length > 100) { // Only hash substantial scripts
          hashes[`inline_${index}`] = CryptoJS.SHA256(content).toString();
        }
      }
    });
    
    return hashes;
  } catch (e) {
    console.error('Hash calculation error:', e);
    return null;
  }
};

/**
 * Store baseline hashes after successful login
 */
export const storeBaselineHashes = () => {
  const hashes = calculateScriptHash();
  if (hashes) {
    fileHashes = hashes;
    sessionStorage.setItem('ppms_integrity_baseline', JSON.stringify(hashes));
    console.log('[Integrity] Baseline hashes stored');
  }
};

/**
 * Check if current hashes match baseline
 */
export const checkIntegrity = async () => {
  try {
    // Only check if user is logged in
    if (!auth.currentUser) return true;
    
    // Get stored baseline
    const baselineData = sessionStorage.getItem('ppms_integrity_baseline');
    if (!baselineData) {
      // No baseline yet, store current as baseline
      storeBaselineHashes();
      return true;
    }
    
    const baseline = JSON.parse(baselineData);
    const current = calculateScriptHash();
    
    if (!current) {
      console.warn('[Integrity] Could not calculate current hashes');
      return true;
    }
    
    // Compare hashes
    const baselineKeys = Object.keys(baseline);
    const currentKeys = Object.keys(current);
    
    // Check for added/removed scripts
    if (baselineKeys.length !== currentKeys.length) {
      console.error('[Integrity] Script count mismatch!');
      await handleIntegrityViolation('Script count mismatch - possible injection');
      return false;
    }
    
    // Check each hash
    for (const key of baselineKeys) {
      if (baseline[key] !== current[key]) {
        console.error(`[Integrity] Hash mismatch for ${key}`);
        await handleIntegrityViolation(`File integrity violation detected: ${key}`);
        return false;
      }
    }
    
    return true;
  } catch (e) {
    console.error('[Integrity] Check error:', e);
    return true; // Fail open to prevent disruption
  }
};

/**
 * Handle integrity violation - auto logout
 */
const handleIntegrityViolation = async (reason) => {
  showErrorCard('보안', 'INTEGRITY_VIOLATION', '파일 변조가 감지되어 로그아웃됩니다.');
  
  // Clear all session data
  sessionStorage.removeItem('ppms_integrity_baseline');
  localStorage.removeItem('ppms_autologin');
  localStorage.removeItem('sessionStartTime');
  localStorage.removeItem('sessionTimeout');
  
  // Attempt logout
  try {
    await signOut(auth);
  } catch (e) {
    console.error('Logout error:', e);
  }
  
  // Redirect to login after delay
  setTimeout(() => {
    window.location.hash = '#login';
    window.location.reload();
  }, 3000);
};

/**
 * Start periodic integrity checks
 */
export const startIntegrityMonitoring = () => {
  // Stop existing interval
  if (integrityCheckInterval) {
    clearInterval(integrityCheckInterval);
  }
  
  // Store baseline on start
  storeBaselineHashes();
  
  // Check every 30 seconds
  integrityCheckInterval = setInterval(() => {
    checkIntegrity();
  }, 30000);
  
  console.log('[Integrity] Monitoring started (30s interval)');
};

/**
 * Stop integrity monitoring
 */
export const stopIntegrityMonitoring = () => {
  if (integrityCheckInterval) {
    clearInterval(integrityCheckInterval);
    integrityCheckInterval = null;
  }
  sessionStorage.removeItem('ppms_integrity_baseline');
  console.log('[Integrity] Monitoring stopped');
};

/**
 * Monitor for DOM mutations that could indicate tampering
 */
export const startMutationMonitoring = () => {
  if (!window.MutationObserver) return;
  
  let lastMutationTime = Date.now();
  let mutationCount = 0;
  
  const observer = new MutationObserver((mutations) => {
    const now = Date.now();
    
    // Check for suspicious rapid mutations
    if (now - lastMutationTime < 1000) {
      mutationCount++;
      
      // If more than 50 mutations in 1 second, might be tampering
      if (mutationCount > 50) {
        console.warn('[Integrity] Suspicious mutation pattern detected');
        // Don't auto-logout for mutations, just re-check integrity
        checkIntegrity();
        mutationCount = 0;
      }
    } else {
      mutationCount = 0;
    }
    
    lastMutationTime = now;
    
    // Check for added scripts
    mutations.forEach(mutation => {
      mutation.addedNodes.forEach(node => {
        if (node.tagName === 'SCRIPT' && node.src) {
          // New external script added - check integrity
          console.warn('[Integrity] New script detected:', node.src);
          checkIntegrity();
        }
      });
    });
  });
  
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true
  });
  
  return observer;
};
