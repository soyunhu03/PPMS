import { auth, db } from './config/firebase.js';
import { onAuthStateChanged, setPersistence, browserLocalPersistence, signOut } from 'firebase/auth';
import { doc, getDoc, updateDoc, Timestamp, serverTimestamp } from 'firebase/firestore';
import { appendTerminal, finishLog, updateProgressLog, showErrorCard, escapeHtml } from './utils/logger.js';
import { setupModalClosers, openModal, closeModal } from './utils/dom.js';
import { customConfirm, customPrompt } from './utils/dialog.js';
import { initGeoBlocking } from './utils/geoBlock.js';
import { checkSystemStatus, renderMaintenancePage, checkIPCountry } from './utils/statusMonitor.js';
import { initUrlProtection } from './utils/urlProtection.js';
import { initDevToolsBlocker } from './utils/devToolsBlocker.js';
import { initHoneypot } from './utils/honeypot.js';
import { initForcedLogout } from './utils/forcedLogout.js';
import { initNetworkMonitoring, generateFingerprint } from './utils/ipFingerprinting.js';
import { initAccountSharingDetection } from './utils/accountSharingDetection.js';
import { initAntiDebugging } from './utils/antiDebugging.js';
import { initMalwareDetection } from './utils/malwareDetection.js';

import { renderAuth, initAuth } from './pages/auth.js';
import { renderHome, initHome } from './pages/home.js';
import { renderPropDetail, initPropDetail } from './pages/propDetail.js';
import { renderAdmin, initAdmin } from './pages/admin.js';
import { renderBlocked, initBlocked } from './pages/blocked.js';
import { renderSidebar, initSidebar } from './components/sidebar.js';
import { renderRegister, initRegister } from './features/register.js';
import { renderEdit, initEdit } from './features/edit.js';
import { renderProfile, initProfile } from './features/profile.js';
import { renderNotifications, initNotifications } from './features/notifications.js';
import { renderProfileModal, initProfileModal } from './modals/profileModal.js';

window.currentFilter = 'all';
window.currentUUID = null;
window.currentUsername = null;

// 등록 모달 자동 새로고침 타이머
let registerAutoRefreshTimer = null;

// openModal 래퍼 - 등록 모달에 자동 새로고침 추가
window.openModal = (id) => {
  openModal(id);
  
  // 등록 모달이 열리면 자동 새로고침 시작
  if (id === 'modal-prop') {
    // 기존 타이머 정리
    if (registerAutoRefreshTimer) {
      clearInterval(registerAutoRefreshTimer);
      registerAutoRefreshTimer = null;
    }
    
    // 25초마다 조용히 데이터 새로고침 (티 안나게)
    registerAutoRefreshTimer = setInterval(async () => {
      try {
        // 모달이 닫혔으면 타이머 정지
        const modal = document.getElementById('modal-prop');
        if (!modal || modal.style.display === 'none' || modal.classList.contains('hidden')) {
          clearInterval(registerAutoRefreshTimer);
          registerAutoRefreshTimer = null;
          return;
        }
        
        // 조용히 시스템 설정만 새로고침 (백그라운드)
        const { invalidateSettingsCache } = await import('./utils/systemSettings.js');
        invalidateSettingsCache();
        await import('./utils/systemSettings.js').then(m => m.getSystemSettings(true));
        
        console.log('[Register Auto-refresh] Silent refresh completed');
      } catch (err) {
        // 조용히 실패 (사용자에게 알리지 않음)
        console.log('[Register Auto-refresh] Silent refresh failed:', err.message);
      }
    }, 25000); // 25초마다
  }
};

// closeModal 래퍼 - 등록 모달 닫히면 타이머 정지
window.closeModal = (id) => {
  closeModal(id);
  
  // 등록 모달이 닫히면 자동 새로고침 정지
  if (id === 'modal-prop' && registerAutoRefreshTimer) {
    clearInterval(registerAutoRefreshTimer);
    registerAutoRefreshTimer = null;
    console.log('[Register Auto-refresh] Timer stopped');
  }
};

