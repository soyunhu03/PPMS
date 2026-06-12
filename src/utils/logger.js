window.logTimers = window.logTimers || {};

// HTML escape helper to prevent XSS
export const escapeHtml = (unsafe) => {
  if (!unsafe || typeof unsafe !== 'string') return unsafe;
  return unsafe
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
};

// 간단한 로그 저장 함수 - 직접 import 사용
const persistLog = async (level, action, detail, extra = {}) => {
  // localhost 환경에서 로그 전송 스킵
  if (typeof window !== 'undefined' && window.location.hostname === 'localhost') {
    return;
  }

  try {
    // 동적 import로 Firestore 접근
    const { db } = await import('../config/firebase.js');
    const { collection, addDoc, serverTimestamp } = await import('firebase/firestore');
    
    await addDoc(collection(db, 'systemLogs'), {
      level,
      action,
      detail,
      ...extra,
      createdAt: serverTimestamp(),
      userId: (typeof window !== 'undefined' && window.currentUUID) ? window.currentUUID : null,
    });
  } catch (e) {
    // 로그 저장 실패는 서비스 동작에 영향 주지 않도록 콘솔에만 남김
    console.warn('persistLog failed', e);
  }
};

export const appendTerminal = (msg) => {
    const term = document.getElementById('terminal-box');
    if(term) { 
      const textNode = document.createTextNode(`> ${msg}\n`);
      term.appendChild(textNode); 
      term.scrollTop = term.scrollHeight; 
    }
};

export const updateProgressLog = (action, detail, type = 'info', progress = 0) => {
  // 시작 시간 기록: 최초 호출 시 또는 progress가 0/10일 때 갱신
  if (!window.logTimers[action]) window.logTimers[action] = performance.now();
  else if (progress === 0 || progress === 10) window.logTimers[action] = performance.now();
  appendTerminal(`[${action}] ${detail} (${progress}%)`);
  
  const container = document.getElementById('toast-container');
  if (!container) return;

  let toast = document.getElementById(`prog-toast-${action}`);
  if (!toast) { 
      toast = document.createElement('div'); 
      toast.id = `prog-toast-${action}`; 
      // 클래스 이름에 progress-toast 마커 추가 (나중에 일괄 삭제용)
      toast.dataset.isProgress = "true"; 
      container.appendChild(toast); 
  }

  const isCensored = type === 'secure';
  const safeAction = escapeHtml(action);

  toast.className = `toast ${type === 'secure' ? 'secure' : type}`;
  // Safe DOM construction - no innerHTML
  toast.innerHTML = ''; // Clear first
  
  const spinner = document.createElement('div');
  spinner.style.cssText = 'width:32px; height:32px; border:3px solid #e0e0e0; border-top:3px solid var(--primary); border-radius:50%; animation:spin 1s linear infinite;';
  
  const contentDiv = document.createElement('div');
  contentDiv.style.cssText = 'flex:1;';
  
  const actionDiv = document.createElement('div');
  actionDiv.style.cssText = 'font-size:10px; opacity:0.6; font-weight:bold;';
  actionDiv.textContent = `[SYSTEM] ${safeAction}`;
  
  const detailDiv = document.createElement('div');
  detailDiv.style.fontSize = '13px';
  if (isCensored) {
    const censorSpan = document.createElement('span');
    censorSpan.style.color = '#b0bec5';
    censorSpan.textContent = '[security-censorship]';
    detailDiv.appendChild(censorSpan);
  } else {
    detailDiv.textContent = detail;
  }
  
  contentDiv.appendChild(actionDiv);
  contentDiv.appendChild(detailDiv);
  
  const progressSpan = document.createElement('span');
  progressSpan.className = 'toast-prog';
  progressSpan.textContent = `${progress}%`;
  
  toast.appendChild(spinner);
  toast.appendChild(contentDiv);
  toast.appendChild(progressSpan);
};

