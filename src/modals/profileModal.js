import { db, auth } from '../config/firebase.js';
import { doc, updateDoc, deleteDoc, collection, query, where, getDocs, Timestamp, getDoc } from 'firebase/firestore';
import { updateProgressLog, finishLog, showErrorCard, escapeHtml } from '../utils/logger.js';
import { closeModal } from '../utils/dom.js';
import { updatePassword, reauthenticateWithCredential, EmailAuthProvider } from 'firebase/auth';
import CryptoJS from 'crypto-js';
import { checkPasswordRule } from '../utils/security.js';

export const renderProfileModal = () => `
  <div id="modal-profile-settings" class="modal-overlay hidden">
    <div class="modal-content" style="padding:0; overflow:hidden; max-width:480px; width:90%; border-radius:20px;">
      <!-- Header Banner -->
      <div style="position:relative; height:140px; background:linear-gradient(135deg, #667eea 0%, #764ba2 100%);">
        <button class="close-modal" style="position:absolute; top:15px; right:15px; background:rgba(255,255,255,0.9); border:none; border-radius:50%; width:36px; height:36px; cursor:pointer; display:flex; align-items:center; justify-content:center; z-index:10; transition:all 0.2s;">
          <i class="fa-solid fa-xmark" style="font-size:1.2rem; color:#333;"></i>
        </button>
        <div style="position:absolute; bottom:15px; left:20px; color:white;">
          <h2 style="margin:0; font-size:1.4rem; font-weight:800; text-shadow:0 2px 10px rgba(0,0,0,0.3);">설정</h2>
          <p style="margin:5px 0 0 0; font-size:0.85rem; opacity:0.9;">계정 및 환경 설정</p>
        </div>
      </div>
      
      <!-- Avatar -->
      <div style="position:relative; display:flex; justify-content:center; margin-top:-40px; margin-bottom:20px;">
        <img id="set-head" style="width:80px; height:80px; border-radius:50%; border:4px solid white; box-shadow:0 4px 20px rgba(0,0,0,0.15); background:white;" onerror="this.src='https://i.imgur.com/UZRe1HF.png'; this.style.padding='10px'; this.style.objectFit='contain';">
      </div>
      
      <div style="padding:0 25px 25px 25px;">
        <!-- Settings Grid -->
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px; margin-bottom:20px;">
          <!-- Dark Mode -->
          <div class="setting-item" style="background:var(--bg); padding:15px; border-radius:12px; border:1px solid var(--border); display:flex; flex-direction:column; align-items:center; gap:8px; cursor:pointer; transition:all 0.2s;" onclick="document.getElementById('set-dark').click()">
            <div style="width:40px; height:40px; border-radius:50%; background:linear-gradient(135deg, #1a1a2e 0%, #16213e 100%); display:flex; align-items:center; justify-content:center;">
              <i class="fa-solid fa-moon" style="color:#ffd700; font-size:1.1rem;"></i>
            </div>
            <span style="font-size:0.85rem; font-weight:600; color:var(--text);">다크 모드</span>
            <input type="checkbox" id="set-dark" style="width:18px; height:18px; cursor:pointer;">
          </div>
          
          <!-- Dual Login -->
          <div class="setting-item" style="background:var(--bg); padding:15px; border-radius:12px; border:1px solid var(--border); display:flex; flex-direction:column; align-items:center; gap:8px; cursor:pointer; transition:all 0.2s;" onclick="document.getElementById('set-dual').click()">
            <div style="width:40px; height:40px; border-radius:50%; background:linear-gradient(135deg, #11998e 0%, #38ef7d 100%); display:flex; align-items:center; justify-content:center;">
              <i class="fa-solid fa-clone" style="color:white; font-size:1.1rem;"></i>
            </div>
            <span style="font-size:0.85rem; font-weight:600; color:var(--text);">듀얼 로그인</span>
            <input type="checkbox" id="set-dual" style="width:18px; height:18px; cursor:pointer;">
          </div>
          
          <!-- Compact Mode -->
          <div class="setting-item" style="background:var(--bg); padding:15px; border-radius:12px; border:1px solid var(--border); display:flex; flex-direction:column; align-items:center; gap:8px; cursor:pointer; transition:all 0.2s;" onclick="document.getElementById('set-compact').click()">
            <div style="width:40px; height:40px; border-radius:50%; background:linear-gradient(135deg, #667eea 0%, #764ba2 100%); display:flex; align-items:center; justify-content:center;">
              <i class="fa-solid fa-compress" style="color:white; font-size:1.1rem;"></i>
            </div>
            <span style="font-size:0.85rem; font-weight:600; color:var(--text);">컴팩트 모드</span>
            <input type="checkbox" id="set-compact" style="width:18px; height:18px; cursor:pointer;">
          </div>
          
          <!-- Animations -->
          <div class="setting-item" style="background:var(--bg); padding:15px; border-radius:12px; border:1px solid var(--border); display:flex; flex-direction:column; align-items:center; gap:8px; cursor:pointer; transition:all 0.2s;" onclick="document.getElementById('set-anim').click()">
            <div style="width:40px; height:40px; border-radius:50%; background:linear-gradient(135deg, #f093fb 0%, #f5576c 100%); display:flex; align-items:center; justify-content:center;">
              <i class="fa-solid fa-wand-magic-sparkles" style="color:white; font-size:1.1rem;"></i>
            </div>
            <span style="font-size:0.85rem; font-weight:600; color:var(--text);">애니메이션</span>
            <input type="checkbox" id="set-anim" style="width:18px; height:18px; cursor:pointer;">
          </div>
          
          <!-- Notifications -->
          <div class="setting-item" style="background:var(--bg); padding:15px; border-radius:12px; border:1px solid var(--border); display:flex; flex-direction:column; align-items:center; gap:8px; cursor:pointer; transition:all 0.2s;" onclick="document.getElementById('set-notif').click()">
            <div style="width:40px; height:40px; border-radius:50%; background:linear-gradient(135deg, #4facfe 0%, #00f2fe 100%); display:flex; align-items:center; justify-content:center;">
              <i class="fa-solid fa-bell" style="color:white; font-size:1.1rem;"></i>
            </div>
            <span style="font-size:0.85rem; font-weight:600; color:var(--text);">알림</span>
            <input type="checkbox" id="set-notif" style="width:18px; height:18px; cursor:pointer;">
          </div>
          
          <!-- Auto Refresh -->
          <div class="setting-item" style="background:var(--bg); padding:15px; border-radius:12px; border:1px solid var(--border); display:flex; flex-direction:column; align-items:center; gap:8px; cursor:pointer; transition:all 0.2s;" onclick="document.getElementById('set-autorefresh').click()">
            <div style="width:40px; height:40px; border-radius:50%; background:linear-gradient(135deg, #fa709a 0%, #fee140 100%); display:flex; align-items:center; justify-content:center;">
              <i class="fa-solid fa-rotate" style="color:white; font-size:1.1rem;"></i>
            </div>
            <span style="font-size:0.85rem; font-weight:600; color:var(--text);">자동 새로고침</span>
            <input type="checkbox" id="set-autorefresh" style="width:18px; height:18px; cursor:pointer;">
          </div>
        </div>
        
        <!-- Font Size Slider -->
        <div style="background:var(--bg); padding:15px; border-radius:12px; border:1px solid var(--border); margin-bottom:20px;">
          <div style="display:flex; align-items:center; gap:10px; margin-bottom:10px;">
            <i class="fa-solid fa-text-height" style="color:#667eea;"></i>
            <span style="font-weight:600; color:var(--text);">글자 크기</span>
          </div>
          <div style="display:flex; align-items:center; gap:10px;">
            <span style="font-size:12px; color:#888;">작게</span>
            <input type="range" id="set-fontsize" min="12" max="20" value="14" style="flex:1;" oninput="document.getElementById('font-size-preview').style.fontSize=this.value+'px'">
            <span style="font-size:12px; color:#888;">크게</span>
          </div>
          <div id="font-size-preview" style="margin-top:10px; padding:8px; background:var(--card); border-radius:6px; text-align:center; font-size:14px;">미리보기 텍스트</div>
        </div>
        
        <!-- Language Selector -->
        <div style="background:var(--bg); padding:15px; border-radius:12px; border:1px solid var(--border); margin-bottom:20px;">
          <div style="display:flex; align-items:center; gap:10px; margin-bottom:10px;">
            <i class="fa-solid fa-globe" style="color:#667eea;"></i>
            <span style="font-weight:600; color:var(--text);">언어</span>
          </div>
          <select id="set-language" style="width:100%; padding:10px; border-radius:8px; border:1px solid var(--border); font-size:0.9rem; background:var(--card);">
            <option value="ko">한국어 (Korean)</option>
            <option value="en">English (영어)</option>
            <option value="ja">日本語 (일본어)</option>
          </select>
        </div>
        
        <!-- Save Button -->
        <button id="btn-prof-save" class="btn btn-primary" style="width:100%; margin-bottom:20px; height:48px; font-size:1rem; border-radius:12px; background:linear-gradient(135deg, #667eea 0%, #764ba2 100%); border:none; font-weight:700;">
          <i class="fa-solid fa-check" style="margin-right:8px;"></i>설정 저장
        </button>
        
        <!-- Password Section -->
        <div style="background:var(--bg); border-radius:12px; border:1px solid var(--border); overflow:hidden; margin-bottom:15px;">
          <div style="padding:15px; border-bottom:1px solid var(--border); background:rgba(106,27,154,0.05);">
            <h3 style="margin:0; font-size:0.95rem; font-weight:700; color:#6a1b9a;">
              <i class="fa-solid fa-lock" style="margin-right:8px;"></i>비밀번호 변경
            </h3>
          </div>
          <div style="padding:15px;">
            <input type="password" id="pw-current" placeholder="현재 비밀번호" style="margin-bottom:10px; width:100%; padding:12px; border-radius:8px; border:1px solid var(--border); font-size:0.9rem;">
            <input type="password" id="pw-new" placeholder="새 비밀번호" style="margin-bottom:10px; width:100%; padding:12px; border-radius:8px; border:1px solid var(--border); font-size:0.9rem;">
            <input type="password" id="pw-confirm" placeholder="새 비밀번호 확인" style="margin-bottom:12px; width:100%; padding:12px; border-radius:8px; border:1px solid var(--border); font-size:0.9rem;">
            <button id="btn-change-pw" class="btn" style="background:#6a1b9a; color:white; width:100%; height:42px; border-radius:8px; font-weight:600; border:none;">
              <i class="fa-solid fa-key" style="margin-right:6px;"></i>비밀번호 변경
            </button>
          </div>
        </div>
        
        <!-- Property Actions -->
        <div style="background:var(--bg); border-radius:12px; border:1px solid var(--border); overflow:hidden; margin-bottom:15px;">
          <div style="padding:15px; border-bottom:1px solid var(--border); background:rgba(255,152,0,0.05);">
            <h3 style="margin:0; font-size:0.95rem; font-weight:700; color:#FF9800;">
              <i class="fa-solid fa-building" style="margin-right:8px;"></i>사유지 관리
            </h3>
          </div>
          <div style="padding:15px;">
            <button id="btn-del-all" class="btn" style="background:#FF9800; color:white; font-size:0.85rem; padding:12px; border-radius:8px; border:none; font-weight:600; width:100%;">
              <i class="fa-solid fa-trash-can" style="margin-right:5px;"></i>내 사유지 일괄 삭제
            </button>
          </div>
        </div>
        
        <!-- Danger Zone -->
        <div style="background:linear-gradient(135deg, #fff5f5 0%, #fed7d7 100%); border-radius:12px; border:1px solid #feb2b2; overflow:hidden;">
          <div style="padding:15px; border-bottom:1px solid #feb2b2; background:rgba(197,48,30,0.05);">
            <h3 style="margin:0; font-size:0.95rem; font-weight:700; color:#c53030;">
              <i class="fa-solid fa-triangle-exclamation" style="margin-right:8px;"></i>위험 구역
            </h3>
          </div>
          <div style="padding:15px;">
            <p style="margin:0 0 12px 0; font-size:0.8rem; color:#666;">계정을 영구적으로 삭제합니다. 이 작업은 되돌릴 수 없습니다.</p>
            <button id="btn-quit" class="btn" style="background:#c53030; color:white; width:100%; height:42px; border-radius:8px; font-weight:600; border:none;">
              <i class="fa-solid fa-user-xmark" style="margin-right:6px;"></i>계정 영구 탈퇴
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
`;