// 60분 자동 로그아웃 타이머 설정 함수 (로그인 성공 후 호출)
const initSessionTimer = () => {
  window.sessionStartTime = Date.now();
  window.sessionTimeout = 60 * 60 * 1000; // 60분
  window.sessionWarningShown = false;
  
  // localStorage에도 저장하여 페이지 새로고침 시 유지
  localStorage.setItem('sessionStartTime', String(window.sessionStartTime));
  localStorage.setItem('sessionTimeout', String(window.sessionTimeout));
  localStorage.removeItem('sessionWarningShown');
  
  // 세션 체크 타이머 설정
  window.checkSessionTimeout = () => {
    const now = Date.now();
    const elapsed = now - window.sessionStartTime;
    const remaining = window.sessionTimeout - elapsed;
    
    if (remaining <= 0) {
      showErrorCard('세션', 'TIMEOUT', '60분 경과로 자동 로그아웃됩니다.');
      setTimeout(async () => {
        try {
          await signOut(auth);
          localStorage.removeItem('sessionStartTime');
          localStorage.removeItem('sessionTimeout');
          localStorage.removeItem('sessionWarningShown');
          window.location.hash = '#login';
          window.location.reload();
        } catch (e) {
          window.location.reload();
        }
      }, 2000);
      return;
    }
    
    // 5분 남았을 때 경고
    if (remaining <= 5 * 60 * 1000 && !window.sessionWarningShown) {
      window.sessionWarningShown = true;
      localStorage.setItem('sessionWarningShown', 'true');
      const minutesLeft = Math.ceil(remaining / (60 * 1000));
      showErrorCard('세션', 'WARNING', `로그인 후 ${minutesLeft}분 남았습니다. 새로고침해주세요.`);
    }
  };
  
  // 기존 타이머 클리어
  if (window.sessionTimer) clearInterval(window.sessionTimer);
  // 1분마다 세션 체크
  window.sessionTimer = setInterval(window.checkSessionTimeout, 60 * 1000);
  
  finishLog("인증", "세션 타이머 시작 (60분)", "success");
};

// 페이지 로드 시 기존 세션 확인 (새로고침한 경우)
const existingSessionStart = localStorage.getItem('sessionStartTime');
const existingSessionTimeout = localStorage.getItem('sessionTimeout');
if (existingSessionStart && existingSessionTimeout) {
  // 기존 세션 데이터 복원
  window.sessionStartTime = parseInt(existingSessionStart);
  window.sessionTimeout = parseInt(existingSessionTimeout);
  window.sessionWarningShown = localStorage.getItem('sessionWarningShown') === 'true';
}

// Property extension system removed as requested

// Store recent console errors for debugging
window._recentErrors = [];
const originalConsoleError = console.error;
console.error = function(...args) {
  window._recentErrors.push({
    time: new Date().toLocaleTimeString(),
    message: args.map(a => typeof a === 'object' ? JSON.stringify(a) : String(a)).join(' ')
  });
  if (window._recentErrors.length > 5) window._recentErrors.shift();
  originalConsoleError.apply(console, args);
};

// Global error handler for white screen detection
window.addEventListener('error', (event) => {
  // COMPLETELY IGNORE g.includes error - silently suppress it
  const errorMessage = (event.error?.message || '').toLowerCase();
  if (errorMessage.includes('g.includes') || errorMessage.includes('includes is not a function')) {
    console.warn('[Suppressed] g.includes error ignored:', event.error?.message);
    event.preventDefault();
    event.stopPropagation();
    return; // Exit silently - do NOT show any error card
  }
  
  // Check if it's a critical error that would cause white screen
  if (event.error && (event.error.message || '').toLowerCase().includes('network') || 
      event.error && (event.error.message || '').toLowerCase().includes('fetch') ||
      event.error && (event.error.message || '').toLowerCase().includes('connection') ||
      event.filename && event.filename.includes('firebase') ||
      event.error && event.error.name === 'TypeError') {
    
    // Show custom error instead of white screen
    const errorCode = 'SITE_ERROR_' + Date.now().toString().slice(-6);
    
    // Build error details with console logs
    const consoleDetails = window._recentErrors.map(e => `[${e.time}] ${e.message}`).join('\n');
    const errorDetails = `
Error: ${event.error?.message || 'Unknown'}
File: ${event.filename || 'N/A'}
Line: ${event.lineno || 'N/A'}

Recent Console Logs:
${consoleDetails || 'None'}
    `.trim();
    
    showErrorCard('시스템 오류', errorCode, errorDetails);
    
    // Prevent default error handling that might show 404
    event.preventDefault();
    event.stopPropagation();
    
    console.error('Custom error handler caught:', {
      error: event.error,
      errorCode,
      timestamp: new Date().toISOString()
    });
  }
});

