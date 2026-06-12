import { auth, db } from '../config/firebase.js';
import { signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut } from 'firebase/auth';
import { doc, setDoc, getDoc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { updateProgressLog, finishLog, showErrorCard, escapeHtml } from '../utils/logger.js';
import { checkPasswordRule, executeCaptcha, executeCaptchaV2 } from '../utils/security.js';
import { fetchUUID } from '../utils/api.js';
import { checkTermsUpdate, updateUserAcceptedTermsVersion, getLatestTermsVersion, getTermsContent } from '../utils/termsManager.js';
import { renderAuthFooter } from '../components/authFooter.js';
import adviceQuotes from '../../_advices.ts';
import CryptoJS from 'crypto-js';

export const renderAuth = () => `
  <div class="auth-wrapper" style="display:flex; height:100vh; width:100%; background:var(--bg); overflow:hidden; position:relative;">
    <style>
      .auth-left { 
        flex:1; 
        position:relative; 
        overflow:hidden; 
        background: linear-gradient(135deg, #667eea 0%, #764ba2 50%, #f093fb 100%);
        display: flex;
        flex-direction: column;
        justify-content: center;
        align-items: center;
      }
      .auth-left::before {
        content: '';
        position: absolute;
        inset: 0;
        background: radial-gradient(circle at 30% 70%, rgba(255,255,255,0.1) 0%, transparent 50%),
                    radial-gradient(circle at 70% 30%, rgba(255,192,203,0.2) 0%, transparent 40%);
        animation: shimmer 8s ease-in-out infinite;
      }
      @keyframes shimmer {
        0%, 100% { opacity: 0.5; transform: scale(1); }
        50% { opacity: 0.8; transform: scale(1.1); }
      }
      .auth-logo-container {
        position: relative;
        z-index: 10;
        text-align: center;
        animation: float 6s ease-in-out infinite;
      }
      @keyframes float {
        0%, 100% { transform: translateY(0) rotate(0deg); }
        25% { transform: translateY(-15px) rotate(2deg); }
        50% { transform: translateY(-5px) rotate(0deg); }
        75% { transform: translateY(-20px) rotate(-2deg); }
      }
      .auth-logo {
        width: 450px;
        height: auto;
        filter: drop-shadow(0 10px 40px rgba(0,0,0,0.3)) drop-shadow(0 0 60px rgba(255,192,203,0.4));
        border-radius: 20px;
        border: 3px solid rgba(255,255,255,0.3);
        backdrop-filter: blur(10px);
      }
      .auth-advice {
        position: absolute;
        bottom: 80px;
        left: 50%;
        transform: translateX(-50%);
        color: rgba(255,255,255,0.95);
        font-size: 1rem;
        font-weight: 400;
        max-width: 80%;
        text-align: center;
        line-height: 1.6;
        text-shadow: 0 2px 10px rgba(0,0,0,0.3);
        animation: fadeInUp 2s ease-out;
        z-index: 10;
      }
      .auth-source {
        position: absolute;
        bottom: 10px;
        right: 10px;
        font-size: 8px;
        color: rgba(255,255,255,0.3);
        text-decoration: none;
        z-index: 100;
      }
      .auth-source:hover {
        color: rgba(255,255,255,0.6);
      }
      .auth-refresh {
        position: absolute;
        bottom: 10px;
        right: 45px;
        font-size: 10px;
        color: rgba(255,255,255,0.4);
        background: transparent;
        border: none;
        cursor: pointer;
        z-index: 100;
        padding: 0;
      }
      .auth-refresh:hover {
        color: rgba(255,255,255,0.8);
        transform: rotate(180deg);
        transition: 0.3s;
      }
      .auth-tagline {
        margin-top: 30px;
        color: rgba(255,255,255,0.9);
        font-size: 1.2rem;
        font-weight: 300;
        letter-spacing: 3px;
        text-shadow: 0 2px 10px rgba(0,0,0,0.3);
        animation: fadeInUp 2s ease-out;
      }
      @keyframes fadeInUp {
        from { opacity: 0; transform: translateY(30px); }
        to { opacity: 1; transform: translateY(0); }
      }
      .auth-right { flex:1; display:flex; justify-content:center; align-items:center; background:var(--bg); padding:20px; }
      .auth-form-container { width:450px; text-align:center; }
      .auth-title { margin-bottom:25px; font-weight:900; color:var(--primary); }
      @media (max-width: 767px) {
        .auth-left { display:none !important; }
        .auth-right { width:100% !important; padding:20px !important; background:var(--bg) !important; }
        .auth-form-container { width:100% !important; max-width:400px !important; }
        .auth-title { color:var(--primary) !important; }
      }
    </style>
    <div class="auth-left">
      <div id="mosaic-container" style="position:absolute; inset:0; opacity:0.2;"></div>
      <div class="auth-logo-container">
        <img src="${import.meta.env.VITE_LOGO_URL || 'https://i.imgur.com/K3mJv5t.png'}" alt="PPMS Logo" class="auth-logo">
      </div>
      <p class="auth-advice" id="auth-advice">Loading advice...</p>
      <button id="btn-refresh-advice" class="auth-refresh" title="새로고침">↻</button>
      <a href="https://github.com/gwongibeom/korean-advice-open-api/blob/main/api/_advices.ts" target="_blank" class="auth-source">source</a>
    </div>
    <div class="auth-right">
      <div class="auth-form-container">
        <h2 class="auth-title" id="auth-title">PPMS LOGIN</h2>
        <div style="display:flex; gap:10px; margin-bottom:15px; align-items:center;">
          <input type="text" id="auth-id" placeholder="Minecraft Nickname" style="margin:0; flex:1;">
          <img id="auth-head" src="https://minotar.net/helm/MHF_Question/45.png" style="width:45px; height:45px; border-radius:10px; border:2px solid var(--border); display:none;">
          <button id="btn-lookup" class="btn" style="width:70px; padding:0; height:45px; background:#f1f3f5; color:#555;">조회</button>
        </div>
        <input type="password" id="auth-pw" placeholder="Password">
        <div id="signup-area" class="hidden">
          <div style="display:flex; align-items:center; gap:10px; margin-bottom:15px; padding:8px; background:#f8f9fa; border-radius:8px; border:1px solid var(--border);">
            <label style="display:flex; align-items:center; gap:8px; cursor:pointer; flex:1;">
              <input type="checkbox" id="auth-tos" style="width:auto; margin:0;">
              <span style="font-size:12px; color:#666;">[이용약관] [필수]</span>
            </label>
            <button id="btn-view-tos" class="btn" style="padding:6px 12px; font-size:11px;">보기</button>
          </div>
        </div>
        <button id="btn-submit" class="btn btn-primary" style="width:100%;">접속하기</button>
        <button id="btn-toggle" class="btn btn-text" style="margin-top:10px; width:100%;">신규 가입</button>
        <div class="auth-footer" style="margin-top:20px;">${renderAuthFooter()}</div>
      </div>
    </div>
  </div>
`;

export const initAuth = () => {
  // Initialize floating mosaic
  const generateMosaic = async () => {
    const container = document.getElementById('mosaic-container');
    if (!container) return;
    try {
      const { collection, getDocs, query, orderBy } = await import('firebase/firestore');
      const { db } = await import('../config/firebase.js');
      const snap = await getDocs(query(collection(db, "properties"), orderBy("createdAt", "desc")));
      const items = [];
      snap.forEach(d => items.push(Object.assign({ id: d.id }, d.data())));
      container.innerHTML = '';
      items.slice(0, 15).forEach(() => {
        const item = document.createElement('div');
        const hue = Math.random() * 360;
        const size = Math.random() * 60 + 40;
        item.style.cssText = `width:${size}px;height:${size}px;background:linear-gradient(135deg,hsla(${hue},70%,60%,0.9),hsla(${hue+30},70%,40%,0.7));border-radius:${Math.random()*15+5}px;position:absolute;left:${Math.random()*90}%;top:${Math.random()*90}%;transform:translate(-50%,-50%);animation:float ${Math.random()*4+3}s ease-in-out infinite;`;
        container.appendChild(item);
      });
    } catch (e) { console.warn('Mosaic failed:', e); }
  };
  generateMosaic();

  const fetchAdvice = () => {
    const adviceEl = document.getElementById('auth-advice');
    if (!adviceEl) return;
    const randomQuote = adviceQuotes[Math.floor(Math.random() * adviceQuotes.length)];
    const spaces50 = ' '.repeat(50);
    adviceEl.innerHTML = `${randomQuote.message}<br>${spaces50}-${randomQuote.author}`;
  };
  fetchAdvice();

  // 명언 새로고침 버튼
  document.getElementById('btn-refresh-advice')?.addEventListener('click', () => {
    fetchAdvice();
  });

  let isSignup = false;
  
  const getElements = () => ({
    title: document.getElementById('auth-title'),
    submit: document.getElementById('btn-submit'),
    toggle: document.getElementById('btn-toggle'),
    id: document.getElementById('auth-id'),
    pw: document.getElementById('auth-pw'),
    lookup: document.getElementById('btn-lookup'),
    head: document.getElementById('auth-head'),
    signupArea: document.getElementById('signup-area'),
    tos: document.getElementById('auth-tos')
  });

  const setupHandlers = () => {
    const el = getElements();
    
    if (el.toggle) {
      el.toggle.onclick = () => {
        isSignup = !isSignup;
        if (el.title) el.title.innerText = isSignup ? "PPMS SIGNUP" : "PPMS LOGIN";
        if (el.submit) el.submit.innerText = isSignup ? "가입 및 암호화 전송" : "접속하기";
        if (el.signupArea) el.signupArea.classList.toggle('hidden', !isSignup);
      };
    }

    if (el.lookup) {
      el.lookup.onclick = async () => {
        const val = el.id?.value.trim();
        if (!val) return;
        const pd = await fetchUUID(val);
        if (pd && el.head && el.id) {
          el.head.src = `https://minotar.net/helm/${pd.uuid}/45.png`;
          el.head.style.display = 'block';
          el.head.dataset.uuid = pd.uuid;
          el.id.value = pd.name;
        }
      };
    }

    if (el.submit) {
      el.submit.onclick = async () => {
        const uuid = el.head?.dataset.uuid;
        const username = el.id?.value;
        let pw = el.pw?.value;
        
        if (!uuid || !pw) return showErrorCard("입력", "EMPTY", "조회 및 비번 필수");
        if (isSignup) {
          if (!el.tos?.checked) return showErrorCard("가입", "TOS", "약관 동의 필요");
          const rule = checkPasswordRule(pw);
          if (rule !== "OK") return showErrorCard("보안", "PW_INVALID", rule);
        }

        const t = await executeCaptcha(isSignup ? 'signup' : 'login');
        if (!t) return showErrorCard("보안", "RECAPTCHA_V3", "보안 확인 필요");
        
        // 로그인 시 2.5 CAPTCHA (v2 체크박스) 추가 검증
        if (!isSignup) {
          const t2 = await executeCaptchaV2();
          if (!t2) return showErrorCard("보안", "RECAPTCHA_V2", "캡차 인증 필요");
        }
        
        const hash = CryptoJS.SHA256(pw).toString();
        const email = `${uuid}@ppms.local`;

        try {
          if (isSignup) {
            await createUserWithEmailAndPassword(auth, email, hash);
            // Admin role is assigned only through server-side/admin panel, not client-side
            const isAdmin = false;
            const termsVersion = await getLatestTermsVersion();
            await setDoc(doc(db, "users", uuid), {
              uuid, username, role: isAdmin ? "admin" : "user",
              joinDate: serverTimestamp(), banned: false, lastIp: "",
              acceptedTermsVersion: termsVersion, acceptedTermsAt: serverTimestamp()
            });
            await signOut(auth);
            finishLog("가입", "성공! 로그인하세요", "success");
            setTimeout(() => el.toggle?.click(), 1000);
          } else {
            // Login
            try {
              await signInWithEmailAndPassword(auth, email, hash);
            } catch (authError) {
              showErrorCard("인증", authError.code || 'AUTH_FAILED', "이메일 또는 비밀번호 불일치");
              return;
            }

            try {
              // IP 가져오기 - 여러 소스에서 시도
              let ip = null;
              const ipSources = [
                'https://api.ipify.org?format=json',
                'https://ipinfo.io/json',
                'https://api64.ipify.org?format=json'
              ];
              
              for (const source of ipSources) {
                try {
                  const ipRes = await fetch(source, { timeout: 5000 });
                  if (ipRes.ok) {
                    const data = await ipRes.json();
                    ip = data.ip || (source.includes('ipinfo') ? data.ip : null);
                    if (ip) break;
                  }
                } catch (e) {
                  console.warn(`IP fetch failed from ${source}:`, e);
                }
              }
              
              if (!ip) {
                console.warn('Could not fetch IP from any source');
                ip = 'unknown';
              }
              
              const userRef = doc(db, "users", uuid);
              const userSnap = await getDoc(userRef);
              
              // BANNED CHECK
              if (userSnap.exists() && userSnap.data().banned === true) {
                await signOut(auth);
                showErrorCard('접근', 'BANNED', '접근이 차단된 계정입니다. 관리자에게 문의하세요.');
                return;
              }
              
              // TERMS CHECK
              console.log('[DEBUG] ===== TERMS CHECK START =====');
              console.log('[DEBUG] UUID:', uuid);
              const termsCheck = await checkTermsUpdate(uuid);
              console.log('[DEBUG] termsCheck result:', termsCheck);
              
              if (termsCheck.needsUpdate) {
                console.log('[DEBUG] Terms update needed, showing modal');
                // 약관 내용 로드
                const termsData = await getTermsContent();
                let termsContentHtml = '';
                
                if (termsData && termsData.content) {
                  termsContentHtml = termsData.content;
                } else if (termsData && termsData.items && Array.isArray(termsData.items)) {
                  termsContentHtml = '<ol style="padding-left:20px;margin:0;">' + 
                    termsData.items.map(item => 
                      `<li style="margin-bottom:10px;line-height:1.6;"><strong style="color:#444;">${escapeHtml(item.title)}:</strong> <span style="color:#666;">${escapeHtml(item.content)}</span></li>`
                    ).join('') + 
                    '</ol>';
                } else {
                  // 기본 약관 내용 (DB에 없을 경우)
                  termsContentHtml = `
                    <div style="background:#f8f9fa;padding:15px;border-radius:8px;margin-bottom:15px;">
                      <h4 style="margin:0 0 10px 0;color:#2c3e50;">📋 PPMS 이용 약관 v${termsCheck.latestVersion}</h4>
                      <ol style="padding-left:20px;margin:0;line-height:1.8;">
                        <li><strong>서비스 이용:</strong> 본 시스템은 마인크래프트 사유지 관리를 위한 도구입니다. 정해진 규칙에 따라 사용해야 합니다.</li>
                        <li><strong>계정 보안:</strong> 계정 정보는 안전하게 관리되어야 하며, 타인에게 공유해서는 안 됩니다.</li>
                        <li><strong>사유지 등록:</strong> 실제 존재하는 영역만 등록 가능하며, 타인의 영역을 무단으로 등록할 수 없습니다.</li>
                        <li><strong>데이터 보관:</strong> 사유지 정보는 시스템에 안전하게 저장되며, 서버 관리자가 확인할 수 있습니다.</li>
                        <li><strong>이용 제한:</strong> 시스템을 악용하거나 부정 사용 시 이용이 제한될 수 있습니다.</li>
                        <li><strong>약관 변경:</strong> 약관은 필요에 따라 변경될 수 있으며, 변경 시 사전 공지됩니다.</li>
                      </ol>
                    </div>
                  `;
                }
                
                console.log('[DEBUG] Creating terms modal HTML');
                const modalHtml = `
                  <div id="terms-update-modal" style="position:fixed;inset:0;background:rgba(0,0,0,0.8);z-index:10000;display:flex;justify-content:center;align-items:center;">
                    <div style="background:white;padding:30px;border-radius:15px;max-width:600px;width:90%;max-height:80vh;display:flex;flex-direction:column;">
                      <h2 style="margin:0 0 15px 0;">📋 이용 약관 동의</h2>
                      <p style="color:#666;margin:0 0 15px 0;">버전: ${termsCheck.latestVersion} | 아래 약관을 읽고 동의해주세요.</p>
                      <div id="terms-content-display" style="flex:1;overflow-y:auto;border:1px solid #e0e0e0;border-radius:8px;padding:20px;margin-bottom:20px;max-height:50vh;font-size:13px;line-height:1.6;text-align:left;">
                        ${termsContentHtml}
                      </div>
                      <div style="display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap;">
                        <button id="decline-terms" style="padding:12px 24px;background:#dc3545;color:white;border:none;border-radius:5px;cursor:pointer;font-weight:600;">동의 안함 (로그아웃)</button>
                        <button id="accept-terms" style="padding:12px 24px;background:#28a745;color:white;border:none;border-radius:5px;cursor:pointer;font-weight:600;">동의합니다</button>
                      </div>
                    </div>
                  </div>
                `;
                document.body.insertAdjacentHTML('beforeend', modalHtml);
                console.log('[DEBUG] Modal HTML inserted into body');
                
                // Verify modal exists
                const modalEl = document.getElementById('terms-update-modal');
                console.log('[DEBUG] Modal element exists:', !!modalEl);
                
                const accepted = await new Promise((resolve) => {
                  console.log('[DEBUG] Promise started, looking for buttons...');
                  const acceptBtn = document.getElementById('accept-terms');
                  const declineBtn = document.getElementById('decline-terms');
                  
                  console.log('[DEBUG] acceptBtn found:', !!acceptBtn);
                  console.log('[DEBUG] declineBtn found:', !!declineBtn);
                  
                  if (!acceptBtn || !declineBtn) {
                    console.error('[DEBUG] Buttons not found!');
                    resolve(false);
                    return;
                  }
                  console.log('[DEBUG] Both buttons found, attaching listeners');
                  
                  acceptBtn.addEventListener('click', async () => {
                    console.log('[DEBUG] === ACCEPT BUTTON CLICKED ===');
                    try {
                      acceptBtn.disabled = true;
                      acceptBtn.textContent = '처리 중...';
                      
                      console.log('[DEBUG] Calling updateUserAcceptedTermsVersion with:', { uuid, version: termsCheck.latestVersion });
                      const result = await updateUserAcceptedTermsVersion(uuid, termsCheck.latestVersion);
                      
                      console.log('[DEBUG] updateUserAcceptedTermsVersion returned:', result);
                      
                      if (result) {
                        console.log('[DEBUG] Terms update SUCCESS, removing modal');
                        document.getElementById('terms-update-modal')?.remove();
                        console.log('[DEBUG] Resolving promise with TRUE');
                        resolve(true);
                      } else {
                        throw new Error('약관 동의 저장 실패');
                      }
                    } catch (error) {
                      console.error('[DEBUG] ERROR in accept handler:', error);
                      console.error('[DEBUG] Error details:', error.message, error.stack);
                      alert('약관 동의 저장에 실패했습니다. 다시 시도해주세요.');
                      acceptBtn.disabled = false;
                      acceptBtn.textContent = '동의합니다';
                    }
                  });
                  
                  declineBtn.addEventListener('click', async () => {
                    await signOut(auth);
                    document.getElementById('terms-update-modal')?.remove();
                    window.location.hash = '#login';
                    resolve(false);
                  });
                });
                
                console.log('[DEBUG] Promise resolved, accepted =', accepted);
                if (!accepted) {
                  console.log('[DEBUG] Terms not accepted, returning');
                  return;
                }
                console.log('[DEBUG] Terms accepted, continuing...');
              } else {
                console.log('[DEBUG] Terms update NOT needed, userVersion:', termsCheck.userVersion, 'latestVersion:', termsCheck.latestVersion);
              }
              console.log('[DEBUG] ===== TERMS CHECK END =====');

              // IP 업데이트 - lastIp 필드에 명확히 저장
              await updateDoc(userRef, { 
                lastIp: ip, 
                lastLogin: serverTimestamp(),
                lastLoginIp: ip // 백업 필드
              });
              console.log(`[IP Recorded] User ${uuid} logged in from ${ip}`);
              
              initSessionTimer();
              finishLog("인증", "승인됨", "success");
              window.location.hash = '#home';
            } catch (err) {
              console.warn('Post-login error:', err);
              initSessionTimer();
              finishLog("인증", "승인됨 (일부 제한)", "success");
              window.location.hash = '#home';
            }
          }
        } catch (e) {
          showErrorCard("인증", e.code || 'UNKNOWN', "처리 중 오류 발생");
        }
      };
    }
  };

  setupHandlers();
  window.addEventListener('resize', setupHandlers);

  const initSessionTimer = () => {
    window.sessionStartTime = Date.now();
    window.sessionTimeout = 60 * 60 * 1000;
    window.sessionWarningShown = false;
    localStorage.setItem('sessionStartTime', String(window.sessionStartTime));
    localStorage.setItem('sessionTimeout', String(window.sessionTimeout));
    localStorage.removeItem('sessionWarningShown');
    
    window.checkSessionTimeout = () => {
      const remaining = window.sessionTimeout - (Date.now() - window.sessionStartTime);
      if (remaining <= 0) {
        showErrorCard('세션', 'TIMEOUT', '60분 경과로 자동 로그아웃됩니다.');
        setTimeout(() => { signOut(auth); window.location.hash = '#login'; window.location.reload(); }, 2000);
        return;
      }
      if (remaining <= 5 * 60 * 1000 && !window.sessionWarningShown) {
        window.sessionWarningShown = true;
        localStorage.setItem('sessionWarningShown', 'true');
        showErrorCard('세션', 'WARNING', `로그인 후 ${Math.ceil(remaining / 60000)}분 남았습니다.`);
      }
    };
    
    if (window.sessionTimer) clearInterval(window.sessionTimer);
    window.sessionTimer = setInterval(window.checkSessionTimeout, 60 * 1000);
    finishLog("시스템", "세션 타이머 시작 (60분)", "success");
  };

  const existingStart = localStorage.getItem('sessionStartTime');
  const existingTimeout = localStorage.getItem('sessionTimeout');
  if (existingStart && existingTimeout) {
    window.sessionStartTime = parseInt(existingStart);
    window.sessionTimeout = parseInt(existingTimeout);
    window.sessionWarningShown = localStorage.getItem('sessionWarningShown') === 'true';
    if (window.sessionTimer) clearInterval(window.sessionTimer);
    window.sessionTimer = setInterval(window.checkSessionTimeout, 60 * 1000);
  }

  finishLog("인증", "승인됨", "success");
};
