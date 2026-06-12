import { db } from '../config/firebase.js';
import { doc, setDoc, deleteDoc, onSnapshot, serverTimestamp, collection, query, where, getDocs } from 'firebase/firestore';
import { showErrorCard, finishLog, escapeHtml } from './logger.js';

/**
 * Admin Forced Logout System
 * Allows administrators to force logout specific users or all users
 */

const FORCED_LOGOUT_COLLECTION = '_admin_forced_logout';
let unsubscribe = null;
let isProcessingLogout = false; // Local flag to prevent duplicate execution

/**
 * Initialize forced logout listener
 * Monitors for admin forced logout commands
 */
export const initForcedLogout = () => {
  const uuid = window.currentUUID;
  if (!uuid) {
    console.warn('[ForcedLogout] No UUID available, skipping initialization');
    return;
  }
  
  // Stop existing listener
  if (unsubscribe) {
    unsubscribe();
  }
  
  // Listen for forced logout commands for this user
  const logoutDocRef = doc(db, FORCED_LOGOUT_COLLECTION, uuid);
  
  unsubscribe = onSnapshot(logoutDocRef, (snapshot) => {
    if (snapshot.exists()) {
      const data = snapshot.data();
      
      // Check if this logout command is still active and not processed
      // Also check local flag to prevent duplicate execution
      if (data.active && !data.processed && !isProcessingLogout) {
        isProcessingLogout = true; // Set local flag immediately
        
        const reason = data.reason || '관리자에 의한 강제 로그아웃';
        const adminName = data.adminName || '관리자';
        const timestamp = data.timestamp?.toDate?.() || new Date();
        
        console.warn(`[ForcedLogout] Forced logout triggered by ${adminName}: ${reason}`);
        
        // Mark as processed first to prevent duplicate handling
        setDoc(logoutDocRef, { 
          processed: true, 
          processedAt: serverTimestamp() 
        }, { merge: true }).catch(() => {});
        
        // Execute logout
        executeForcedLogout(reason, adminName, timestamp);
      }
    }
  }, (error) => {
    console.error('[ForcedLogout] Listener error:', error);
  });
  
  // Also listen for global forced logout (all users)
  const globalLogoutRef = doc(db, FORCED_LOGOUT_COLLECTION, '_global');
  
  onSnapshot(globalLogoutRef, (snapshot) => {
    if (snapshot.exists()) {
      const data = snapshot.data();
      
      if (data.active && data.createdAt) {
        const createdAt = data.createdAt.toDate?.() || new Date();
        const loginTime = window.sessionStartTime || 0;
        
        // Only logout if user logged in before the global command was issued
        // This prevents logging out users who just logged in
        if (loginTime < createdAt.getTime()) {
          const reason = data.reason || '시스템 전체 강제 로그아웃';
          const adminName = data.adminName || '시스템 관리자';
          
          console.warn(`[ForcedLogout] Global forced logout triggered by ${adminName}: ${reason}`);
          
          // Check if this user has already been logged out for this global event
          const globalProcessedKey = `_global_logout_${snapshot.id}`;
          if (localStorage.getItem(globalProcessedKey)) {
            return; // Already processed
          }
          
          localStorage.setItem(globalProcessedKey, Date.now().toString());
          
          executeForcedLogout(reason, adminName, createdAt);
        }
      }
    }
  }, (error) => {
    console.error('[ForcedLogout] Global listener error:', error);
  });
  
  console.log('[ForcedLogout] Initialized for user:', uuid);
};

/**
 * Execute forced logout with visual feedback
 */
const executeForcedLogout = (reason, adminName, timestamp) => {
  // Show logout overlay
  const overlay = document.createElement('div');
  overlay.id = 'forced-logout-overlay';
  overlay.style.cssText = `
    position: fixed;
    inset: 0;
    background: linear-gradient(135deg, #ef4444 0%, #dc2626 100%);
    z-index: 999999;
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
    color: white;
    font-family: system-ui, sans-serif;
    text-align: center;
    padding: 20px;
  `;
  overlay.innerHTML = `
    <div style="animation: shake 0.5s ease-in-out;">
      <div style="font-size: 64px; margin-bottom: 20px;">🚫</div>
      <div style="font-size: 28px; font-weight: bold; margin-bottom: 15px;">강제 로그아웃</div>
      <div style="font-size: 16px; opacity: 0.9; margin-bottom: 10px;">
        ${adminName}에 의해 로그아웃되었습니다
      </div>
      <div style="font-size: 14px; opacity: 0.8; margin-bottom: 30px;">
        사유: ${reason}
      </div>
      <div style="font-size: 12px; opacity: 0.6;">
        ${timestamp.toLocaleString()}
      </div>
      <div id="logout-countdown" style="margin-top: 30px; font-size: 18px; font-weight: bold;">
        5초 후 로그인 페이지로 이동합니다...
      </div>
    </div>
    <style>
      @keyframes shake {
        0%, 100% { transform: translateX(0); }
        10%, 30%, 50%, 70%, 90% { transform: translateX(-5px); }
        20%, 40%, 60%, 80% { transform: translateX(5px); }
      }
    </style>
  `;
  
  document.body.appendChild(overlay);
  
  // Countdown
  let countdown = 5;
  const countdownEl = document.getElementById('logout-countdown');
  const interval = setInterval(() => {
    countdown--;
    if (countdownEl) {
      countdownEl.textContent = `${countdown}초 후 로그인 페이지로 이동합니다...`;
    }
    if (countdown <= 0) {
      clearInterval(interval);
    }
  }, 1000);
  
  // Perform logout after delay
  setTimeout(async () => {
    try {
      const { signOut } = await import('firebase/auth');
      const { auth } = await import('../config/firebase.js');
      
      await signOut(auth);
      
      // Clear session data
      localStorage.removeItem('sessionStartTime');
      localStorage.removeItem('sessionTimeout');
      localStorage.removeItem('sessionWarningShown');
      
      // Redirect to login
      window.location.hash = '#login';
      window.location.reload();
    } catch (e) {
      console.error('[ForcedLogout] Error during logout:', e);
      // Force reload anyway
      window.location.hash = '#login';
      window.location.reload();
    }
  }, 5000);
};