// Unhandled promise rejection handler
window.addEventListener('unhandledrejection', (event) => {
  // COMPLETELY IGNORE g.includes error in promises
  const reasonMessage = (event.reason?.message || '').toLowerCase();
  if (reasonMessage.includes('g.includes') || reasonMessage.includes('includes is not a function')) {
    console.warn('[Suppressed] g.includes promise error ignored:', event.reason?.message);
    event.preventDefault();
    event.stopPropagation();
    return; // Exit silently
  }
  
  const errorCode = 'PROMISE_ERROR_' + Date.now().toString().slice(-6);
  const errorMessage = '시스템 처리 중 오류가 발생했습니다. 페이지를 새로고침해주세요.';
  
  // Enhanced error logging to identify the source
  const reason = event.reason;
  let detailedError = {
    type: typeof reason,
    isNull: reason === null,
    isUndefined: reason === undefined,
    isError: reason instanceof Error,
    isObject: typeof reason === 'object' && reason !== null,
    keys: reason && typeof reason === 'object' ? Object.keys(reason) : [],
    stringified: String(reason),
    message: reason?.message || 'No message',
    stack: reason?.stack || 'No stack',
    code: reason?.code || 'No code',
    name: reason?.name || 'No name'
  };
  
  console.error('Unhandled promise rejection DETAILED:', {
    ...detailedError,
    errorCode,
    timestamp: new Date().toISOString()
  });
  
  showErrorCard('처리 오류', errorCode, errorMessage);
  
  event.preventDefault();
  event.stopPropagation();
});

// Resource loading error handler
window.addEventListener('error', (event) => {
  // Check for resource loading failures (images, scripts, etc.)
  if (event.target && (event.target.tagName === 'IMG' || event.target.tagName === 'SCRIPT' || event.target.tagName === 'LINK')) {
    const errorCode = 'RESOURCE_ERROR_' + Date.now().toString().slice(-6);
    const errorMessage = '리소스 로딩에 실패했습니다. 페이지를 새로고침해주세요.';
    
    // Only show error for critical resources, not every image
    if (event.target.tagName === 'SCRIPT' || (event.target.tagName === 'LINK' && event.target.rel === 'stylesheet')) {
      showErrorCard('리소스 오류', errorCode, errorMessage);
    }
    
    console.error('Resource loading error:', {
      element: event.target.tagName,
      source: event.target.src || event.target.href,
      errorCode,
      timestamp: new Date().toISOString()
    });
  }
}, true);

// 10초 밴 감시 (백그라운드)
setInterval(async () => {
    if(!window.currentUUID) return;
    try {
        const s = await getDoc(doc(db, "users", window.currentUUID));
        if(!s.exists()) return;
        const data = s.data();
        if(data.banned) {
          // 밴 상태면 차단 페이지로
          signOut(auth);
          window.location.hash = '#blocked';
          window.location.reload();
          return;
        }
    } catch(e){}
}, 10000);

