import { db } from '../config/firebase.js';
import { doc, getDoc } from 'firebase/firestore';
import { auth } from '../config/firebase.js';
import { onAuthStateChanged } from 'firebase/auth';

export const renderBlocked = () => `
  <div id="blocked-page" style="height:100vh;display:flex;flex-direction:column;justify-content:center;align-items:center;background:linear-gradient(135deg,#1a1a2e 0%,#16213e 100%);color:white;text-align:center;padding:20px;">
    <div style="background:rgba(255,255,255,0.05);padding:40px;border-radius:20px;backdrop-filter:blur(10px);border:1px solid rgba(255,255,255,0.1);max-width:500px;width:100%;">
      <i class="fa-solid fa-ban" style="font-size:5rem;color:#e74c3c;margin-bottom:20px;filter:drop-shadow(0 0 20px rgba(231,76,60,0.5));"></i>
      <h1 style="margin:0 0 15px 0;font-size:2rem;font-weight:800;">접근 차단됨</h1>
      <p style="margin:0 0 25px 0;color:#aaa;font-size:1.1rem;">귀하의 계정이 관리자에 의해 차단되었습니다.</p>
      
      <div id="ban-reason-box" style="background:rgba(231,76,60,0.1);border-left:4px solid #e74c3c;padding:20px;border-radius:8px;margin-bottom:20px;text-align:left;">
        <div style="display:flex;align-items:center;gap:10px;margin-bottom:10px;">
          <i class="fa-solid fa-triangle-exclamation" style="color:#e74c3c;"></i>
          <span style="font-weight:bold;color:#e74c3c;">차단 사유</span>
        </div>
        <p id="ban-reason-text" style="margin:0;color:#fff;font-size:1rem;line-height:1.5;">불러오는 중...</p>
      </div>
      
      <div id="ban-info-box" style="display:none;background:rgba(255,255,255,0.05);padding:15px;border-radius:8px;margin-bottom:20px;text-align:left;">
        <p id="ban-date-text" style="margin:0 0 5px 0;color:#888;font-size:0.9rem;"></p>
        <p id="ban-by-text" style="margin:0;color:#888;font-size:0.9rem;"></p>
      </div>
      
      <button onclick="window.location.hash='#login'" style="background:linear-gradient(135deg,#667eea 0%,#764ba2 100%);color:white;border:none;padding:12px 30px;border-radius:8px;cursor:pointer;font-size:1rem;font-weight:600;transition:all 0.3s;">
        <i class="fa-solid fa-arrow-left" style="margin-right:8px;"></i>로그인 페이지로 돌아가기
      </button>
    </div>
  </div>
`;

export const initBlocked = () => {
  // 사용자 인증 상태 확인 및 밴 사유 로드
  onAuthStateChanged(auth, async (user) => {
    if (!user) {
      // 로그인되지 않은 상태면 로그인 페이지로
      window.location.hash = '#login';
      return;
    }

    const uuid = user.email?.replace('@ppms.local', '');
    if (!uuid) return;

    try {
      const userRef = doc(db, 'users', uuid);
      const userSnap = await getDoc(userRef);
      
      if (userSnap.exists()) {
        const userData = userSnap.data();
        
        // 밴 사유 표시
        const banReasonText = document.getElementById('ban-reason-text');
        if (banReasonText) {
          const reason = userData.banReason || userData.ban_reason || '관리자에 의해 차단되었습니다. 자세한 내용은 관리자에게 문의하세요.';
          banReasonText.textContent = reason;
        }
        
        // 추가 정보 표시
        const banInfoBox = document.getElementById('ban-info-box');
        const banDateText = document.getElementById('ban-date-text');
        const banByText = document.getElementById('ban-by-text');
        
        if (banInfoBox && banDateText && banByText) {
          banInfoBox.style.display = 'block';
          
          // 차단 일시
          if (userData.bannedAt || userData.ban_date) {
            const banDate = userData.bannedAt?.toDate?.() || new Date(userData.ban_date);
            if (banDate) {
              banDateText.textContent = `차단 일시: ${banDate.toLocaleString('ko-KR')}`;
            }
          }
          
          // 차단 관리자
          if (userData.bannedBy || userData.ban_by) {
            banByText.textContent = `차단 관리자: ${userData.bannedBy || userData.ban_by}`;
          }
        }
      }
    } catch (error) {
      console.error('밴 정보 로드 실패:', error);
      const banReasonText = document.getElementById('ban-reason-text');
      if (banReasonText) {
        banReasonText.textContent = '차단 사유를 불러올 수 없습니다.';
      }
    }
  });
};