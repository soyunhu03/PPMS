import { db } from '../config/firebase.js';
import { doc, setDoc, collection, addDoc, serverTimestamp } from 'firebase/firestore';

/**
 * Honeypot & Tarpit Security System
 * Three-level detection: JS, DOM, Data
 * Triggers infinite loading when accessed by bots/attackers
 */

// Track if honeypot was triggered
let honeypotTriggered = false;
let infiniteLoaderInterval = null;

/**
 * Infinite Loading Tarpit
 * Once triggered, creates infinite loading that freezes the page
 */
const activateInfiniteLoading = (source, details = {}) => {
  if (honeypotTriggered) return; // Already triggered
  honeypotTriggered = true;
  
  console.warn('[HONEYPOT] Activated:', source, details);
  
  // Report to admin
  try {
    reportHoneypotTrigger(source, details);
  } catch (e) {}
  
  // Create infinite loading overlay
  const overlay = document.createElement('div');
  overlay.id = 'honeypot-tarpit';
  overlay.style.cssText = `
    position: fixed;
    inset: 0;
    background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
    z-index: 999999;
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
    color: white;
    font-family: system-ui, sans-serif;
  `;
  overlay.innerHTML = `
    <div style="text-align: center; animation: pulse 1.5s ease-in-out infinite;">
      <div style="font-size: 48px; margin-bottom: 20px;">⚡</div>
      <div style="font-size: 24px; font-weight: bold; margin-bottom: 10px;">시스템 처리 중...</div>
      <div style="font-size: 14px; opacity: 0.8;">잠시만 기다려 주세요</div>
      <div id="tarpit-progress" style="margin-top: 30px; width: 200px; height: 4px; background: rgba(255,255,255,0.3); border-radius: 2px; overflow: hidden;">
        <div style="width: 0%; height: 100%; background: white; transition: width 0.1s;"></div>
      </div>
    </div>
    <style>
      @keyframes pulse {
        0%, 100% { opacity: 1; transform: scale(1); }
        50% { opacity: 0.7; transform: scale(0.98); }
      }
    </style>
  `;
  
  document.body.appendChild(overlay);
  
  // Infinite progress bar loop
  let progress = 0;
  infiniteLoaderInterval = setInterval(() => {
    progress += Math.random() * 2;
    if (progress > 95) progress = 0; // Reset near completion
    const bar = overlay.querySelector('#tarpit-progress div');
    if (bar) bar.style.width = progress + '%';
  }, 100);
  
  // Block all interactions
  document.addEventListener('keydown', (e) => {
    if (honeypotTriggered) {
      e.preventDefault();
      e.stopPropagation();
      return false;
    }
  }, true);
  
  document.addEventListener('click', (e) => {
    if (honeypotTriggered) {
      e.preventDefault();
      e.stopPropagation();
      return false;
    }
  }, true);
  
  // Infinite while loop to freeze main thread (aggressive)
  setTimeout(() => {
    while (honeypotTriggered) {
      // This will freeze the tab
      const start = Date.now();
      while (Date.now() - start < 1000) {} // Busy wait for 1 second
    }
  }, 5000); // Give 5 seconds for the overlay to render first
};

/**
 * Report honeypot trigger to Firestore
 */
const reportHoneypotTrigger = async (source, details) => {
  try {
    const ipRes = await fetch('https://api.ipify.org?format=json').catch(() => ({ json: () => ({ ip: 'unknown' }) }));
    const { ip } = await ipRes.json();
    
    await addDoc(collection(db, 'security_blacklist'), {
      ip,
      type: 'HONEYPOT',
      reason: 'honeypot_triggered',
      source,
      details,
      userAgent: navigator.userAgent,
      timestamp: serverTimestamp(),
      url: window.location.href,
      blocked: true
    });
    
    // Also add to IP blacklist
    await setDoc(doc(db, 'security_blacklist', ip), {
      ip,
      type: 'HONEYPOT',
      reason: 'honeypot_triggered',
      source,
      timestamp: serverTimestamp(),
      detail: `Honeypot triggered: ${source}`
    });
  } catch (e) {
    console.error('Honeypot report failed:', e);
  }
};

// ============================================
// LEVEL 1: JS LEVEL HONEYPOT
// ============================================

/**
 * JS Level Honeypot - Decoy functions and variables
 */