// Map JavaScript errors to appropriate HTTP status codes
function getHttpErrorCode(error) {
  const message = error.message.toLowerCase();
  const name = error.name.toLowerCase();
  
  // Network/Connection errors
  if (message.includes('network') || message.includes('connection') || 
      message.includes('fetch') || message.includes('cors')) {
    return '503';
  }
  
  // Authentication/Authorization errors
  if (message.includes('auth') || message.includes('permission') || 
      message.includes('unauthorized') || message.includes('forbidden')) {
    return '401';
  }
  
  // Not found errors
  if (message.includes('not found') || message.includes('undefined') || 
      message.includes('null')) {
    return '404';
  }
  
  // Validation/Bad request errors
  if (message.includes('invalid') || message.includes('validation') || 
      message.includes('bad request') || name.includes('typeerror')) {
    return '400';
  }
  
  // Timeout errors
  if (message.includes('timeout') || message.includes('timed out')) {
    return '408';
  }
  
  // Rate limiting
  if (message.includes('rate limit') || message.includes('too many')) {
    return '429';
  }
  
  // Server errors
  if (message.includes('server') || message.includes('internal') || 
      name.includes('error')) {
    return '500';
  }
  
  // Default to 500 for unknown errors
  return '500';
}

const bootApp = async () => {
  const app = document.getElementById('app');

  // Hide loader immediately to prevent hanging
  const loader = document.getElementById('global-loader');
  if (loader) {
    loader.style.display = 'none';
  }

  const hash = window.location.hash || '#login';

  // Check geo-blocking first with timeout
  try {
    const canAccess = await Promise.race([
      initGeoBlocking(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('Geo-blocking init timeout')), 3000))
    ]).catch(error => {
      console.warn('Geo-blocking initialization failed or timed out:', error);
      return true; // Allow access on failure
    });
    
    if (!canAccess) {
      return; // Stop execution if geo-blocked
    }
  } catch (error) {
    console.warn('Geo-blocking setup failed:', error);
    // Continue anyway if geo-blocking fails
  }
  
  // Check system status (maintenance mode) with admin bypass
  const ADMIN_MASTER_PW = "love ji_an12"; // 중앙 관리자 마스터 암호
  
  try {
    const systemStatus = await checkSystemStatus();
    if (systemStatus.maintenance) {
      // 관리자인 경우 비밀번호 입력으로 정검 모드 우회 가능
      if (hash === '#admin' && window.isAdmin) {
        const pw = await customPrompt("정검 모드 우회", "관리자 비밀번호를 입력하세요:");
        if (pw === ADMIN_MASTER_PW) {
          finishLog('시스템', '관리자가 정검 모드를 우회했습니다', 'success');
          // 계속 진행 (정검 페이지 표시 안함)
        } else {
          app.innerHTML = renderMaintenancePage(systemStatus.maintenanceMessage);
          return;
        }
      } else {
        app.innerHTML = renderMaintenancePage(systemStatus.maintenanceMessage);
        return; // Stop execution if in maintenance mode
      }
    }
  } catch (error) {
    console.warn('System status check failed:', error);
    // Continue anyway if status check fails
  }
  
  // Check IP country (for Korean users)
  try {
    const ipInfo = await checkIPCountry();
    if (ipInfo.isKorea) {
      console.log('✅ Korean IP confirmed:', ipInfo.ip);
    }
  } catch (error) {
    console.warn('IP country check failed:', error);
  }
  
  // Initialize URL protection for external links
  try {
    initUrlProtection();
  } catch (error) {
    console.warn('URL protection initialization failed:', error);
  }

  // Initialize dev tools blocker (only on non-localhost)
  try {
    initDevToolsBlocker();
  } catch (error) {
    console.warn('Dev tools blocker initialization failed:', error);
  }

  // Initialize honeypot system (DISABLED - causes infinite loops)
  // try {
  //   initHoneypot();
  // } catch (error) {
  //   console.warn('Honeypot initialization failed:', error);
  // }

  // Initialize anti-debugging (SAFE MODE)
  try {
    initAntiDebugging();
  } catch (error) {
    console.warn('Anti-debugging initialization failed:', error);
  }

  // Initialize malware detection (DISABLED - false positives)
  // try {
  //   initMalwareDetection();
  // } catch (error) {
  //   console.warn('Malware detection initialization failed:', error);
  // }
  
  app.classList.remove('hidden');

  const user = auth.currentUser;

  // API 경로는 인증 체크 제외
  if (window.location.pathname === '/api' || window.location.pathname.startsWith('/api/')) {
    return;
  }

  if(!user && hash !== '#login' && hash !== '#blocked') { window.location.hash = '#login'; return; }
  if(user && (hash === '#login' || hash === '#signup')) { window.location.hash = '#home'; return; }

  // ★ classList 에러 방지: HTML을 한 번에 그려놓고 초기화(init)는 나중에 함
  try {
    if(hash === '#blocked') { app.innerHTML = renderBlocked(); initBlocked(); }
    else if(hash === '#login') { app.innerHTML = renderAuth(); initAuth(); }
    else if(hash.startsWith('#prop/')) {
      const id = hash.split('/')[1];
      app.innerHTML = `
        <div class="flex-layout">
            ${renderSidebar()}
            <main class="main-area">${renderPropDetail(id)}
            </main>
        </div>
        ${renderRegister()} ${renderEdit()} ${renderProfile()} ${renderNotifications()} ${renderProfileModal()}
      `;
      setupModalClosers();
      await initSidebar();
      initRegister(); initEdit(); initProfile(); initNotifications(); initProfileModal();
      initPropDetail(id);
    } else {
      console.log('[Main] Rendering main area - hash:', hash, 'isAdmin:', window.isAdmin);
      const isAdminHash = hash === '#admin';
      const adminContent = isAdminHash ? (window.isAdmin ? renderAdmin() : renderHome()) : renderHome();
      if (isAdminHash) console.log('[Main] Admin page rendered:', window.isAdmin ? 'admin view' : 'home (not admin)');
      app.innerHTML = `
        <div class="flex-layout">
            ${renderSidebar()}
            <main class="main-area">${adminContent}
            </main>
        </div>
        ${renderRegister()} ${renderEdit()} ${renderProfile()} ${renderNotifications()} ${renderProfileModal()}
      `;
      // 모달/UI 이벤트 등록
      setupModalClosers();

      // 기능 초기화
      await initSidebar();
      if(hash === '#admin') {
        console.log('[Main] Initializing admin page, isAdmin:', window.isAdmin);
        if(window.isAdmin) { await initAdmin(); console.log('[Main] initAdmin called'); }
        else { await initHome(); console.log('[Main] initHome called (not admin)'); }
      } else {
        await initHome();
      }
      initRegister(); initEdit(); initProfile(); initNotifications(); initProfileModal();
    }
  } catch(e) { 
    console.error(e); 
    const httpErrorCode = getHttpErrorCode(e);
    app.innerHTML = `<div style="padding:50px;color:red;"><h2>SYSTEM CRASH</h2><p>http.dog/${httpErrorCode}</p></div>`; 
  }
};