export const finishLog = (action, detail, type = 'success') => {
  const startT = window.logTimers[action];
  const duration = startT ? (performance.now() - startT).toFixed(0) : 0;
  
  appendTerminal(`[${action}] COMPLETED (${duration}ms)`);
  
  // ★ 에러 원인 해결: 이름이 달라도 화면에 떠있는 진행중(spinner) 버블은 전부 강제 삭제!
  document.querySelectorAll('div[data-is-progress="true"]').forEach(el => el.remove());

  // 타이머 정리
  try { delete window.logTimers[action]; } catch(e) { window.logTimers[action] = undefined; }

  const container = document.getElementById('toast-container');
  if (!container) return;

  const div = document.createElement('div');
  div.className = `toast ${type}`;
  const icon = type === 'success' ? 'fa-circle-check' : 'fa-triangle-exclamation';
  const color = type === 'success' ? '#00C853' : '#ff5252';
  const safeAction = escapeHtml(action);
  
  // Safe DOM construction - no innerHTML with dynamic content
  const iconI = document.createElement('i');
  iconI.className = `fa-solid ${icon}`;
  iconI.style.cssText = `color:${color}; font-size:1.2rem;`;
  
  const contentDiv = document.createElement('div');
  contentDiv.style.cssText = 'flex:1;';
  
  const actionDiv = document.createElement('div');
  actionDiv.style.cssText = 'font-size:10px; opacity:0.6; font-weight:bold;';
  actionDiv.textContent = `[SYSTEM] ${safeAction}`;
  
  const detailDiv = document.createElement('div');
  detailDiv.style.cssText = `color:${color}; font-size:13px; font-weight:bold;`;
  detailDiv.textContent = detail;
  
  contentDiv.appendChild(actionDiv);
  contentDiv.appendChild(detailDiv);
  
  const durationSpan = document.createElement('span');
  durationSpan.style.cssText = 'font-size:11px; color:#888; font-family:monospace; margin-left:auto; background:#f1f3f5; padding:2px 6px; border-radius:4px;';
  durationSpan.textContent = `${duration}ms`;
  
  div.appendChild(iconI);
  div.appendChild(contentDiv);
  div.appendChild(durationSpan);
  
  container.appendChild(div);
  setTimeout(() => { div.style.opacity = '0'; setTimeout(() => div.remove(), 300); }, 4000);

  // Firestore 시스템 로그에 기록
  persistLog('finish', action, detail, { type, duration });
};

export const showErrorCard = (action, code, msg) => {
  finishLog(action, "작업 중단", "error");
  const container = document.getElementById('error-card-container');
  if (!container) return;
  const div = document.createElement('div');
  div.className = 'error-card';

  // Generate HTTP status image URL
  const getHttpImageUrl = (statusCode) => {
    // Handle common error codes with proper HTTP status mapping
    const httpStatusMap = {
      'BANNED': '403',
      'TIMEOUT': '408',
      'WARNING': '429',
      'ERR': '500',
      'USER_NOT_FOUND': '404',
      'RECAPTCHA_V2': '418',
      'DB': '503',
      'NO_MODELS': '503',
      'SITE_ERROR': '500',
      'PROMISE_ERROR': '500',
      'RESOURCE_ERROR': '503'
    };
    
    const httpCode = httpStatusMap[statusCode] || statusCode;
    const catUrl = `https://http.cat/${httpCode}.jpg`;
    
    return { catUrl, httpCode };
  };
  
  const { catUrl, httpCode } = getHttpImageUrl(code);
  
  // Safe DOM construction - no innerHTML with dynamic content
  const errorHead = document.createElement('div');
  errorHead.className = 'error-head';
  
  const titleSpan = document.createElement('span');
  const bugIcon = document.createElement('i');
  bugIcon.className = 'fa-solid fa-bug';
  titleSpan.appendChild(bugIcon);
  titleSpan.appendChild(document.createTextNode(` ${action} ERROR`));
  
  const closeIcon = document.createElement('i');
  closeIcon.className = 'fa-solid fa-xmark';
  closeIcon.style.cursor = 'pointer';
  closeIcon.addEventListener('click', () => div.remove());
  
  errorHead.appendChild(titleSpan);
  errorHead.appendChild(closeIcon);
  
  const errorBody = document.createElement('div');
  errorBody.className = 'error-body';
  
  const contentDiv = document.createElement('div');
  
  const codeSpan = document.createElement('span');
  codeSpan.className = 'error-code';
  codeSpan.textContent = code;
  
  const msgP = document.createElement('p');
  msgP.style.cssText = 'margin-top: 10px; font-size: 13px; color: #333; line-height: 1.4;';
  msgP.textContent = msg;
  
  contentDiv.appendChild(codeSpan);
  contentDiv.appendChild(msgP);
  errorBody.appendChild(contentDiv);
  
  div.appendChild(errorHead);
  div.appendChild(errorBody);
  
  container.appendChild(div);
  // 에러도 시스템 로그에 기록
  persistLog('error', action, msg, { code });
};