export const initJSHoneypot = () => {
  // Honeypot 1: Decoy admin function
  Object.defineProperty(window, 'adminBypass', {
    get() {
      activateInfiniteLoading('JS_HONEYPOT', { trap: 'adminBypass' });
      return null;
    },
    set() {
      activateInfiniteLoading('JS_HONEYPOT', { trap: 'adminBypass_set' });
    }
  });
  
  // Honeypot 2: Fake config object
  const fakeConfig = {
    _isHoneypot: true,
    get secretKey() {
      activateInfiniteLoading('JS_HONEYPOT', { trap: 'secretKey' });
      return null;
    },
    get apiEndpoint() {
      activateInfiniteLoading('JS_HONEYPOT', { trap: 'apiEndpoint' });
      return null;
    }
  };
  
  Object.defineProperty(window, '_hiddenConfig', {
    get() {
      activateInfiniteLoading('JS_HONEYPOT', { trap: '_hiddenConfig' });
      return fakeConfig;
    },
    set() {
      activateInfiniteLoading('JS_HONEYPOT', { trap: '_hiddenConfig_set' });
    }
  });
  
  // Honeypot 3: Decoy Firebase functions
  window._firebaseAdmin = () => {
    activateInfiniteLoading('JS_HONEYPOT', { trap: '_firebaseAdmin' });
  };
  
  window._dbAdminAccess = () => {
    activateInfiniteLoading('JS_HONEYPOT', { trap: '_dbAdminAccess' });
  };
  
  // Honeypot 4: Fake vulnerable variable (attracts XSS attempts)
  Object.defineProperty(window, 'userInputRaw', {
    get() {
      activateInfiniteLoading('JS_HONEYPOT', { trap: 'userInputRaw' });
      return '';
    },
    set(value) {
      // Check if value contains script tags (XSS attempt)
      if (/<script|<iframe|<object|<embed/i.test(value)) {
        activateInfiniteLoading('JS_HONEYPOT', { trap: 'XSS_attempt', value });
      }
    }
  });
  
  // Honeypot 5: Decoy eval
  Object.defineProperty(window, 'safeEval', {
    get() {
      activateInfiniteLoading('JS_HONEYPOT', { trap: 'safeEval' });
      return () => {};
    }
  });
  
  // Honeypot 6: Cookie stealer trap
  Object.defineProperty(window, '_cookieJar', {
    get() {
      activateInfiniteLoading('JS_HONEYPOT', { trap: '_cookieJar' });
      return {};
    }
  });
  
  console.log('[Honeypot] JS Level initialized');
};

// ============================================
// LEVEL 2: DOM LEVEL HONEYPOT
// ============================================

/**
 * DOM Level Honeypot - Hidden form fields and elements
 */
export const initDOMHoneypot = () => {
  // Wait for DOM to be ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', setupDOMHoneypot);
  } else {
    setupDOMHoneypot();
  }
};

const setupDOMHoneypot = () => {
  // Honeypot 1: Hidden form field (bot trap)
  const honeypotInput = document.createElement('input');
  honeypotInput.type = 'text';
  honeypotInput.name = 'website_url'; // Attractive name for bots
  honeypotInput.id = 'hp-website-url';
  honeypotInput.style.cssText = `
    position: absolute;
    left: -9999px;
    top: -9999px;
    opacity: 0;
    height: 1px;
    width: 1px;
  `;
  honeypotInput.setAttribute('tabindex', '-1');
  honeypotInput.setAttribute('autocomplete', 'off');
  
  // Add change listener
  honeypotInput.addEventListener('change', (e) => {
    if (e.target.value) {
      activateInfiniteLoading('DOM_HONEYPOT', { 
        trap: 'hidden_field_filled', 
        value: e.target.value,
        field: 'website_url'
      });
    }
  });
  
  // Honeypot 2: Invisible link (bot click trap)
  const invisibleLink = document.createElement('a');
  invisibleLink.href = '#admin-secret';
  invisibleLink.style.cssText = `
    position: absolute;
    left: -9999px;
    top: 0;
    width: 1px;
    height: 1px;
    opacity: 0;
    display: block;
  `;
  invisibleLink.textContent = 'Admin Panel';
  invisibleLink.addEventListener('click', (e) => {
    e.preventDefault();
    activateInfiniteLoading('DOM_HONEYPOT', { 
      trap: 'invisible_link_clicked',
      href: invisibleLink.href
    });
  });
  
  // Honeypot 3: Hidden button (bot interaction trap)
  const hiddenButton = document.createElement('button');
  hiddenButton.id = 'admin-quick-login';
  hiddenButton.textContent = 'Quick Admin Login';
  hiddenButton.style.cssText = `
    position: fixed;
    left: -1000px;
    top: 0;
    opacity: 0;
    pointer-events: auto;
  `;
  hiddenButton.addEventListener('click', (e) => {
    e.preventDefault();
    activateInfiniteLoading('DOM_HONEYPOT', { 
      trap: 'hidden_button_clicked',
      buttonId: 'admin-quick-login'
    });
  });
  
  // Honeypot 4: Fake API endpoint data attribute
  const dataDiv = document.createElement('div');
  dataDiv.id = 'app-config';
  dataDiv.dataset.apiSecret = 'hp_fake_secret_key_do_not_use';
  dataDiv.dataset.adminEndpoint = '/api/admin/bypass';
  dataDiv.style.display = 'none';
  
  // Monitor access to data attributes
  const observer = new MutationObserver((mutations) => {
    mutations.forEach((mutation) => {
      if (mutation.type === 'attributes') {
        activateInfiniteLoading('DOM_HONEYPOT', { 
          trap: 'data_attribute_accessed',
          attribute: mutation.attributeName
        });
      }
    });
  });
  
  // Honeypot 5: CSS-based honeypot (invisible to humans, visible to bots)
  const cssTrap = document.createElement('div');
  cssTrap.className = 'honeypot-css-trap';
  cssTrap.style.cssText = `
    position: absolute;
    left: -9999px;
    height: 0;
    width: 0;
    overflow: hidden;
  `;
  cssTrap.innerHTML = `
    <form action="/api/login-bypass" method="POST">
      <input type="text" name="master_key" value="hp_fake_master_key" />
      <button type="submit">Submit</button>
    </form>
  `;
  
  // Detect form submission attempt
  cssTrap.querySelector('form').addEventListener('submit', (e) => {
    e.preventDefault();
    activateInfiniteLoading('DOM_HONEYPOT', { 
      trap: 'fake_form_submitted',
      formAction: '/api/login-bypass'
    });
  });
  
  // Append all honeypots
  document.body.appendChild(honeypotInput);
  document.body.appendChild(invisibleLink);
  document.body.appendChild(hiddenButton);
  document.body.appendChild(dataDiv);
  document.body.appendChild(cssTrap);
  
  // Start observing data attributes
  observer.observe(dataDiv, { attributes: true });
  
  // Honeypot 6: Mouse movement detection (bot vs human)
  let mouseMovementCount = 0;
  document.addEventListener('mousemove', () => {
    mouseMovementCount++;
  });
  
  // Check after 3 seconds - if no mouse movement, likely a bot
  setTimeout(() => {
    if (mouseMovementCount < 3 && !honeypotTriggered) {
      // Additional check: form interaction without mouse
      const suspiciousForms = document.querySelectorAll('form');
      suspiciousForms.forEach(form => {
        form.addEventListener('submit', (e) => {
          if (mouseMovementCount < 3) {
            e.preventDefault();
            activateInfiniteLoading('DOM_HONEYPOT', { 
              trap: 'form_submitted_no_mouse',
              mouseMovements: mouseMovementCount
            });
          }
        });
      });
    }
  }, 3000);
  
  console.log('[Honeypot] DOM Level initialized');
};