/**
 * Stop forced logout listener
 */
export const stopForcedLogoutListener = () => {
  if (unsubscribe) {
    unsubscribe();
    unsubscribe = null;
    console.log('[ForcedLogout] Listener stopped');
  }
};

/**
 * Admin function: Force logout a specific user
 */
export const forceLogoutUser = async (targetUuid, reason = '') => {
  try {
    const adminUuid = window.currentUUID;
    const adminName = window.currentUsername || '관리자';
    
    if (!adminUuid) {
      throw new Error('관리자 권한이 필요합니다');
    }
    
    // Create forced logout document
    await setDoc(doc(db, FORCED_LOGOUT_COLLECTION, targetUuid), {
      active: true,
      processed: false,
      reason: reason || '관리자에 의한 강제 로그아웃',
      adminUuid,
      adminName,
      timestamp: serverTimestamp(),
      createdAt: serverTimestamp()
    });
    
    finishLog('관리자', `사용자 ${targetUuid} 강제 로그아웃 명령 전송됨`, 'success');
    return true;
  } catch (e) {
    showErrorCard('관리자', 'FORCE_LOGOUT_FAILED', escapeHtml(e.message));
    return false;
  }
};

/**
 * Admin function: Force logout all users (global)
 */
export const forceLogoutAllUsers = async (reason = '') => {
  try {
    const adminUuid = window.currentUUID;
    const adminName = window.currentUsername || '관리자';
    
    if (!adminUuid) {
      throw new Error('관리자 권한이 필요합니다');
    }
    
    // Create global forced logout document
    await setDoc(doc(db, FORCED_LOGOUT_COLLECTION, '_global'), {
      active: true,
      reason: reason || '시스템 전체 강제 로그아웃',
      adminUuid,
      adminName,
      createdAt: serverTimestamp(),
      timestamp: serverTimestamp()
    });
    
    finishLog('관리자', '전체 사용자 강제 로그아웃 명령 전송됨', 'success');
    return true;
  } catch (e) {
    showErrorCard('관리자', 'GLOBAL_FORCE_LOGOUT_FAILED', escapeHtml(e.message));
    return false;
  }
};

/**
 * Admin function: Cancel forced logout for a user
 */
export const cancelForcedLogout = async (targetUuid) => {
  try {
    await setDoc(doc(db, FORCED_LOGOUT_COLLECTION, targetUuid), {
      active: false,
      cancelledAt: serverTimestamp()
    }, { merge: true });
    
    finishLog('관리자', `사용자 ${targetUuid} 강제 로그아웃 취소됨`, 'success');
    return true;
  } catch (e) {
    showErrorCard('관리자', 'CANCEL_FORCE_LOGOUT_FAILED', escapeHtml(e.message));
    return false;
  }
};

/**
 * Admin function: Get active forced logout commands
 */
export const getActiveForcedLogouts = async () => {
  try {
    const { collection, query, where, getDocs } = await import('firebase/firestore');
    
    const q = query(
      collection(db, FORCED_LOGOUT_COLLECTION),
      where('active', '==', true)
    );
    
    const snap = await getDocs(q);
    const logouts = [];
    snap.forEach(d => logouts.push({ id: d.id, ...d.data() }));
    
    return logouts;
  } catch (e) {
    console.error('[ForcedLogout] Failed to get active logouts:', e);
    return [];
  }
};

/**
 * Clean up old forced logout documents (call periodically)
 */
export const cleanupOldForcedLogouts = async (maxAgeHours = 24) => {
  try {
    const { collection, query, where, getDocs, deleteDoc } = await import('firebase/firestore');
    const { Timestamp } = await import('firebase/firestore');
    
    const cutoffTime = new Date();
    cutoffTime.setHours(cutoffTime.getHours() - maxAgeHours);
    
    const q = query(
      collection(db, FORCED_LOGOUT_COLLECTION),
      where('timestamp', '<', Timestamp.fromDate(cutoffTime))
    );
    
    const snap = await getDocs(q);
    let deleted = 0;
    
    for (const docSnapshot of snap.docs) {
      // Don't delete _global if it's still needed
      if (docSnapshot.id === '_global') continue;
      
      const data = docSnapshot.data();
      // Only delete processed entries
      if (data.processed) {
        await deleteDoc(docSnapshot.ref);
        deleted++;
      }
    }
    
    if (deleted > 0) {
      console.log(`[ForcedLogout] Cleaned up ${deleted} old logout records`);
    }
    
    return deleted;
  } catch (e) {
    console.error('[ForcedLogout] Cleanup failed:', e);
    return 0;
  }
};

export default {
  initForcedLogout,
  stopForcedLogoutListener,
  forceLogoutUser,
  forceLogoutAllUsers,
  cancelForcedLogout,
  getActiveForcedLogouts,
  cleanupOldForcedLogouts
};