onAuthStateChanged(auth, async (u) => {
    if(u) {
        window.currentUUID = u.email.split('@')[0];
        console.log('[Main] Auth state changed, UUID:', window.currentUUID);
        try {
          const s = await getDoc(doc(db, "users", window.currentUUID));
          console.log('[Main] User doc exists:', s.exists());
          if(s.exists()) {
            const userData = s.data();
            window.currentUsername = userData.username;
            window.isAdmin = userData.role === 'admin' || userData.role === 'superadmin';
            console.log('[Main] isAdmin set to:', window.isAdmin, 'Role:', userData.role);
            
            // UUID 기반 닉네임 실시간 동기화 및 사유지 닉네임 업데이트
            try {
              const { fetchUUID } = await import('./utils/api.js');
              const { getDocs, query, where, updateDoc: updateDocColl, collection: collRef } = await import('firebase/firestore');
              
              // Mojang API에서 최신 닉네임 조회
              const freshData = await fetchUUID(window.currentUUID);
              if (freshData && freshData.name && freshData.name !== userData.username) {
                console.log('[Main Nickname Sync] Updating from', userData.username, 'to', freshData.name);
                
                // 1. 사용자 문서 업데이트
                await updateDoc(doc(db, "users", window.currentUUID), { username: freshData.name });
                window.currentUsername = freshData.name;
                
                // 2. 해당 사용자가 소유한 모든 사유지의 ownerName 업데이트
                const propsQuery = query(collRef(db, "properties"), where("ownerUuid", "==", window.currentUUID));
                const propsSnap = await getDocs(propsQuery);
                
                const updatePromises = [];
                propsSnap.forEach((propDoc) => {
                  updatePromises.push(updateDocColl(doc(db, "properties", propDoc.id), { 
                    ownerName: freshData.name,
                    updatedAt: serverTimestamp()
                  }));
                });
                
                if (updatePromises.length > 0) {
                  await Promise.all(updatePromises);
                  console.log('[Main Nickname Sync] Updated', updatePromises.length, 'properties with new ownerName');
                }
                
                finishLog('닉네임 동기화', `닉네임이 "${freshData.name}"(으)로 변경되었습니다.`, 'success');
              }
            } catch (syncErr) {
              console.warn('[Main Nickname Sync] Error:', syncErr);
            }
          } else {
            console.error('[Main] User doc not found for UUID:', window.currentUUID);
            window.isAdmin = false;
          }
        } catch(e){
          console.error('[Main] Firestore error getting user:', e.message);
          window.isAdmin = false;
        }
        
        // 1순위: 보안 기능 초기화
        console.log('[Priority] 1. Initializing security features...');
        try {
          initForcedLogout();
          console.log('  ✓ Forced logout initialized');
        } catch (error) {
          console.warn('  ✗ Forced logout failed:', error);
        }

        try {
          initAccountSharingDetection();
          console.log('  ✓ Account sharing detection initialized');
        } catch (error) {
          console.warn('  ✗ Account sharing detection failed:', error);
        }
        
        console.log('[Priority] 1. Security initialization complete');
    }
    
    // 2순위: UI 초기화 (bootApp에서 처리)
    console.log('[Priority] 2. Initializing UI...');
    bootApp(); 
    
    // 3순위: 기타 기능은 UI 로드 후 초기화
    console.log('[Priority] 3. Other features will load after UI');
});
window.addEventListener('hashchange', bootApp);
setPersistence(auth, browserLocalPersistence);