export const initProfileModal = async (userData = null) => {
  if(!auth.currentUser) return;
  const uid = auth.currentUser.email.split('@')[0];
  
  // Load profile image from Firestore first, fallback to Minotar
  const loadProfileImage = async () => {
    try {
      const userDoc = await getDoc(doc(db, 'users', uid));
      if (userDoc.exists()) {
        const data = userDoc.data();
        // Check for custom profile image
        if (data.profileImage) {
          document.getElementById('set-head').src = data.profileImage;
          return;
        }
      }
    } catch (e) {
      console.warn('Failed to load custom profile image:', e);
    }
    // Fallback to Minotar
    document.getElementById('set-head').src = `https://minotar.net/helm/${uid}/100.png`;
  };
  
  await loadProfileImage();

  // Load existing settings
  let settings = userData?.settings || {};
  if (!userData) {
    try {
      const userDoc = await getDoc(doc(db, 'users', uid));
      if (userDoc.exists()) {
        settings = userDoc.data().settings || {};
      }
    } catch (e) {
      console.error('Error loading settings:', e);
    }
  }
  
  // Apply loaded settings to UI
  document.getElementById('set-dark').checked = settings.dark || false;
  document.getElementById('set-dual').checked = settings.dual || false;
  document.getElementById('set-compact').checked = settings.compact || false;
  document.getElementById('set-anim').checked = settings.animations !== false; // default true
  document.getElementById('set-notif').checked = settings.notifications !== false; // default true
  document.getElementById('set-autorefresh').checked = settings.autoRefresh || false;
  document.getElementById('set-fontsize').value = settings.fontSize || 14;
  document.getElementById('set-language').value = settings.language || 'ko';
  document.getElementById('font-size-preview').style.fontSize = (settings.fontSize || 14) + 'px';
  
  // Apply settings immediately to body
  document.body.classList.toggle('dark-mode', settings.dark || false);
  document.body.classList.toggle('compact-mode', settings.compact || false);
  document.body.classList.toggle('no-animations', settings.animations === false);
  document.documentElement.style.setProperty('--base-font-size', (settings.fontSize || 14) + 'px');

  // Setup font slider live preview
  const fontSlider = document.getElementById('set-fontsize');
  const fontPreview = document.getElementById('font-size-preview');
  if (fontSlider && fontPreview) {
    fontSlider.oninput = (e) => {
      const value = e.target.value;
      fontPreview.style.fontSize = value + 'px';
    };
  }

  document.getElementById('btn-prof-save').onclick = async () => {
    updateProgressLog("설정", "데이터 동기화 중...", "secure", 50);
    const dark = document.getElementById('set-dark').checked;
    const compact = document.getElementById('set-compact').checked;
    const animations = document.getElementById('set-anim').checked;
    const fontSize = parseInt(document.getElementById('set-fontsize').value) || 14;
    
    // Apply settings immediately
    document.body.classList.toggle('dark-mode', dark);
    document.body.classList.toggle('compact-mode', compact);
    document.body.classList.toggle('no-animations', !animations);
    document.documentElement.style.setProperty('--base-font-size', fontSize + 'px');
    
    const newSettings = {
      dark,
      dual: document.getElementById('set-dual').checked,
      compact,
      animations,
      notifications: document.getElementById('set-notif').checked,
      autoRefresh: document.getElementById('set-autorefresh').checked,
      fontSize,
      language: document.getElementById('set-language').value
    };
    
    await updateDoc(doc(db, "users", uid), { settings: newSettings });
    finishLog("설정", "저장 완료", "success");
  };

  document.getElementById('btn-del-all').onclick = async () => {
    if(!confirm("전부 삭제합니까?")) return;
    const snap = await getDocs(query(collection(db, "properties"), where("ownerUuid", "==", uid)));
    for(let doc of snap.docs) await deleteDoc(doc.ref);
    finishLog("삭제", "완료", "success"); window.loadData();
  };

  document.getElementById('btn-quit').onclick = async () => {
    if(confirm("영구 탈퇴됩니다. 진행?")) { await deleteDoc(doc(db, "users", uid)); auth.signOut(); }
  };

  // 비밀번호 변경 처리
  const btnChange = document.getElementById('btn-change-pw');
  if(btnChange) {
    btnChange.onclick = async () => {
      const cur = document.getElementById('pw-current').value || '';
      const nxt = document.getElementById('pw-new').value || '';
      const conf = document.getElementById('pw-confirm').value || '';
      if(!cur || !nxt || !conf) return showErrorCard('비밀번호','PW_EMPTY','모든 필드를 입력하세요');
      if(nxt !== conf) return showErrorCard('비밀번호','PW_MISMATCH','새 비밀번호가 일치하지 않습니다');
      const rule = checkPasswordRule(nxt); 
      if(rule !== 'OK') {
        let errorCode = "PW_INVALID";
        if (rule.includes("6자리")) errorCode = "PW_TOO_SHORT";
        else if (rule.includes("연속된 문자")) errorCode = "PW_WEAK_SEQUENCE";
        else if (rule.includes("특수기호")) errorCode = "PW_INVALID_CHARS";
        return showErrorCard('비밀번호', errorCode, rule);
      }
      updateProgressLog('비밀번호','재인증 중...', 'secure', 30);
      try {
        const user = auth.currentUser;
        if(!user) return showErrorCard('비밀번호','AUTH','로그인된 사용자 없음');
        const cred = EmailAuthProvider.credential(user.email, cur);
        await reauthenticateWithCredential(user, cred);
        await updatePassword(user, nxt);
        finishLog('비밀번호','변경 완료', 'success');
        document.getElementById('pw-current').value = '';
        document.getElementById('pw-new').value = '';
        document.getElementById('pw-confirm').value = '';
      } catch(e) { 
        console.error('Change password error', e); 
        if(e.code === 'auth/wrong-password') {
          showErrorCard('비밀번호','WRONG_PASSWORD', '현재 비밀번호가 일치하지 않습니다');
        } else if(e.code === 'auth/weak-password') {
          showErrorCard('비밀번호','WEAK_PASSWORD', '비밀번호가 너무 약합니다 (최소 6자)');
        } else {
          showErrorCard('비밀번호','ERR', escapeHtml(e.message || '변경 실패')); 
        }
      }
    };
  }
};