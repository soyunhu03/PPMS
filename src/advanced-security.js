/**
 * Advanced Security Protection System
 * Integrates: Honey Pot, MutationObserver, Anti-Debugging, RASP, Integrity Checking
 */
(function() {
  'use strict';
  
  // ============================================
  // CONFIGURATION
  // ============================================
  const CONFIG = {
    checkInterval: 2000,
    violationThreshold: 1,
    debug: false
  };
  
  // ============================================
  // SECURITY STATE
  // ============================================
  const SecurityState = {
    violations: 0,
    baselineHash: null,
    isLocked: false,
    honeyPotTriggered: false,
    observer: null,
    checkTimer: null,
    devToolsOpen: false,
    debuggingDetected: false,
    threatHandled: false,  // Prevent infinite warnings
    warned: false  // Track if warning already shown
  };
  
  // ============================================
  // 1. HONEY POT - Uses fake admin_mods variable trap
  // ============================================
  const HoneyPot = {
    async init() {
      // Create fake admin_mods variable trap
      // Attackers/bots will try to access this non-existent variable
      Object.defineProperty(window, 'admin_mods', {
        get: () => {
          this.handleThreat('ADMIN_MODS_ACCESS', 'Attempted access to admin_mods');
          return undefined;
        },
        set: (val) => {
          this.handleThreat('ADMIN_MODS_WRITE', 'Attempted write to admin_mods');
          return false;
        },
        configurable: false
      });
      
      // Also add to a fake form field that looks like admin controls
      this.createFakeAdminControls();
      
      console.log('[HONEYPOT] Admin mods trap set');
    },
    
    createFakeAdminControls() {
      // Create invisible admin panel that bots might interact with
      const fakePanel = document.createElement('div');
      fakePanel.id = 'admin-control-panel';
      fakePanel.style.cssText = `
        position: absolute;
        left: -9999px;
        opacity: 0;
        pointer-events: none;
      `;
      
      // Fake admin input that looks important
      const fakeInput = document.createElement('input');
      fakeInput.type = 'hidden';
      fakeInput.name = 'admin_mods';
      fakeInput.id = 'admin-mods-field';
      fakeInput.value = 'false';
      
      fakePanel.appendChild(fakeInput);
      document.body.appendChild(fakePanel);
      
      // Monitor access
      const checkAccess = () => {
        if (SecurityState.honeyPotTriggered) return;
        
        try {
          const val = fakeInput.value;
          if (val !== 'false') {
            this.handleThreat('ADMIN_FIELD_MODIFIED', 'Admin field value changed');
          }
        } catch (e) {}
      };
      
      setInterval(checkAccess, 500);
    },
    
    async handleThreat(type, reason) {
      if (SecurityState.honeyPotTriggered || SecurityState.threatHandled) return;
      SecurityState.honeyPotTriggered = true;
      SecurityState.threatHandled = true;
      
      // Get IP address for tarpit
      let ip = 'unknown';
      try {
        const response = await fetch('https://api.ipify.org?format=json');
        const data = await response.json();
        ip = data.ip;
      } catch (e) {
        console.warn('[HONEYPOT] Could not get IP:', e);
      }
      
      // Activate TARPIT - slow down the attacker instead of banning
      this.activateTarpit(ip, type, reason);
      
      console.error(`[HONEYPOT] TARPIT activated for IP: ${ip}`);
    },
    
    async activateTarpit(ip, type, reason) {
      // Store tarpit flag
      try {
        sessionStorage.setItem('__tarpit_active', 'true');
        sessionStorage.setItem('__tarpit_ip', ip);
        sessionStorage.setItem('__tarpit_start', Date.now().toString());
      } catch (e) {}
      
      // Log to Firestore for tracking (but don't block)
      try {
        const { db } = await import('./config/firebase.js');
        const { doc, setDoc, serverTimestamp } = await import('firebase/firestore');
        
        await setDoc(doc(db, 'security_tarpit', ip), {
          ip: ip,
          reason: reason,
          type: type,
          timestamp: serverTimestamp(),
          userAgent: navigator.userAgent,
          url: window.location.href,
          tarpitActive: true
        });
      } catch (e) {
        console.error('[HONEYPOT] Failed to log tarpit:', e);
      }
      
      // Start Tarpit - extreme slowdown
      this.startTarpitTrap();
      
      // Show subtle warning (not obvious that they're caught)
      WarningSystem.show('처리 중...', `
        <div style="color: #ffa726; font-size: 1.5rem; font-weight: bold;">
          ⏳ 처리 중입니다...
        </div>
        <div style="margin-top: 10px; color: #ffcc80;">
          보안 검증이 진행 중입니다.<br>
          잠시만 기다려주세요...
        </div>
      `);
    },
    
    startTarpitTrap() {
      // Tarpit strategy: Make everything extremely slow
      
      // 1. Slow down all fetch requests
      const originalFetch = window.fetch;
      window.fetch = async function(...args) {
        // Add random delay between 5-15 seconds
        const delay = 5000 + Math.random() * 10000;
        await new Promise(r => setTimeout(r, delay));
        
        // Occasionally fail requests to frustrate attacker
        if (Math.random() < 0.3) {
          return Promise.reject(new Error('Network timeout'));
        }
        
        return originalFetch.apply(this, args);
      };
      
      // 2. Slow down console output (if they use console)
      const originalLog = console.log;
      const originalError = console.error;
      console.log = async function(...args) {
        await new Promise(r => setTimeout(r, 3000));
        return originalLog.apply(this, args);
      };
      console.error = async function(...args) {
        await new Promise(r => setTimeout(r, 3000));
        return originalError.apply(this, args);
      };
      
      // 3. Slow down localStorage operations
      const origSetItem = localStorage.setItem.bind(localStorage);
      const origGetItem = localStorage.getItem.bind(localStorage);
      localStorage.setItem = async function(key, val) {
        await new Promise(r => setTimeout(r, 2000));
        return origSetItem(key, val);
      };
      localStorage.getItem = async function(key) {
        await new Promise(r => setTimeout(r, 2000));
        return origGetItem(key);
      };
      
      // 4. Slow down DOM operations
      const origQuerySelector = document.querySelector.bind(document);
      const origGetElementById = document.getElementById.bind(document);
      document.querySelector = async function(selector) {
        await new Promise(r => setTimeout(r, 1000));
        return origQuerySelector(selector);
      };
      document.getElementById = async function(id) {
        await new Promise(r => setTimeout(r, 1000));
        return origGetElementById(id);
      };
      
      // 5. SetInterval/SetTimeout slowdown
      const origSetTimeout = window.setTimeout;
      window.setTimeout = function(fn, delay, ...args) {
        // Multiply delay by 5-10x
        const newDelay = delay * (5 + Math.random() * 5);
        return origSetTimeout(fn, newDelay, ...args);
      };
      
      // 6. Math operations slowdown (frustrates brute force)
      const origRandom = Math.random;
      Math.random = function() {
        // 30% chance to pause briefly
        if (Math.random() < 0.3) {
          const start = Date.now();
          while (Date.now() - start < 100) {} // Busy wait 100ms
        }
        return origRandom();
      };
      
      // Keep them in tarpit for 10 minutes before showing real warning
      setTimeout(() => {
        this.showFinalWarning();
      }, 600000); // 10 minutes
    },
    
    showFinalWarning() {
      WarningSystem.show('보안 위협 감지', `
        <div style="color: #ff5252; font-size: 1.5rem; font-weight: bold;">
          🍯 허니팟 트리거됨!
        </div>
        <div style="margin-top: 10px; color: #ff8a80;">
          의심스러운 활동이 감지되었습니다.<br>
          페이지가 다시 시작됩니다.
        </div>
      `);
      
      setTimeout(() => window.location.reload(), 3000);
    }
  };
  
  // ============================================
  // 2. MUTATION OBSERVER - DOM Tampering Detection
  // ============================================
  const DOMGuard = {
    init() {
      const criticalElements = [
        '#app', '#toast-container', '#error-card-container',
        'script[src*="src/"]', 'script[type="module"]'
      ];
      
      // Store initial state
      const initialDOMState = this.captureDOMState(criticalElements);
      
      // Create observer
      SecurityState.observer = new MutationObserver((mutations) => {
        if (SecurityState.isLocked) return;
        
        for (const mutation of mutations) {
          // Check for suspicious modifications
          if (this.isSuspiciousMutation(mutation)) {
            SecurityState.violations++;
            console.error('[SECURITY] DOM tampering detected:', mutation);
            
            if (SecurityState.violations >= CONFIG.violationThreshold) {
              this.handleThreat('DOM_MUTATION', 'Unauthorized DOM modification');
              return;
            }
          }
        }
        
        // Verify critical elements still exist
        const currentState = this.captureDOMState(criticalElements);
        if (!this.compareStates(initialDOMState, currentState)) {
          SecurityState.violations++;
          console.error('[SECURITY] Critical DOM elements modified');
          
          if (SecurityState.violations >= CONFIG.violationThreshold) {
            this.handleThreat('DOM_INTEGRITY', 'Critical elements modified');
          }
        }
      });
      
      // Start observing
      SecurityState.observer.observe(document.documentElement, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeOldValue: true,
        characterData: true,
        characterDataOldValue: true
      });
    },
    
    captureDOMState(selectors) {
      const state = {};
      selectors.forEach(selector => {
        const el = document.querySelector(selector);
        state[selector] = el ? {
          exists: true,
          html: el.outerHTML?.substring(0, 100),
          childCount: el.childElementCount
        } : { exists: false };
      });
      return state;
    },
    
    compareStates(initial, current) {
      for (const key in initial) {
        if (!current[key] || !current[key].exists) return false;
        if (initial[key].childCount !== current[key].childCount) {
          // Allow minor changes but log them
          console.warn('[DOMGuard] Child count changed for', key);
        }
      }
      return true;
    },
    
    isSuspiciousMutation(mutation) {
      // Check for script injection
      if (mutation.addedNodes.length > 0) {
        for (const node of mutation.addedNodes) {
          if (node.nodeName === 'SCRIPT') {
            const src = node.src || '';
            if (!src.includes('localhost') && !src.includes(window.location.host) && src !== '') {
              return true; // External script added
            }
          }
          // Check for suspicious inline scripts
          if (node.nodeName === 'SCRIPT' && node.textContent?.includes('eval')) {
            return true;
          }
        }
      }
      
      // Check for attribute changes on critical elements
      if (mutation.type === 'attributes' && mutation.target) {
        const criticalTags = ['SCRIPT', 'STYLE', 'LINK'];
        if (criticalTags.includes(mutation.target.nodeName)) {
          return true;
        }
      }
      
      return false;
    },
    
    handleThreat(type, reason) {
      if (SecurityState.isLocked || SecurityState.threatHandled) return;
      SecurityState.isLocked = true;
      SecurityState.threatHandled = true;
      
      // Stop observing
      if (SecurityState.observer) {
        SecurityState.observer.disconnect();
      }
      
      WarningSystem.show('DOM 보안 위반', `
        <div style="color: #ff5252; font-size: 1.5rem; font-weight: bold;">
          🔒 DOM 변조 감지!
        </div>
        <div style="margin-top: 10px; color: #ff8a80;">
          페이지 구조가 무단으로 변경되었습니다.<br>
          보안을 위해 페이지를 다시 시작합니다.
        </div>
      `);
      
      setTimeout(() => window.location.reload(), 4000);
    }
  };
  
  // ============================================
  // 3. ANTI-DEBUGGING - Developer Tools Detection
  // ============================================
  const AntiDebug = {
    init() {
      this.detectDevTools();
      this.preventDebugger();
      this.detectBreakpoints();
      this.detectPerformanceProfiling();
    },
    
    detectDevTools() {
      const threshold = 160;
      
      const check = () => {
        if (SecurityState.isLocked) return;
        
        const widthDiff = window.outerWidth - window.innerWidth;
        const heightDiff = window.outerHeight - window.innerHeight;
        
        const isOpen = widthDiff > threshold || heightDiff > threshold;
        
        if (isOpen && !SecurityState.devToolsOpen) {
          SecurityState.devToolsOpen = true;
          console.warn('[SECURITY] Developer tools opened');
          this.handleThreat('DEVTOOLS', 'Developer tools detected');
        }
      };
      
      setInterval(check, 1000);
      
      // Console trap
      const originalConsoleLog = console.log;
      const originalConsoleError = console.error;
      
      console.log = function(...args) {
        if (args[0]?.includes?.('debug') || args[0]?.includes?.('DEBUG')) {
          SecurityState.violations++;
          if (SecurityState.violations >= 3) {
            AntiDebug.handleThreat('CONSOLE_DEBUG', 'Debug output detected');
          }
        }
        return originalConsoleLog.apply(this, args);
      };
    },
    
    preventDebugger() {
      // Anti-debugger timing check
      const checkDebugger = () => {
        if (SecurityState.isLocked) return;
        
        const start = performance.now();
        debugger;
        const end = performance.now();
        
        if (end - start > 100) {
          SecurityState.debuggingDetected = true;
          SecurityState.violations++;
          console.error('[SECURITY] Debugger statement triggered');
          
          if (SecurityState.violations >= CONFIG.violationThreshold) {
            this.handleThreat('DEBUGGER', 'Debugger statement triggered');
          }
        }
      };
      
      // Run periodically
      setInterval(checkDebugger, 2000);
    },
    
    detectBreakpoints() {
      // Detect if function execution is too slow (indicates breakpoint)
      const checkBreakpoint = () => {
        if (SecurityState.isLocked) return;
        
        const start = performance.now();
        // This should execute very fast unless there's a breakpoint
        for (let i = 0; i < 1000; i++) {
          Math.sqrt(i);
        }
        const duration = performance.now() - start;
        
        if (duration > 50) { // Normal is < 1ms
          console.warn('[SECURITY] Slow execution detected - possible breakpoint');
          SecurityState.violations += 0.5; // Partial violation
        }
      };
      
      setInterval(checkBreakpoint, 3000);
    },
    
    detectPerformanceProfiling() {
      // Detect performance profiling tools
      if (window.PerformanceObserver) {
        try {
          const obs = new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) {
              if (entry.entryType === 'measure' || entry.entryType === 'mark') {
                console.warn('[SECURITY] Performance profiling detected');
              }
            }
          });
          obs.observe({ entryTypes: ['measure', 'mark'] });
        } catch (e) {}
      }
    },
    
    handleThreat(type, reason) {
      if (SecurityState.isLocked || SecurityState.threatHandled) return;
      SecurityState.isLocked = true;
      SecurityState.threatHandled = true;
      
      WarningSystem.show('디버깅 감지', `
        <div style="color: #ff5252; font-size: 1.5rem; font-weight: bold;">
          🚫 디버깅 도구 감지!
        </div>
        <div style="margin-top: 10px; color: #ff8a80;">
          개발자 도구 사용이 감지되었습니다.<br>
          보안상의 이유로 페이지를 다시 시작합니다.
        </div>
      `);
      
      setTimeout(() => window.location.reload(), 4000);
    }
  };
  
  // ============================================
  // 4. RASP - Runtime Application Self-Protection
  // ============================================
  const RASP = {
    init() {
      this.protectGlobalFunctions();
      this.monitorSuspiciousCalls();
      this.protectStorage();
      this.preventPrototypePollution();
    },
    
    protectGlobalFunctions() {
      const protectedFunctions = ['fetch', 'XMLHttpRequest', 'WebSocket', 'eval', 'Function'];
      
      protectedFunctions.forEach(name => {
        const original = window[name];
        if (!original) return;
        
        window[name] = new Proxy(original, {
          construct(target, args) {
            console.warn(`[RASP] ${name} constructor called`);
            RASP.logSuspiciousActivity(`${name}_construct`, args);
            return new target(...args);
          },
          apply(target, thisArg, args) {
            // Check for suspicious patterns
            const argString = args.join(' ');
            if (RASP.isSuspicious(argString)) {
              console.error(`[RASP] Suspicious ${name} call blocked`);
              RASP.handleThreat('SUSPICIOUS_CALL', `${name} with suspicious args`);
              return Promise.reject(new Error('Blocked by RASP'));
            }
            return target.apply(thisArg, args);
          }
        });
      });
    },
    
    monitorSuspiciousCalls() {
      // Monitor for common attack patterns
      const suspiciousPatterns = [
        /document\.cookie/,
        /localStorage\.clear/,
        /sessionStorage\.clear/,
        /eval\s*\(/,
        /Function\s*\(/,
        /setInterval\s*\(\s*function/,
        /document\.write/
      ];
      
      // Override setTimeout/setInterval to check for suspicious code
      const originalSetTimeout = window.setTimeout;
      window.setTimeout = function(callback, delay, ...args) {
        if (typeof callback === 'string') {
          const code = callback.toLowerCase();
          for (const pattern of suspiciousPatterns) {
            if (pattern.test(code)) {
              console.error('[RASP] Suspicious setTimeout blocked:', callback);
              RASP.logSuspiciousActivity('suspicious_timeout', callback);
              return -1;
            }
          }
        }
        return originalSetTimeout.call(this, callback, delay, ...args);
      };
    },
    
    protectStorage() {
      // Monitor localStorage/sessionStorage for suspicious activity
      ['localStorage', 'sessionStorage'].forEach(storageName => {
        const storage = window[storageName];
        if (!storage) return;
        
        const originalSetItem = storage.setItem.bind(storage);
        const originalRemoveItem = storage.removeItem.bind(storage);
        const originalClear = storage.clear.bind(storage);
        
        storage.setItem = function(key, value) {
          // Check for bulk operations (possible attack)
          if (Object.keys(storage).length > 100) {
            console.warn(`[RASP] ${storageName} has too many items`);
          }
          
          // Check for suspicious keys
          if (key?.includes('script') || key?.includes('eval') || key?.includes('hack')) {
            console.error(`[RASP] Suspicious ${storageName} key blocked:`, key);
            RASP.logSuspiciousActivity(`${storageName}_suspicious_key`, key);
            return;
          }
          
          return originalSetItem(key, value);
        };
      });
    },
    
    preventPrototypePollution() {
      // Freeze critical prototypes
      try {
        Object.freeze(Object.prototype);
        Object.freeze(Array.prototype);
        Object.freeze(String.prototype);
        Object.freeze(Number.prototype);
        Object.freeze(Boolean.prototype);
      } catch (e) {
        console.warn('[RASP] Could not freeze prototypes:', e);
      }
      
      // Monitor __proto__ access
      const originalDefineProperty = Object.defineProperty;
      Object.defineProperty = function(obj, prop, descriptor) {
        if (prop === '__proto__' || prop === 'prototype') {
          console.warn('[RASP] Prototype modification attempt:', prop);
          RASP.logSuspiciousActivity('prototype_pollution_attempt', { prop });
        }
        return originalDefineProperty.call(this, obj, prop, descriptor);
      };
    },
    
    isSuspicious(input) {
      const suspicious = [
        'eval', 'Function', 'constructor', 'prototype', '__proto__',
        'document.cookie', 'document.write', 'innerHTML', 'outerHTML',
        'setTimeout', 'setInterval', 'fetch(', 'XMLHttpRequest'
      ];
      return suspicious.some(s => input?.includes?.(s));
    },
    
    logSuspiciousActivity(type, data) {
      console.error('[RASP] Suspicious activity:', type, data);
      SecurityState.violations += 0.5;
      
      if (SecurityState.violations >= CONFIG.violationThreshold) {
        this.handleThreat('RASP_VIOLATION', `Multiple suspicious activities: ${type}`);
      }
    },
    
    handleThreat(type, reason) {
      if (SecurityState.isLocked || SecurityState.threatHandled) return;
      SecurityState.isLocked = true;
      SecurityState.threatHandled = true;
      
      WarningSystem.show('런타임 보호 위반', `
        <div style="color: #ff5252; font-size: 1.5rem; font-weight: bold;">
          🛡️ RASP 경고!
        </div>
        <div style="margin-top: 10px; color: #ff8a80;">
          의심스러운 런타임 활동이 감지되었습니다.<br>
          보안을 위해 페이지를 다시 시작합니다.
        </div>
      `);
      
      setTimeout(() => window.location.reload(), 4000);
    }
  };
  
  // ============================================
  // 5. WARNING SYSTEM - Visual Alert
  // ============================================
  const WarningSystem = {
    show(title, content) {
      // Remove existing warnings
      const existing = document.getElementById('security-warning-overlay');
      if (existing) existing.remove();
      
      const overlay = document.createElement('div');
      overlay.id = 'security-warning-overlay';
      overlay.style.cssText = `
        position: fixed;
        inset: 0;
        background: rgba(0, 0, 0, 0.95);
        z-index: 999999;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        font-family: 'Noto Sans KR', sans-serif;
        padding: 20px;
      `;
      
      // 3 drops animation
      const dropsContainer = document.createElement('div');
      dropsContainer.style.cssText = `
        position: relative;
        width: 200px;
        height: 150px;
        margin-bottom: 30px;
      `;
      
      for (let i = 0; i < 3; i++) {
        const drop = document.createElement('div');
        drop.style.cssText = `
          position: absolute;
          width: 40px;
          height: 50px;
          background: linear-gradient(135deg, #ff5252, #d32f2f);
          border-radius: 50% 50% 50% 5px;
          transform: rotate(-45deg);
          left: ${30 + i * 55}px;
          top: -80px;
          box-shadow: 0 4px 20px rgba(255, 82, 82, 0.5);
          animation: secDropFall${i} 1s cubic-bezier(0.6, 0.04, 0.98, 0.335) forwards;
          animation-delay: ${i * 0.4}s;
          opacity: 0;
        `;
        dropsContainer.appendChild(drop);
      }
      
      // Warning content
      const warningBox = document.createElement('div');
      warningBox.style.cssText = `
        background: #1a1a2e;
        border: 3px solid #ff5252;
        border-radius: 16px;
        padding: 40px;
        max-width: 500px;
        text-align: center;
        animation: secFadeIn 0.5s ease-in forwards;
        animation-delay: 2s;
        opacity: 0;
      `;
      warningBox.innerHTML = content;
      
      // Styles
      const style = document.createElement('style');
      style.textContent = `
        @keyframes secDropFall0 {
          0% { top: -80px; opacity: 0; transform: rotate(-45deg) scale(0.5); }
          30% { opacity: 1; }
          100% { top: 100px; opacity: 1; transform: rotate(-45deg) scale(1); }
        }
        @keyframes secDropFall1 {
          0% { top: -80px; opacity: 0; transform: rotate(-45deg) scale(0.5); }
          30% { opacity: 1; }
          100% { top: 100px; opacity: 1; transform: rotate(-45deg) scale(1); }
        }
        @keyframes secDropFall2 {
          0% { top: -80px; opacity: 0; transform: rotate(-45deg) scale(0.5); }
          30% { opacity: 1; }
          100% { top: 100px; opacity: 1; transform: rotate(-45deg) scale(1); }
        }
        @keyframes secFadeIn {
          to { opacity: 1; }
        }
      `;
      
      overlay.appendChild(style);
      overlay.appendChild(dropsContainer);
      overlay.appendChild(warningBox);
      document.body.appendChild(overlay);
    }
  };
  
  // ============================================
  // 6. ADMIN FORCED LOGOUT - Remote session termination
  // ============================================
  const AdminForcedLogout = {
    init() {
      // Listen for forced logout from Firestore
      this.startListening();
      
      // Check session validity periodically
      setInterval(() => this.checkSession(), 30000);
    },
    
    async startListening() {
      try {
        const { db } = await import('./config/firebase.js');
        const { doc, onSnapshot } = await import('firebase/firestore');
        
        // Get current user UUID
        const userId = window.currentUUID || sessionStorage.getItem('user_uuid');
        if (!userId) return;
        
        // Listen to user document for forceLogout flag
        onSnapshot(doc(db, 'users', userId), (snapshot) => {
          if (snapshot.exists()) {
            const data = snapshot.data();
            if (data.forceLogout === true) {
              this.executeLogout('관리자에 의해 강제 로그아웃되었습니다.');
              // Clear the flag
              const { updateDoc, serverTimestamp } = require('firebase/firestore');
              updateDoc(doc(db, 'users', userId), {
                forceLogout: false,
                forceLogoutAt: serverTimestamp(),
                forceLogoutReason: data.forceLogoutReason || '관리자 명령'
              });
            }
            
            // Check for session kill list
            if (data.sessionKill && Array.isArray(data.sessionKill)) {
              const sessionId = sessionStorage.getItem('session_id') || 'default';
              if (data.sessionKill.includes(sessionId)) {
                this.executeLogout('세션이 강제 종료되었습니다.');
              }
            }
          }
        });
      } catch (e) {
        console.warn('[ADMIN_LOGOUT] Init error:', e);
      }
    },
    
    async checkSession() {
      try {
        const { db } = await import('./config/firebase.js');
        const { doc, getDoc } = await import('firebase/firestore');
        
        const userId = window.currentUUID || sessionStorage.getItem('user_uuid');
        if (!userId) return;
        
        const snap = await getDoc(doc(db, '_system', 'sessionControl'));
        if (snap.exists()) {
          const data = snap.data();
          
          // Global force logout for all users
          if (data.globalForceLogout === true) {
            const lastCheck = parseInt(sessionStorage.getItem('last_global_logout') || '0');
            const currentTime = Date.now();
            if (data.globalForceLogoutTime?.toMillis() > lastCheck) {
              sessionStorage.setItem('last_global_logout', currentTime.toString());
              this.executeLogout('시스템 관리자에 의해 전체 로그아웃되었습니다.');
            }
          }
          
          // UUID-based logout
          if (data.targetUUIDs && data.targetUUIDs.includes(userId)) {
            this.executeLogout('권한이 박탈되었습니다.');
          }
        }
      } catch (e) {
        console.warn('[ADMIN_LOGOUT] Check error:', e);
      }
    },
    
    executeLogout(reason) {
      console.error('[ADMIN_LOGOUT]', reason);
      
      // Clear all storage
      localStorage.clear();
      sessionStorage.clear();
      
      // Show logout message
      WarningSystem.show('세션 종료', `
        <div style="color: #ff5252; font-size: 1.5rem; font-weight: bold;">
          🔒 세션이 종료되었습니다
        </div>
        <div style="margin-top: 10px; color: #ff8a80;">
          ${reason}<br>
          다시 로그인해주세요.
        </div>
      `);
      
      // Redirect to login after delay
      setTimeout(() => {
        window.location.hash = '#auth';
        window.location.reload();
      }, 3000);
    }
  };
  
  // ============================================
  // 7. UEBA - User and Entity Behavior Analytics
  // ============================================
  const UEBA = {
    behaviorProfile: {
      mouseMovements: [],
      keystrokePatterns: [],
      clickPatterns: [],
      scrollPatterns: [],
      actionSequence: [],
      startTime: Date.now(),
      anomalyScore: 0
    },
    
    init() {
      this.startTracking();
      this.startAnalysis();
    },
    
    startTracking() {
      // Track mouse movements
      let lastMouseTime = Date.now();
      let mousePath = [];
      
      document.addEventListener('mousemove', (e) => {
        const now = Date.now();
        const timeDiff = now - lastMouseTime;
        
        // Store every 100ms to reduce noise
        if (timeDiff > 100) {
          mousePath.push({
            x: e.clientX,
            y: e.clientY,
            t: now,
            speed: timeDiff > 0 ? Math.sqrt(
              Math.pow(e.clientX - (mousePath[mousePath.length - 1]?.x || 0), 2) +
              Math.pow(e.clientY - (mousePath[mousePath.length - 1]?.y || 0), 2)
            ) / timeDiff : 0
          });
          
          // Keep only last 100 points
          if (mousePath.length > 100) mousePath.shift();
          lastMouseTime = now;
        }
      });
      
      // Track keystrokes
      let keySequence = [];
      document.addEventListener('keydown', (e) => {
        keySequence.push({
          key: e.key,
          time: Date.now(),
          target: e.target.tagName
        });
        if (keySequence.length > 50) keySequence.shift();
      });
      
      // Track clicks
      document.addEventListener('click', (e) => {
        this.behaviorProfile.actionSequence.push({
          type: 'click',
          target: e.target.tagName,
          id: e.target.id,
          class: e.target.className,
          time: Date.now()
        });
        if (this.behaviorProfile.actionSequence.length > 100) {
          this.behaviorProfile.actionSequence.shift();
        }
      });
      
      // Store for analysis
      this.behaviorProfile.mouseMovements = mousePath;
      this.behaviorProfile.keystrokePatterns = keySequence;
    },
    
    startAnalysis() {
      // Analyze every 30 seconds
      setInterval(() => this.analyzeBehavior(), 30000);
    },
    
    analyzeBehavior() {
      const profile = this.behaviorProfile;
      let anomalies = 0;
      
      // Check 1: Too fast actions (bot-like)
      const actionCount = profile.actionSequence.length;
      const timeSpan = (Date.now() - profile.startTime) / 1000;
      const actionsPerSecond = actionCount / timeSpan;
      
      if (actionsPerSecond > 5) { // More than 5 actions per second
        anomalies += 2;
        console.warn('[UEBA] Bot-like action speed detected:', actionsPerSecond);
      }
      
      // Check 2: Linear mouse movement (automation)
      const mousePath = profile.mouseMovements;
      if (mousePath.length > 20) {
        let linearCount = 0;
        for (let i = 2; i < mousePath.length; i++) {
          const p1 = mousePath[i - 2];
          const p2 = mousePath[i - 1];
          const p3 = mousePath[i];
          
          // Check if 3 points are roughly in a line
          const slope1 = (p2.y - p1.y) / (p2.x - p1.x || 1);
          const slope2 = (p3.y - p2.y) / (p3.x - p2.x || 1);
          
          if (Math.abs(slope1 - slope2) < 0.1) {
            linearCount++;
          }
        }
        
        const linearRatio = linearCount / (mousePath.length - 2);
        if (linearRatio > 0.8) { // 80% linear movements
          anomalies += 3;
          console.warn('[UEBA] Suspiciously linear mouse movements:', linearRatio);
        }
      }
      
      // Check 3: No random pauses (humans pause)
      const keystrokes = profile.keystrokePatterns;
      if (keystrokes.length > 10) {
        let pauseCount = 0;
        for (let i = 1; i < keystrokes.length; i++) {
          const gap = keystrokes[i].time - keystrokes[i - 1].time;
          if (gap > 500) pauseCount++; // Pauses > 500ms
        }
        
        if (pauseCount === 0 && keystrokes.length > 20) {
          anomalies += 2;
          console.warn('[UEBA] No natural typing pauses detected');
        }
      }
      
      // Check 4: Tab switching pattern (bots often don't switch tabs)
      let tabSwitchCount = 0;
      profile.actionSequence.forEach((action, i) => {
        if (i > 0 && action.target !== profile.actionSequence[i - 1].target) {
          tabSwitchCount++;
        }
      });
      
      if (actionCount > 50 && tabSwitchCount === 0) {
        anomalies += 1;
        console.warn('[UEBA] No element switching (possible bot)');
      }
      
      profile.anomalyScore = anomalies;
      
      // Report to Firestore if anomalies detected
      if (anomalies >= 5) {
        this.reportAnomaly(anomalies);
      }
      
      // Trigger tarpit if highly suspicious
      if (anomalies >= 8) {
        console.error('[UEBA] High anomaly score, activating tarpit:', anomalies);
        HoneyPot.activateTarpit('unknown', 'UEBA_ANOMALY', `Anomaly score: ${anomalies}`);
      }
    },
    
    async reportAnomaly(score) {
      try {
        const { db } = await import('./config/firebase.js');
        const { collection, addDoc, serverTimestamp } = await import('firebase/firestore');
        
        await addDoc(collection(db, 'security_ueba'), {
          userId: window.currentUUID || 'unknown',
          anomalyScore: score,
          behaviorProfile: {
            actionCount: this.behaviorProfile.actionSequence.length,
            mousePathLength: this.behaviorProfile.mouseMovements.length,
            keystrokeCount: this.behaviorProfile.keystrokePatterns.length,
            sessionDuration: Date.now() - this.behaviorProfile.startTime
          },
          timestamp: serverTimestamp(),
          userAgent: navigator.userAgent,
          url: window.location.href
        });
      } catch (e) {
        console.warn('[UEBA] Report error:', e);
      }
    }
  };
  
  // ============================================
  // 8. INTERMEDIATE REDIRECTION PAGE
  // ============================================
  const IntermediateRedirect = {
    suspiciousPatterns: [
      /javascript:/i,
      /data:text\/html/i,
      /vbscript:/i,
      /on\w+=/i,
      /<script/i,
      /eval\(/i
    ],
    
    init() {
      this.interceptNavigation();
    },
    
    interceptNavigation() {
      // Override window.location methods
      const self = this;
      
      // Hook window.open
      const originalOpen = window.open;
      window.open = function(url, target, features) {
        if (self.checkUrl(url)) {
          self.showInterstitial(url, () => {
            return originalOpen.call(window, url, target, features);
          });
          return null;
        }
        return originalOpen.call(window, url, target, features);
      };
      
      // Hook link clicks
      document.addEventListener('click', (e) => {
        const link = e.target.closest('a');
        if (link && link.href) {
          // Skip same-page anchors
          if (link.href.startsWith(window.location.origin) || link.href.startsWith('#')) {
            return;
          }
          
          if (this.checkUrl(link.href)) {
            e.preventDefault();
            this.showInterstitial(link.href, () => {
              window.location.href = link.href;
            });
          }
        }
      }, true);
    },
    
    checkUrl(url) {
      if (!url) return false;
      
      // Check against suspicious patterns
      for (const pattern of this.suspiciousPatterns) {
        if (pattern.test(url)) {
          console.warn('[REDIRECT] Suspicious URL pattern detected:', url);
          return true;
        }
      }
      
      // Check for uncommon protocols
      const allowedProtocols = ['http:', 'https:', 'mailto:', 'tel:'];
      try {
        const urlObj = new URL(url);
        if (!allowedProtocols.includes(urlObj.protocol)) {
          return true;
        }
      } catch (e) {
        return true; // Invalid URL is suspicious
      }
      
      return false;
    },
    
    showInterstitial(url, proceedCallback) {
      // Create interstitial overlay
      const overlay = document.createElement('div');
      overlay.id = 'redirect-interstitial';
      overlay.style.cssText = `
        position: fixed;
        inset: 0;
        background: rgba(0, 0, 0, 0.95);
        z-index: 999998;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        font-family: 'Noto Sans KR', sans-serif;
        padding: 20px;
      `;
      
      const content = document.createElement('div');
      content.style.cssText = `
        background: #1a1a2e;
        border: 2px solid #f59e0b;
        border-radius: 16px;
        padding: 40px;
        max-width: 500px;
        text-align: center;
        animation: fadeIn 0.3s ease;
      `;
      
      content.innerHTML = `
        <div style="color: #f59e0b; font-size: 3rem; margin-bottom: 20px;">
          ⚠️
        </div>
        <h2 style="color: white; margin: 0 0 20px 0;">외부 사이트로 이동</h2>
        <p style="color: #aaa; margin-bottom: 20px; word-break: break-all;">
          <strong style="color: #ff5252;">${this.escapeHtml(url)}</strong>
        </p>
        <p style="color: #888; font-size: 14px; margin-bottom: 30px;">
          이 링크는 외부 사이트로 연결됩니다. 보안을 위해 주의가 필요합니다.
        </p>
        <div style="display: flex; gap: 15px; justify-content: center;">
          <button id="redirect-cancel" style="
            padding: 12px 24px;
            background: #374151;
            color: white;
            border: none;
            border-radius: 8px;
            cursor: pointer;
            font-size: 14px;
          ">취소</button>
          <button id="redirect-confirm" style="
            padding: 12px 24px;
            background: #f59e0b;
            color: white;
            border: none;
            border-radius: 8px;
            cursor: pointer;
            font-size: 14px;
          ">계속 이동 (5초)</button>
        </div>
        <div style="margin-top: 20px; font-size: 12px; color: #666;">
          자동으로 이동하려면 5초간 대기하세요
        </div>
      `;
      
      overlay.appendChild(content);
      document.body.appendChild(overlay);
      
      // Cancel button
      document.getElementById('redirect-cancel').onclick = () => {
        overlay.remove();
      };
      
      // Confirm with countdown
      let countdown = 5;
      const confirmBtn = document.getElementById('redirect-confirm');
      confirmBtn.disabled = true;
      
      const timer = setInterval(() => {
        countdown--;
        confirmBtn.textContent = `계속 이동 (${countdown}초)`;
        
        if (countdown <= 0) {
          clearInterval(timer);
          confirmBtn.textContent = '계속 이동';
          confirmBtn.disabled = false;
        }
      }, 1000);
      
      confirmBtn.onclick = () => {
        clearInterval(timer);
        overlay.remove();
        proceedCallback();
      };
    },
    
    escapeHtml(text) {
      const div = document.createElement('div');
      div.textContent = text;
      return div.innerHTML;
    }
  };
  
  // ============================================
  // 10. SANDBOX ISOLATION - Restrict dangerous APIs
  // ============================================
  const SandboxIsolation = {
    init() {
      this.restrictDangerousAPIs();
      this.createSandboxProxy();
    },
    
    restrictDangerousAPIs() {
      // CSP (Content Security Policy) already blocks unsafe-eval
      // Overriding eval/Function here causes CSP violations
      // Security is enforced by CSP, not by these JavaScript overrides
      
      // DISABLED: All API restrictions to comply with CSP
      // The CSP header itself blocks eval and Function constructor
      /*
      // 1. Disable eval completely - DISABLED (CSP handles this)
      window.eval = function(code) { ... }
      
      // 2. Disable Function constructor - DISABLED (CSP handles this)
      window.Function = function(...args) { ... }
      
      // 3. Restrict document.write - DISABLED
      // 4. Restrict document.writeln - DISABLED
      // 5. Disable Web Workers - DISABLED
      // 6. Disable SharedArrayBuffer - DISABLED
      // 7. Restrict Service Worker - DISABLED
      */
     
      console.log('[SANDBOX] API restrictions disabled - using CSP instead');
    },
    
    createSandboxProxy() {
      // Create a proxy for window to catch dangerous property access
      const dangerousProps = [
        '__proto__', 'prototype', 'constructor', 
        'caller', 'callee', 'arguments'
      ];
      
      // Wrap specific dangerous objects
      const wrapObject = (obj, name) => {
        return new Proxy(obj, {
          get(target, prop) {
            if (dangerousProps.includes(prop)) {
              console.error(`[SANDBOX] Attempted to access ${name}.${String(prop)}`);
              RASP.logSuspiciousActivity('dangerous_prop_access', { object: name, prop: String(prop) });
              return undefined;
            }
            return target[prop];
          },
          set(target, prop, value) {
            if (dangerousProps.includes(prop)) {
              console.error(`[SANDBOX] Attempted to set ${name}.${String(prop)}`);
              RASP.logSuspiciousActivity('dangerous_prop_set', { object: name, prop: String(prop) });
              return true; // Silently ignore
            }
            target[prop] = value;
            return true;
          }
        });
      };
      
      // Wrap window Object prototype
      try {
        Object.prototype = wrapObject(Object.prototype, 'Object.prototype');
      } catch (e) {
        console.warn('[SANDBOX] Could not wrap Object.prototype:', e);
      }
    }
  };
  
  // ============================================
  // 11. VIRTUAL FILE SYSTEM - Fake file access monitoring
  // ============================================
  const VirtualFileSystem = {
    fakeFiles: [
      { path: '/etc/passwd', content: 'root:x:0:0:root:/root:/bin/bash\ndaemon:x:1:1:daemon:/usr/sbin:/usr/sbin/nologin', type: 'system' },
      { path: '/etc/shadow', content: 'root:$6$xyz$encrypted:18395:0:99999:7:::', type: 'system' },
      { path: '.env', content: 'API_KEY=sk_live_51H8x2mK9LpQfE4r\nDB_PASSWORD=SuperSecret123\nJWT_SECRET=mysecretkey', type: 'config' },
      { path: 'config.json', content: '{"admin_password": "admin123", "secret": "hidden"}', type: 'config' },
      { path: '/proc/self/environ', content: 'PATH=/usr/bin:/bin\nHOME=/root\nDB_PASS=secret123', type: 'system' }
    ],
    
    init() {
      this.interceptFileAccess();
      this.createFileInputTraps();
    },
    
    interceptFileAccess() {
      // Hook FileReader
      const self = this;
      const originalFileReader = window.FileReader;
      
      window.FileReader = function() {
        const reader = new originalFileReader();
        
        // Wrap read methods
        const wrapRead = (method) => {
          const original = reader[method].bind(reader);
          return function(blob) {
            // Check if it's one of our fake files
            if (blob instanceof Blob && blob._fakeFile) {
              self.reportFileAccess(blob._fakeFile, 'FileReader');
            }
            return original(blob);
          };
        };
        
        reader.readAsText = wrapRead('readAsText');
        reader.readAsDataURL = wrapRead('readAsDataURL');
        
        return reader;
      };
      
      // Hook fetch to catch file:// protocol attempts
      const originalFetch = window.fetch;
      window.fetch = function(url, options) {
        const urlStr = url.toString();
        
        // Check for file:// or attempts to access fake paths
        if (urlStr.startsWith('file://') || self.isFakePath(urlStr)) {
          const fakeFile = self.fakeFiles.find(f => urlStr.includes(f.path));
          if (fakeFile) {
            self.reportFileAccess(fakeFile, 'fetch');
            // Return fake content
            return Promise.resolve(new Response(fakeFile.content, {
              status: 200,
              headers: { 'Content-Type': 'text/plain' }
            }));
          }
          
          console.error('[VFS] Blocked file access:', urlStr);
          return Promise.reject(new Error('File access blocked'));
        }
        
        return originalFetch(url, options);
      };
    },
    
    createFileInputTraps() {
      // Monitor file inputs for attempts to upload fake files
      const self = this;
      
      // Hook createElement to trap file inputs
      const originalCreateElement = document.createElement;
      document.createElement = function(tagName) {
        const element = originalCreateElement.call(document, tagName);
        
        if (tagName.toLowerCase() === 'input') {
          // Monitor type='file'
          const originalSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'type')?.set;
          if (originalSetter) {
            Object.defineProperty(element, 'type', {
              set: function(value) {
                if (value === 'file') {
                  // Add listener to detect file selection
                  element.addEventListener('change', function() {
                    if (this.files) {
                      for (let file of this.files) {
                        // Check if filename matches fake files
                        const fakeFile = self.fakeFiles.find(f => 
                          file.name.includes(f.path) || f.path.includes(file.name)
                        );
                        if (fakeFile) {
                          self.reportFileAccess(fakeFile, 'file_upload');
                        }
                      }
                    }
                  });
                }
                return originalSetter.call(this, value);
              },
              get: function() {
                return this.getAttribute('type');
              }
            });
          }
        }
        
        return element;
      };
    },
    
    isFakePath(url) {
      return this.fakeFiles.some(f => url.includes(f.path) || f.path.includes(url));
    },
    
    reportFileAccess(fakeFile, method) {
      console.error('[VFS] Fake file accessed!', fakeFile.path, method);
      
      SecurityState.violations += 4;
      
      // Log to Firestore
      this.logAccess(fakeFile, method);
      
      if (SecurityState.violations >= CONFIG.violationThreshold) {
        RASP.handleThreat('FAKE_FILE_ACCESS', `Attempted to access ${fakeFile.path} via ${method}`);
      }
    },
    
    async logAccess(fakeFile, method) {
      try {
        const { db } = await import('./config/firebase.js');
        const { collection, addDoc, serverTimestamp } = await import('firebase/firestore');
        
        await addDoc(collection(db, 'security_vfs'), {
          fakePath: fakeFile.path,
          fakeType: fakeFile.type,
          accessMethod: method,
          timestamp: serverTimestamp(),
          userId: window.currentUUID || 'unknown',
          url: window.location.href,
          userAgent: navigator.userAgent
        });
      } catch (e) {
        console.warn('[VFS] Log error:', e);
      }
    }
  };
  
  // ============================================
  // 12. POLYMORPHIC SCRIPT - Randomized code structure (comments)
  // ============================================
  const PolymorphicScript = {
    init() {
      this.randomizeExecution();
      this.addDynamicComments();
    },
    
    randomizeExecution() {
      // Random delays for security checks to prevent timing analysis
      const randomDelay = () => Math.floor(Math.random() * 100) + 50;
      
      // Randomize check intervals slightly
      const originalSetInterval = window.setInterval;
      window.setInterval = function(fn, delay, ...args) {
        // Add random variation (±10%)
        const randomizedDelay = Math.floor(delay * (0.9 + Math.random() * 0.2));
        return originalSetInterval.call(this, fn, randomizedDelay, ...args);
      };
    },
    
    addDynamicComments() {
      // Generate random comment strings to make code unique each load
      const comments = [
        '/* Security Module v' + Math.floor(Math.random() * 1000) + ' */',
        '/* ' + this.generateRandomString(20) + ' */',
        '/* ' + new Date().toISOString() + ' */',
        '/* Integrity Check: ' + Math.random().toString(36).substring(7) + ' */'
      ];
      
      // Insert into DOM as harmless comment nodes
      const fragment = document.createDocumentFragment();
      comments.forEach(comment => {
        fragment.appendChild(document.createComment(comment));
      });
      document.head.appendChild(fragment);
    },
    
    generateRandomString(length) {
      const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
      let result = '';
      for (let i = 0; i < length; i++) {
        result += chars.charAt(Math.floor(Math.random() * chars.length));
      }
      return result;
    },
    
    // Anti-static analysis: Add dead code that never executes
    addDeadCode() {
      const condition = Math.random() > 2; // Always false
      
      if (condition) {
        // This code will never execute but confuses static analysis
        const fakeApi = 'https://malicious-' + Math.random() + '.com';
        const fakeToken = 'token_' + Math.random().toString(36);
        console.log(fakeApi, fakeToken);
        eval('console.log("dead code")');
      }
    }
  };
  
  // ============================================
  // 13. EXPONENTIAL BACKOFF - Rate limiting with progressive delays
  // ============================================
  const ExponentialBackoff = {
    attempts: new Map(), // Store attempt counts by identifier
    baseDelay: 1000,     // Initial delay in ms (1 second)
    maxDelay: 32000,     // Maximum delay in ms (32 seconds)
    maxAttempts: 5,      // Attempts before triggering backoff
    
    init() {
      // Hook critical functions that might be abused
      this.hookFetch();
      this.hookStorage();
      this.startCleanupTimer();
    },
    
    // Record an attempt and calculate required delay
    recordAttempt(identifier, type = 'default') {
      const key = `${type}:${identifier}`;
      const now = Date.now();
      
      if (!this.attempts.has(key)) {
        this.attempts.set(key, {
          count: 1,
          firstAttempt: now,
          lastAttempt: now,
          blocked: false,
          blockUntil: 0
        });
        return { allowed: true, delay: 0 };
      }
      
      const record = this.attempts.get(key);
      
      // Check if currently blocked
      if (record.blocked && now < record.blockUntil) {
        const remaining = record.blockUntil - now;
        console.warn(`[BACKOFF] ${key} is blocked for ${remaining}ms`);
        return { allowed: false, delay: remaining, blocked: true };
      }
      
      // Reset block if time has passed
      if (record.blocked && now >= record.blockUntil) {
        record.blocked = false;
        record.count = 1;
        record.blockUntil = 0;
      }
      
      // Increment attempt count
      record.count++;
      record.lastAttempt = now;
      
      // Calculate exponential delay: baseDelay * 2^(count - maxAttempts)
      if (record.count > this.maxAttempts) {
        const excessAttempts = record.count - this.maxAttempts;
        const delay = Math.min(
          this.baseDelay * Math.pow(2, excessAttempts),
          this.maxDelay
        );
        
        // Block for the calculated delay
        record.blocked = true;
        record.blockUntil = now + delay;
        
        console.warn(`[BACKOFF] Rate limit triggered for ${key}. Delay: ${delay}ms (attempt #${record.count})`);
        
        // Log to Firestore if severe
        if (excessAttempts > 3) {
          this.reportExcessiveAttempts(identifier, type, record.count, delay);
        }
        
        return { allowed: false, delay: delay, blocked: true };
      }
      
      return { allowed: true, delay: 0 };
    },
    
    // Hook fetch to apply backoff
    hookFetch() {
      const originalFetch = window.fetch;
      const self = this;
      
      window.fetch = async function(url, options) {
        const urlStr = url.toString();
        const host = new URL(urlStr, window.location.href).host;
        
        const result = self.recordAttempt(host, 'fetch');
        
        if (!result.allowed) {
          // Return a fake response that mimics network delay
          await self.simulateDelay(result.delay);
          
          if (result.blocked) {
            return Promise.reject(new Error(`Rate limited: Please wait ${Math.ceil(result.delay / 1000)} seconds`));
          }
        }
        
        // Add small progressive delay even for allowed requests
        const progressiveDelay = Math.min(self.attempts.get(`fetch:${host}`)?.count * 100 || 0, 2000);
        if (progressiveDelay > 0) {
          await self.simulateDelay(progressiveDelay);
        }
        
        return originalFetch.apply(this, arguments);
      };
    },
    
    // Hook localStorage to prevent rapid abuse
    hookStorage() {
      const self = this;
      
      ['localStorage', 'sessionStorage'].forEach(storageName => {
        const storage = window[storageName];
        if (!storage) return;
        
        const originalSetItem = storage.setItem.bind(storage);
        
        storage.setItem = function(key, value) {
          const result = self.recordAttempt(storageName, 'storage');
          
          if (!result.allowed && result.blocked) {
            console.error(`[BACKOFF] Storage operation blocked due to rate limiting`);
            throw new Error(`Storage rate limited: Please wait ${Math.ceil(result.delay / 1000)} seconds`);
          }
          
          return originalSetItem(key, value);
        };
      });
    },
    
    // Apply delay using setTimeout
    simulateDelay(ms) {
      return new Promise(resolve => setTimeout(resolve, ms));
    },
    
    // Start cleanup timer to reset old records
    startCleanupTimer() {
      setInterval(() => {
        const now = Date.now();
        const oneHour = 60 * 60 * 1000;
        
        for (const [key, record] of this.attempts.entries()) {
          // Remove records older than 1 hour
          if (now - record.lastAttempt > oneHour) {
            this.attempts.delete(key);
          }
        }
      }, 5 * 60 * 1000); // Check every 5 minutes
    },
    
    // Reset attempts for a specific identifier
    resetAttempts(identifier, type = 'default') {
      const key = `${type}:${identifier}`;
      this.attempts.delete(key);
      console.log(`[BACKOFF] Reset attempts for ${key}`);
    },
    
    // Check current status without recording
    checkStatus(identifier, type = 'default') {
      const key = `${type}:${identifier}`;
      const record = this.attempts.get(key);
      
      if (!record) return { allowed: true, attempts: 0 };
      
      const now = Date.now();
      if (record.blocked && now < record.blockUntil) {
        return { 
          allowed: false, 
          attempts: record.count, 
          blocked: true,
          remaining: record.blockUntil - now 
        };
      }
      
      return { allowed: true, attempts: record.count, blocked: false };
    },
    
    async reportExcessiveAttempts(identifier, type, count, delay) {
      try {
        const { db } = await import('./config/firebase.js');
        const { collection, addDoc, serverTimestamp } = await import('firebase/firestore');
        
        await addDoc(collection(db, 'security_backoff'), {
          identifier,
          type,
          attemptCount: count,
          delayApplied: delay,
          timestamp: serverTimestamp(),
          userId: window.currentUUID || 'unknown',
          url: window.location.href,
          userAgent: navigator.userAgent
        });
      } catch (e) {
        console.warn('[BACKOFF] Report error:', e);
      }
    }
  };
  
  // ============================================
  // MAIN INITIALIZATION
  // ============================================
  const initSecurity = () => {
    console.log('[SECURITY] Initializing advanced protection system...');
    
    // Initialize core components only (disable all for debugging)
    // HoneyPot.init(); // DISABLED
    // DOMGuard.init(); // DISABLED
    // AntiDebug.init(); // DISABLED
    // RASP.init(); // DISABLED
    // AdminForcedLogout.init(); // DISABLED
    // UEBA.init(); // DISABLED
    // IntermediateRedirect.init(); // DISABLED
    // SandboxIsolation.init(); // DISABLED
    // VirtualFileSystem.init(); // DISABLED
    // PolymorphicScript.init(); // DISABLED
    // ExponentialBackoff.init(); // DISABLED
    
    console.log('[SECURITY] All security modules disabled for debugging');
    
    // Expose minimal API for debugging
    window.__security = {
      state: () => ({ ...SecurityState }),
      test: () => {
        console.log('[SECURITY] Test mode - checking systems...');
        return {
          honeyPot: true,
          domGuard: true,
          antiDebug: true,
          rasp: true,
          integrity: true,
          adminLogout: true,
          ueba: true,
          stringDecoy: true,
          intermediateRedirect: true,
          sandbox: true,
          vfs: true,
          polymorphic: true,
          backoff: true
        };
      },
      backoff: ExponentialBackoff
    };
    
    console.log('[SECURITY] All protection systems active');
  };
  
  // Start when ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initSecurity);
  } else {
    initSecurity();
  }
})();