// ============================================
// LEVEL 3: DATA LEVEL HONEYPOT
// ============================================

/**
 * Data Level Honeypot - Decoy data patterns in Firestore
 */
export const initDataHoneypot = () => {
  // These honeypots detect when attackers try to:
  // 1. Read fake admin documents
  // 2. Modify protected fields
  // 3. Query sensitive collections
  
  // Create honeypot marker in window to detect access
  Object.defineProperty(window, '_honeypotMarkers', {
    get() {
      return {
        // Fake admin document paths
        adminPaths: ['_system/admin/realConfig', '_secrets/apiKeys', '_backdoor/emergency'],
        
        // Check if someone tries to access these
        markAccess: (path) => {
          if (this.adminPaths.includes(path) || path.includes('_system') || path.includes('_secrets')) {
            activateInfiniteLoading('DATA_HONEYPOT', { 
              trap: 'protected_path_accessed',
              path
            });
          }
        }
      };
    }
  });
  
  // Monitor Firestore document references (if possible)
  // This is a passive honeypot - we can't intercept Firestore calls,
  // but we can create decoy documents and watch them
  
  console.log('[Honeypot] Data Level initialized');
};

/**
 * Create honeypot documents in Firestore
 * These are decoy documents that should never be legitimately accessed
 */
export const createHoneypotDocuments = async () => {
  try {
    const honeypotDocs = [
      {
        path: '_system/admin/config',
        data: {
          _honeypot: true,
          masterPassword: 'hp_fake_do_not_use',
          apiKeys: { production: 'hp_fake_key' },
          lastModified: serverTimestamp()
        }
      },
      {
        path: '_secrets/database/credentials',
        data: {
          _honeypot: true,
          connectionString: 'hp_fake_connection',
          username: 'hp_fake_admin',
          // file deepcode ignore HardcodedPassword: Intentional fake credential for honeypot decoy
          password: 'hp_fake_password'
        }
      },
      {
        path: '_backdoor/emergencyAccess',
        data: {
          _honeypot: true,
          bypassToken: 'hp_fake_token',
          adminOverride: true
        }
      }
    ];
    
    for (const doc of honeypotDocs) {
      try {
        await setDoc(doc(db, doc.path), doc.data);
      } catch (e) {
        // Ignore errors - these might fail due to permissions
      }
    }
    
    console.log('[Honeypot] Decoy documents created');
  } catch (e) {
    console.error('[Honeypot] Failed to create decoy documents:', e);
  }
};

// ============================================
// MAIN INITIALIZER
// ============================================

/**
 * Initialize all three levels of honeypots - DISABLED
 */
export const initHoneypot = () => {
  // Honeypot system disabled to prevent SITE_ERROR and DB issues
  console.log('[Honeypot] System disabled');
  return;
};

export default {
  initHoneypot,
  initJSHoneypot,
  initDOMHoneypot,
  initDataHoneypot,
  createHoneypotDocuments
};
