import { showErrorCard } from './logger.js';

/**
 * 현재 환경이 localhost인지 확인
 * @returns {boolean} - localhost면 true
 */
const isLocalhost = () => {
  const hostname = window.location.hostname;
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1';
};

/**
 * 개발자 도구 차단 초기화
 * localhost가 아닌 환경에서만 작동
 */
export const initDevToolsBlocker = () => {
  // localhost에서는 차단하지 않음
  if (isLocalhost()) {
    console.log('[DevToolsBlocker] localhost 환경 - 개발자 도구 차단 비활성화');
    return;
  }

  console.log('[DevToolsBlocker] 프로덕션 환경 - 개발자 도구 차단 활성화');

  let devToolsOpen = false;
  const threshold = 160;

  // 개발자 도구 열림 감지 - 화면 크기 차이 방식
  const checkDevTools = () => {
    const widthThreshold = window.outerWidth - window.innerWidth > threshold;
    const heightThreshold = window.outerHeight - window.innerHeight > threshold;
    
    if (widthThreshold || heightThreshold) {
      if (!devToolsOpen) {
        devToolsOpen = true;
        handleDevToolsOpen();
      }
    } else {
      devToolsOpen = false;
    }
  };

  // 개발자 도구 열림 감지 - debugger 방식
  const detectDebugger = () => {
    const start = performance.now();
    debugger;
    const end = performance.now();
    
    if (end - start > 100) {
      handleDevToolsOpen();
    }
  };

  // 개발자 도구 열림 시 처리
  const handleDevToolsOpen = () => {
    showErrorCard('보안', 'DEVTOOLS_BLOCKED', '개발자 도구 사용이 감지되었습니다.');
    
    // 페이지 내용 삭제
    document.body.innerHTML = '';
    document.body.style.background = '#000';
    
    // 차단 메시지 표시
    const blockOverlay = document.createElement('div');
    blockOverlay.style.cssText = `
      position: fixed;
      top: 0;
      left: 0;
      width: 100%;
      height: 100%;
      background: #000;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      z-index: 999999;
      font-family: system-ui, -apple-system, sans-serif;
    `;
    
    blockOverlay.innerHTML = `
      <div style="text-align: center; color: #fff; padding: 40px;">
        <div style="font-size: 64px; margin-bottom: 20px;">🚫</div>
        <h1 style="font-size: 28px; margin-bottom: 16px; font-weight: 800;">접근이 차단되었습니다</h1>
        <p style="font-size: 16px; color: #888; line-height: 1.6; max-width: 400px;">
          개발자 도구 사용이 감지되었습니다.<br>
          보안상의 이유로 접근이 차단되었습니다.
        </p>
        <p style="font-size: 14px; color: #444; margin-top: 30px;">
          접근 코드: DEVTOOLS_DETECTED_${Date.now()}
        </p>
      </div>
    `;
    
    document.body.appendChild(blockOverlay);
    
    // 로컬 스토리지 플래그 설정
    localStorage.setItem('ppms_devtools_blocked', 'true');
    localStorage.setItem('ppms_devtools_blocked_time', Date.now().toString());
    
    // 연속적인 debugger 명령으로 개발자 도구 사용 방해
    const blockInterval = setInterval(() => {
      debugger;
    }, 50);
    
    // 페이지 완전 차단
    window.addEventListener('beforeunload', (e) => {
      e.preventDefault();
      e.returnValue = '';
    });
    
    // 키보드 입력 차단
    document.addEventListener('keydown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      return false;
    }, true);
    
    // 마우스 입력 차단
    document.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      return false;
    }, true);
    
    console.error('[DevToolsBlocker] 개발자 도구 사용 감지 - 접근 차단됨');
  };

  // 주기적 감지
  setInterval(checkDevTools, 500);
  setInterval(detectDebugger, 1000);

  // F12, Ctrl+Shift+I, Ctrl+Shift+J, Ctrl+Shift+C 차단
  document.addEventListener('keydown', (e) => {
    // F12
    if (e.key === 'F12') {
      e.preventDefault();
      e.stopPropagation();
      handleDevToolsOpen();
      return false;
    }
    
    // Ctrl+Shift+I, Ctrl+Shift+J, Ctrl+Shift+C
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && 
        (e.key === 'I' || e.key === 'J' || e.key === 'C')) {
      e.preventDefault();
      e.stopPropagation();
      handleDevToolsOpen();
      return false;
    }
  }, true);

  // console 객체 보호
  const protectConsole = () => {
    const originalConsole = window.console;
    const fakeConsole = {};
    
    Object.keys(originalConsole).forEach(key => {
      fakeConsole[key] = () => {};
    });
    
    // 로그만 허용 (디버깅용)
    fakeConsole.log = originalConsole.log;
    fakeConsole.error = originalConsole.error;
    fakeConsole.warn = originalConsole.warn;
    
    // 일부 메서드는 비활성화
    Object.defineProperty(window, 'console', {
      get: () => fakeConsole,
      set: () => {}
    });
  };

  protectConsole();

  // Performance API 보호 (타이밍 공격 방지)
  if (window.performance) {
    const originalNow = window.performance.now;
    window.performance.now = () => {
      return Math.floor(originalNow.call(window.performance) / 10) * 10;
    };
  }

  // _clear 함수 보호
  const clearDetection = () => {
    const elements = new Set();
    
    // MutationObserver로 DOM 변경 감지
    const observer = new MutationObserver((mutations) => {
      mutations.forEach((mutation) => {
        if (mutation.type === 'childList') {
          mutation.addedNodes.forEach((node) => {
            if (node.nodeType === 1) {
              // 개발자 도구 관련 요소 감지
              const id = node.id || '';
              const className = node.className || '';
              
              if (id.includes('dev') || className.includes('dev') ||
                  id.includes('inspect') || className.includes('inspect') ||
                  id.includes('console') || className.includes('console')) {
                node.remove();
              }
            }
          });
        }
      });
    });
    
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true
    });
  };

  clearDetection();

  // 이전 차단 기록 확인
  const wasPreviouslyBlocked = localStorage.getItem('ppms_devtools_blocked');
  const blockedTime = localStorage.getItem('ppms_devtools_blocked_time');
  
  if (wasPreviouslyBlocked === 'true' && blockedTime) {
    const hoursSinceBlock = (Date.now() - parseInt(blockedTime)) / (1000 * 60 * 60);
    // 24시간 이내 차단 기록이 있으면 경고
    if (hoursSinceBlock < 24) {
      console.warn('[DevToolsBlocker] 이전 개발자 도구 사용 기록 감지');
    }
  }
};

/**
 * 개발자 도구 차단 상태 확인
 * @returns {boolean} - 차단 중이면 true
 */
export const isDevToolsBlocked = () => {
  return !isLocalhost();
};

export default {
  initDevToolsBlocker,
  isDevToolsBlocked
};
