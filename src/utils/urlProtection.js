import { db } from '../config/firebase.js';
import { doc, getDoc, setDoc, deleteDoc, serverTimestamp, collection, getDocs } from 'firebase/firestore';
import { customConfirm } from './dialog.js';
import { showErrorCard, finishLog, escapeHtml } from './logger.js';

const ALLOWED_URLS_COLLECTION = 'allowed_urls';
const BLOCKED_URLS_COLLECTION = 'blocked_urls';

// 기본 허용 URL 패턴 (API 엔드포인트)
const DEFAULT_ALLOWED_PATTERNS = [
  '^https://script\\.google\\.com/.*',
  '^https://script\\.googleusercontent\\.com/.*',
  '^https://firestore\\.googleapis\\.com/.*',
  '^https://identitytoolkit\\.googleapis\\.com/.*',
  '^https://securetoken\\.googleapis\\.com/.*',
  '^https://firebasestorage\\.googleapis\\.com/.*',
  '^https://www\\.google\\.com/.*',
  '^https://www\\.gstatic\\.com/.*',
  '^https://cdnjs\\.cloudflare\\.com/.*',
  '^https://fonts\\.googleapis\\.com/.*',
  '^https://fonts\\.gstatic\\.com/.*',
  '^https://ipinfo\\.io/.*',
  '^http://ip-api\\.com/.*',
  '^https://geolocation-db\\.com/.*',
  '^https://playerdb\\.co/.*',
  '^https://api\\.ashcon\\.app/.*',
  '^https://freeimage\\.host/.*',
  '^https://generativelanguage\\.googleapis\\.com/.*',
  '^https://www\\.recaptcha\\.net/.*',
  '^https://recaptcha\\.google\\.net/.*',
  '^blob:.*',
  '^data:.*'
];

// URL 패턴 캐시
let allowedPatternsCache = null;
let blockedUrlsCache = null;
let lastCacheTime = 0;
const CACHE_DURATION = 5 * 60 * 1000; // 5분

/**
 * URL이 허용된 패턴에 매칭되는지 확인
 * @param {string} url - 확인할 URL
 * @returns {boolean} - 허용되면 true
 */
const isAllowedPattern = (url) => {
  const patterns = allowedPatternsCache || DEFAULT_ALLOWED_PATTERNS;
  return patterns.some(pattern => {
    try {
      const regex = new RegExp(pattern, 'i');
      return regex.test(url);
    } catch (e) {
      console.warn('Invalid URL pattern:', pattern);
      return false;
    }
  });
};

/**
 * URL이 명시적으로 차단되었는지 확인
 * @param {string} url - 확인할 URL
 * @returns {boolean} - 차단되면 true
 */
const isBlockedUrl = (url) => {
  if (!blockedUrlsCache) return false;
  return blockedUrlsCache.some(blockedUrl => {
    return url.includes(blockedUrl) || blockedUrl.includes(url);
  });
};

/**
 * URL 목록을 Firestore에서 로드
 */
export const loadUrlLists = async () => {
  try {
    const now = Date.now();
    if (now - lastCacheTime < CACHE_DURATION && allowedPatternsCache && blockedUrlsCache) {
      return { allowed: allowedPatternsCache, blocked: blockedUrlsCache };
    }

    const [allowedSnap, blockedSnap] = await Promise.all([
      getDocs(collection(db, ALLOWED_URLS_COLLECTION)),
      getDocs(collection(db, BLOCKED_URLS_COLLECTION))
    ]);

    // 허용 패턴 로드
    const allowedPatterns = [];
    allowedSnap.forEach(doc => {
      const data = doc.data();
      if (data.pattern) allowedPatterns.push(data.pattern);
    });
    
    // 기본 패턴과 병합
    allowedPatternsCache = [...DEFAULT_ALLOWED_PATTERNS, ...allowedPatterns];

    // 차단 URL 로드
    blockedUrlsCache = [];
    blockedSnap.forEach(doc => {
      const data = doc.data();
      if (data.url) blockedUrlsCache.push(data.url);
    });

    lastCacheTime = now;
    return { allowed: allowedPatternsCache, blocked: blockedUrlsCache };
  } catch (e) {
    console.warn('URL lists load failed:', e);
    return { allowed: DEFAULT_ALLOWED_PATTERNS, blocked: [] };
  }
};