// 키보드 단축키 (사용자 편의 기능)
document.addEventListener('keydown', (e) => {
  // ESC로 모달 닫기
  if(e.key === 'Escape') {
    document.querySelectorAll('.modal-overlay:not(.hidden)').forEach(m => {
      m.classList.add('hidden');
      m.style.display = 'none';
    });
  }
  
  // Ctrl/Cmd + K로 검색 포커스
  if((e.ctrlKey || e.metaKey) && e.key === 'k') {
    e.preventDefault();
    const searchInput = document.getElementById('search-input');
    if(searchInput) searchInput.focus();
  }
  
  // Ctrl/Cmd + N으로 새 사유지 등록
  if((e.ctrlKey || e.metaKey) && e.key === 'n') {
    e.preventDefault();
    const btn = document.querySelector('[onclick*="modal-prop"]');
    if(btn) btn.click();
  }
});

// 우클릭 차단 및 보안 토글 메시지
window.securityToggleEnabled = localStorage.getItem('ppms_security_toggle') !== 'disabled';

document.addEventListener('contextmenu', (e) => {
  if (window.securityToggleEnabled) {
    e.preventDefault();
    showErrorCard('보안', 'SECURITY_BLOCK', '우클릭은 허용되지 않습니다.');
    return false;
  }
});

// 보안 토글 단축키 (Ctrl+Shift+S)
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey && e.shiftKey && e.key === 'S') {
    e.preventDefault();
    window.securityToggleEnabled = !window.securityToggleEnabled;
    localStorage.setItem('ppms_security_toggle', window.securityToggleEnabled ? 'enabled' : 'disabled');
    showErrorCard('보안', 'SECURITY_TOGGLE', `우클릭 차단 ${window.securityToggleEnabled ? '활성화' : '비활성화'}됨`);
  }
});