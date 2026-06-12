import { RECAPTCHA_SITE_KEY, RECAPTCHA_V2_SITE_KEY } from '../config/constants.js';
import { showErrorCard, finishLog } from './logger.js';

export const executeCaptcha = (actionName) => {
  return new Promise((resolve) => {
    if (!window.grecaptcha) { 
      showErrorCard("보안", "RECAPTCHA_LOAD", "보안 시스템을 로드할 수 없습니다. 페이지를 새로고침해주세요.");
      resolve(null); 
      return; 
    }
    
    // 보안 토큰 우회 절대 금지 - 타임아웃 없이 무조건 검증 완료 대기
    // 컴퓨터가 느려도 보안토큰 우회는 절대 안됨
    
    window.grecaptcha.ready(() => {
      window.grecaptcha.execute(RECAPTCHA_SITE_KEY, { action: actionName })
        .then(token => { resolve(token); })
        .catch((err) => { 
          console.error('reCAPTCHA error:', err);
          showErrorCard("보안", "RECAPTCHA_FAIL", "보안 인증에 실패했습니다. 다시 시도해주세요.");
          resolve(null); 
        });
    });
  });
};

// reCAPTCHA v2(체크박스)를 위한 인터랙티브 검증
// - v3 토큰이 우회(bypass_*) 이거나, 해외 IP/봇 의심 시 호출
// - 백엔드 없이 클라이언트에서만 동작
let v2ScriptLoading = false;
let v2ScriptLoaded = false;

function loadRecaptchaV2() {
  return new Promise((resolve) => {
    if (v2ScriptLoaded) return resolve();
    if (v2ScriptLoading) {
      const check = setInterval(() => {
        if (v2ScriptLoaded) { clearInterval(check); resolve(); }
      }, 50);
      return;
    }
    v2ScriptLoading = true;
    const s = document.createElement('script');
    s.src = 'https://www.google.com/recaptcha/api.js?onload=__ppmsV2Onload&render=explicit';
    s.async = true;
    s.defer = true;
    window.__ppmsV2Onload = () => {
      v2ScriptLoaded = true;
      v2ScriptLoading = false;
      resolve();
    };
    document.head.appendChild(s);
  });
}

export const executeCaptchaV2 = async () => {
  await loadRecaptchaV2();
  
  // 한국 IP 체크 - 여러 소스 시도
  let isForeign = false;
  let ipCheckSuccess = false;
  let checkSource = '';
  
  try {
    // 첫 번째 시도: ipinfo.io (Lite/Free tier)
    console.log('[IP Check] Trying ipinfo.io...');
    const response = await fetch('https://ipinfo.io/json');
    const data = await response.json();
    console.log('[IP Check] ipinfo.io raw data:', data);
    // ipinfo.io는 'country' 필드에 2글자 국가코드 반환 (KR, US 등)
    const country = (data.country || data.country_code || '').toString().toUpperCase().trim();
    console.log('[IP Check] ipinfo.io parsed country:', country);
    // 국가 코드가 비어있으면 체크 실패로 처리 (차단하지 않음)
    if (country) {
      isForeign = country !== 'KR' && country !== 'KP' && country !== 'KOR';
      ipCheckSuccess = true;
      checkSource = 'ipinfo.io';
    } else {
      throw new Error('Empty country code from ipinfo.io');
    }
  } catch (error1) {
    console.warn('[IP Check] ipinfo.io failed:', error1);
    
    // 두 번째 시도: ip-api.com (CORS 프리)
    try {
      console.log('[IP Check] Trying ip-api.com...');
      const response = await fetch('http://ip-api.com/json/');
      const data = await response.json();
      console.log('[IP Check] ip-api.com raw data:', data);
      const countryCode = (data.countryCode || data.country_code || '').toString().toUpperCase().trim();
      console.log('[IP Check] ip-api.com parsed countryCode:', countryCode);
      if (countryCode) {
        isForeign = countryCode !== 'KR' && countryCode !== 'KP' && countryCode !== 'KOR';
        ipCheckSuccess = true;
        checkSource = 'ip-api.com';
      } else {
        throw new Error('Empty country code from ip-api.com');
      }
    } catch (error2) {
      console.warn('[IP Check] ip-api.com failed:', error2);
      
      // 세 번째 시도: geolocation-db.com
      try {
        console.log('[IP Check] Trying geolocation-db.com...');
        const response = await fetch('https://geolocation-db.com/json/');
        const data = await response.json();
        console.log('[IP Check] geolocation-db raw data:', data);
        const countryCode = (data.country_code || data.countryCode || data.country || '').toString().toUpperCase().trim();
        console.log('[IP Check] geolocation-db parsed countryCode:', countryCode);
        if (countryCode) {
          isForeign = countryCode !== 'KR' && countryCode !== 'KP' && countryCode !== 'KOR';
          ipCheckSuccess = true;
          checkSource = 'geolocation-db.com';
        } else {
          throw new Error('Empty country code from geolocation-db.com');
        }
      } catch (error3) {
        console.error('[IP Check] All IP APIs failed');
        // 모든 API 실패 시 - 차단하지 않고 진행 (fail-safe for Korean users)
        isForeign = false;
        ipCheckSuccess = false;
        checkSource = 'none';
      }
    }
  }
  
  // 해외 IP 확인 시 차단
  console.log('[IP Check] Final result:', { isForeign, ipCheckSuccess, source: checkSource });
  if (ipCheckSuccess && isForeign) {
    console.log('[IP Check] Blocking foreign IP');
    showErrorCard("접근", "GEO_BLOCKED", "해외 IP는 접근이 차단되었습니다.");
    return null;
  }
  
  // 한국 IP이거나 확인 불가 시 1번만 통과
  console.log('[IP Check] Allowing access');
  return executeSingleCaptchaV2();
};