/**
 * 외부 이동 확인 대화상자 표시
 * @param {string} url - 이동하려는 URL
 * @returns {Promise<boolean>} - 사용자가 확인하면 true
 */
export const showExternalLinkConfirm = async (url) => {
  // API/허용된 URL은 확인 없이 통과
  await loadUrlLists();
  
  if (isAllowedPattern(url)) {
    return true;
  }

  if (isBlockedUrl(url)) {
    showErrorCard('URL 차단', 'BLOCKED_URL', '이 URL은 차단되었습니다.');
    return false;
  }

  // 외부 URL 확인 대화상자
  return new Promise((resolve) => {
    let c = document.getElementById('custom-dialog-container');
    if (!c) {
      c = document.createElement('div');
      c.id = 'custom-dialog-container';
      document.body.appendChild(c);
    }
    const o = document.createElement('div');
    o.className = 'modal-overlay';
    o.style.zIndex = '99999';
    o.style.display = 'flex';
    o.style.position = 'fixed';
    o.style.inset = '0';
    o.style.background = 'rgba(0,0,0,0.5)';
    o.style.justifyContent = 'center';
    o.style.alignItems = 'center';
    
    const displayUrl = url.length > 60 ? url.substring(0, 57) + '...' : url;
    
    o.innerHTML = `
      <div class="custom-dialog-box" style="background:white; padding:30px; border-radius:20px; width:450px; text-align:center; box-shadow:0 20px 50px rgba(0,0,0,0.3); animation:popUp 0.3s;">
        <div style="width:60px; height:60px; background:linear-gradient(135deg, #667eea 0%, #764ba2 100%); border-radius:50%; display:flex; align-items:center; justify-content:center; margin:0 auto 15px;">
          <i class="fa-solid fa-external-link-alt" style="font-size:24px; color:white;"></i>
        </div>
        <h3 style="margin-bottom:15px; line-height:1.4; color:#333; font-weight:800;">외부 사이트 이동</h3>
        <p style="margin-bottom:20px; color:#666; font-size:14px; line-height:1.5;">
          PPMS에서 <span style="font-family:monospace; font-size:12px; color:#334155; word-break:break-all;">${displayUrl}</span>으로 이동시키려고 합니다.
        </p>
        <p style="margin-bottom:20px; color:#ef4444; font-size:13px; font-weight:600;">
          이동하시지 않으려면 [취소] 버튼을 눌러 주십시오
        </p>
        <div style="display:flex; gap:10px;">
          <button id="dlg-cancel" class="btn" style="background:#f1f5f9; color:#334155; flex:1; padding:12px; border:none; border-radius:8px; cursor:pointer; font-weight:600;">취소</button>
          <button id="dlg-confirm" class="btn" style="background:linear-gradient(135deg, #667eea 0%, #764ba2 100%); color:white; flex:1; padding:12px; border:none; border-radius:8px; cursor:pointer; font-weight:600;">이동</button>
        </div>
      </div>`;
    
    c.appendChild(o);
    
    document.getElementById('dlg-confirm').onclick = () => {
      resolve(true);
      o.remove();
    };
    
    document.getElementById('dlg-cancel').onclick = () => {
      resolve(false);
      o.remove();
    };
    
    // ESC 키로 취소
    const escHandler = (e) => {
      if (e.key === 'Escape') {
        resolve(false);
        o.remove();
        document.removeEventListener('keydown', escHandler);
      }
    };
    document.addEventListener('keydown', escHandler);
  });
};

/**
 * 모든 외부 링크 클릭 인터셉트 설정
 */
export const initUrlProtection = () => {
  // 페이지 로드 시 URL 목록 미리 로드
  loadUrlLists();

  document.addEventListener('click', async (e) => {
    const link = e.target.closest('a');
    if (!link) return;

    const href = link.href || link.getAttribute('href');
    if (!href) return;

    // 현재 사이트 내부 링크는 무시
    if (href.startsWith('#') || href.startsWith('/') || 
        href.startsWith(window.location.origin) ||
        href.startsWith('javascript:') || href.startsWith('data:') || href.startsWith('vbscript:')) {
      return;
    }

    // mailto, tel 등은 무시
    if (href.startsWith('mailto:') || href.startsWith('tel:')) {
      return;
    }

    e.preventDefault();
    
    const confirmed = await showExternalLinkConfirm(href);
    if (confirmed) {
      window.open(href, '_blank', 'noopener,noreferrer');
    }
  });
};

/**
 * 허용 URL 패턴 추가 (관리자용)
 * @param {string} pattern - 정규식 패턴
 * @param {string} description - 설명
 */
export const addAllowedPattern = async (pattern, description = '') => {
  try {
    const docId = 'pattern_' + Date.now();
    await setDoc(doc(db, ALLOWED_URLS_COLLECTION, docId), {
      pattern,
      description,
      createdAt: serverTimestamp(),
      createdBy: window.currentUUID || 'admin'
    });
    
    // 캐시 갱신
    allowedPatternsCache = null;
    await loadUrlLists();
    
    finishLog('URL 관리', '허용 패턴 추가 완료', 'success');
    return true;
  } catch (e) {
    showErrorCard('URL 관리', 'ADD_ERR', escapeHtml(e.message));
    return false;
  }
};

/**
 * 허용 URL 패턴 삭제 (관리자용)
 * @param {string} docId - 문서 ID
 */
export const removeAllowedPattern = async (docId) => {
  try {
    await deleteDoc(doc(db, ALLOWED_URLS_COLLECTION, docId));
    
    // 캐시 갱신
    allowedPatternsCache = null;
    await loadUrlLists();
    
    finishLog('URL 관리', '허용 패턴 삭제 완료', 'success');
    return true;
  } catch (e) {
    showErrorCard('URL 관리', 'REMOVE_ERR', escapeHtml(e.message));
    return false;
  }
};

/**
 * 차단 URL 추가 (관리자용)
 * @param {string} url - 차단할 URL
 * @param {string} reason - 사유
 */
export const addBlockedUrl = async (url, reason = '') => {
  try {
    const docId = 'blocked_' + Date.now();
    await setDoc(doc(db, BLOCKED_URLS_COLLECTION, docId), {
      url,
      reason,
      createdAt: serverTimestamp(),
      createdBy: window.currentUUID || 'admin'
    });
    
    // 캐시 갱신
    blockedUrlsCache = null;
    await loadUrlLists();
    
    finishLog('URL 관리', '차단 URL 추가 완료', 'success');
    return true;
  } catch (e) {
    showErrorCard('URL 관리', 'ADD_ERR', escapeHtml(e.message));
    return false;
  }
};

/**
 * 차단 URL 삭제 (관리자용)
 * @param {string} docId - 문서 ID
 */
export const removeBlockedUrl = async (docId) => {
  try {
    await deleteDoc(doc(db, BLOCKED_URLS_COLLECTION, docId));
    
    // 캐시 갱신
    blockedUrlsCache = null;
    await loadUrlLists();
    
    finishLog('URL 관리', '차단 URL 삭제 완료', 'success');
    return true;
  } catch (e) {
    showErrorCard('URL 관리', 'REMOVE_ERR', escapeHtml(e.message));
    return false;
  }
};

/**
 * 모든 허용 URL 목록 가져오기 (관리자용)
 */
export const getAllAllowedPatterns = async () => {
  try {
    const snap = await getDocs(collection(db, ALLOWED_URLS_COLLECTION));
    const patterns = [];
    snap.forEach(doc => {
      patterns.push({ id: doc.id, ...doc.data() });
    });
    return patterns;
  } catch (e) {
    console.error('Failed to load allowed patterns:', e);
    return [];
  }
};

/**
 * 모든 차단 URL 목록 가져오기 (관리자용)
 */
export const getAllBlockedUrls = async () => {
  try {
    const snap = await getDocs(collection(db, BLOCKED_URLS_COLLECTION));
    const urls = [];
    snap.forEach(doc => {
      urls.push({ id: doc.id, ...doc.data() });
    });
    return urls;
  } catch (e) {
    console.error('Failed to load blocked URLs:', e);
    return [];
  }
};

export default {
  initUrlProtection,
  showExternalLinkConfirm,
  loadUrlLists,
  addAllowedPattern,
  removeAllowedPattern,
  addBlockedUrl,
  removeBlockedUrl,
  getAllAllowedPatterns,
  getAllBlockedUrls
};