// 단일 reCAPTCHA v2 실행 함수
const executeSingleCaptchaV2 = async () => {
  return new Promise((resolve) => {
    // 간단한 오버레이 모달 생성
    const overlay = document.createElement('div');
    overlay.style.position = 'fixed';
    overlay.style.inset = '0';
    overlay.style.background = 'rgba(0,0,0,0.5)';
    overlay.style.display = 'flex';
    overlay.style.alignItems = 'center';
    overlay.style.justifyContent = 'center';
    overlay.style.zIndex = '9999';

    const box = document.createElement('div');
    box.style.background = '#fff';
    box.style.padding = '20px';
    box.style.borderRadius = '12px';
    box.style.boxShadow = '0 10px 30px rgba(0,0,0,0.2)';
    box.style.minWidth = '320px';
    box.style.textAlign = 'center';

    const title = document.createElement('div');
    title.textContent = '봇 방지 보안 확인';
    title.style.fontWeight = '800';
    title.style.marginBottom = '12px';

    const info = document.createElement('div');
    info.textContent = '"로봇이 아닙니다" 를 체크한 뒤 계속 진행됩니다.';
    info.style.fontSize = '12px';
    info.style.color = '#4b5563';
    info.style.marginBottom = '10px';

    const captchaDiv = document.createElement('div');
    const btnWrap = document.createElement('div');
    btnWrap.style.marginTop = '12px';

    const cancelBtn = document.createElement('button');
    cancelBtn.textContent = '취소';
    cancelBtn.className = 'btn';
    cancelBtn.style.padding = '6px 12px';
    cancelBtn.onclick = () => {
      try { window.grecaptcha.reset(widgetId); } catch (_) {}
      document.body.removeChild(overlay);
      resolve(null);
    };

    btnWrap.appendChild(cancelBtn);
    box.appendChild(title);
    box.appendChild(info);
    box.appendChild(captchaDiv);
    box.appendChild(btnWrap);
    overlay.appendChild(box);
    document.body.appendChild(overlay);

    const widgetId = window.grecaptcha.render(captchaDiv, {
      sitekey: RECAPTCHA_V2_SITE_KEY,
      callback: (token) => {
        // 성공 시 토큰 반환 후 오버레이 제거
        try { window.grecaptcha.reset(widgetId); } catch (_) {}
        document.body.removeChild(overlay);
        resolve(token);
      },
      'expired-callback': () => {
        // 만료되면 그대로 유지, 사용자가 다시 체크 가능
      }
    });
  });
};

export const checkPasswordRule = (pw) => {
    if(pw.length < 6) return "비밀번호는 6자리 이상이어야 합니다.";
    if(/(1234|abcd|qwer|asdf)/i.test(pw)) return "연속된 문자열은 사용 불가합니다.";
    if(/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]+$/.test(pw)) return "마지막에 특수기호를 넣을 수 없습니다.";
    return "OK";
};