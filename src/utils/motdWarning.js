/**
 * MOTD Update/Delete Warning System
 * Displays warnings for announcements and terms management
 */

import { showErrorCard, finishLog } from './logger.js';
import { customConfirm } from './dialog.js';

/**
 * Show warning for terms modification
 */
export const showTermsWarning = async () => {
  const warningHTML = `
    <div style="
      background: linear-gradient(135deg, #ef4444 0%, #dc2626 100%);
      color: white;
      padding: 20px;
      border-radius: 12px;
      margin-bottom: 20px;
      box-shadow: 0 4px 20px rgba(239, 68, 68, 0.3);
    ">
      <div style="display: flex; align-items: center; gap: 15px; margin-bottom: 15px;">
        <div style="font-size: 32px;">⚠️</div>
        <div>
          <div style="font-weight: 800; font-size: 18px;">중요 경고</div>
          <div style="font-size: 14px; opacity: 0.9;">Terms of Service 변경 알림</div>
        </div>
      </div>
      
      <div style="
        background: rgba(255,255,255,0.15);
        padding: 15px;
        border-radius: 8px;
        margin-bottom: 15px;
        font-size: 14px;
        line-height: 1.6;
      ">
        <strong>주의:</strong> 이용약관을 수정하려고 합니다.<br><br>
        
        <strong>사용자 알림 방식:</strong><br>
        • 공지사항에 <strong style="color: #fde047;">[중요] 이용약관 변경 안내</strong> 제목으로 자동 생성됨<br>
        • 수정된 약관은 <strong style="color: #fde047;">로그인 시 팝업</strong>으로 표시됨<br>
        • 사용자는 <strong style="color: #fde047;">동의 버튼</strong>을 눌러야 서비스 이용 가능<br>
        • 약관 버전이 자동으로 증가 (v1.0 → v1.1)<br><br>
        
        <strong style="color: #fde047;">⚡ 이 작업은 되돌릴 수 없습니다!</strong>
      </div>
      
      <div style="font-size: 12px; opacity: 0.8;">
        <i class="fa-solid fa-info-circle"></i> 
        계속하려면 아래 "저장" 버튼을 누르세요.
      </div>
    </div>
  `;
  
  return warningHTML;
};

/**
 * Show warning for announcement deletion
 */
export const showDeleteWarning = (itemType = '공지사항') => {
  const warningHTML = `
    <div style="
      background: linear-gradient(135deg, #ef4444 0%, #dc2626 100%);
      color: white;
      padding: 20px;
      border-radius: 12px;
      margin-bottom: 20px;
      box-shadow: 0 4px 20px rgba(239, 68, 68, 0.3);
      animation: shake 0.5s ease-in-out;
    ">
      <div style="display: flex; align-items: center; gap: 15px; margin-bottom: 15px;">
        <div style="font-size: 32px;">🗑️</div>
        <div>
          <div style="font-weight: 800; font-size: 18px;">삭제 확인</div>
          <div style="font-size: 14px; opacity: 0.9;">${itemType} 영구 삭제</div>
        </div>
      </div>
      
      <div style="
        background: rgba(255,255,255,0.15);
        padding: 15px;
        border-radius: 8px;
        margin-bottom: 15px;
        font-size: 14px;
        line-height: 1.6;
      ">
        <strong>삭제 대상:</strong> ${itemType}<br><br>
        
        <strong style="color: #fde047;">⚠️ 경고: 이 작업은 되돌릴 수 없습니다!</strong><br><br>
        
        삭제된 ${itemType}은 복구할 수 없으며,<br>
        관련 데이터가 영구적으로 제거됩니다.
      </div>
      
      <div style="
        background: rgba(0,0,0,0.2);
        padding: 10px;
        border-radius: 6px;
        font-size: 12px;
      ">
        <i class="fa-solid fa-exclamation-triangle"></i>
        계속하시겠습니까?
      </div>
    </div>
    
    <style>
      @keyframes shake {
        0%, 100% { transform: translateX(0); }
        10%, 30%, 50%, 70%, 90% { transform: translateX(-3px); }
        20%, 40%, 60%, 80% { transform: translateX(3px); }
      }
    </style>
  `;
  
  return warningHTML;
};

/**
 * Show terms modification confirmation dialog
 */
export const confirmTermsModification = async () => {
  const confirmed = await customConfirm(
    '이용약관 수정 확인',
    `이용약관을 수정하면 다음과 같이 처리됩니다:

1. 공지사항에 자동으로 [중요] 이용약관 변경 안내 게시됨
2. 모든 사용자는 로그인 시 변경된 약관 팝업을 보게 됨
3. 사용자는 동의 버튼을 눌러야 서비스 이용 가능
4. 약관 버전이 자동으로 증가함 (v1.0 → v1.1)

⚠️ 이 작업은 되돌릴 수 없습니다!

계속하시겠습니까?`,
    true // requires explicit confirmation
  );
  
  return confirmed;
};

/**
 * Create terms change announcement
 */
export const createTermsChangeAnnouncement = async (db, version, adminName) => {
  try {
    const { addDoc, collection, serverTimestamp } = await import('firebase/firestore');
    
    await addDoc(collection(db, 'announcements'), {
      title: '[중요] 이용약관 변경 안내',
      message: `안녕하세요, PPMS 관리자입니다.

이용약관이 개정되어 안내드립니다.

◆ 변경 일시: ${new Date().toLocaleString('ko-KR')}
◆ 변경 버전: ${version}
◆ 주요 변경 내용: 서비스 이용 조건 개선

새로운 이용약관은 로그인 시 확인하실 수 있으며,
동의하셔야 서비스 이용이 가능합니다.

변경된 약관에 동의하지 않으실 경우,
서비스 이용이 제한될 수 있습니다.

감사합니다.

- PPMS 운영팀`,
      createdAt: serverTimestamp(),
      author: adminName || '관리자',
      priority: 'high',
      category: 'terms'
    });
    
    finishLog('약관', '변경 알림 공지사항 생성됨', 'success');
    return true;
  } catch (e) {
    console.error('[MOTD] Failed to create announcement:', e);
    return false;
  }
};

/**
 * Show announcement deletion warning with details
 */
export const confirmAnnouncementDeletion = async (announcementTitle) => {
  const confirmed = await customConfirm(
    '공지사항 삭제 확인',
    `다음 공지사항을 삭제하려고 합니다:

제목: "${announcementTitle || '(제목 없음)'}"

⚠️ 경고:
• 이 작업은 되돌릴 수 없습니다
• 삭제된 공지사항은 복구할 수 없습니다
• 모든 사용자에게서 해당 공지가 즉시 제거됩니다

계속하시겠습니까?`,
    true
  );
  
  return confirmed;
};

/**
 * Display inline warning banner in admin panel
 */
export const renderWarningBanner = (type = 'terms') => {
  if (type === 'terms') {
    return `
      <div id="terms-warning-banner" style="
        background: linear-gradient(90deg, #ef4444, #f97316);
        color: white;
        padding: 12px 20px;
        border-radius: 8px;
        margin-bottom: 20px;
        display: flex;
        align-items: center;
        gap: 12px;
        font-size: 14px;
      ">
        <i class="fa-solid fa-triangle-exclamation" style="font-size: 18px;"></i>
        <div>
          <strong>경고:</strong> 이용약관 수정 시 모든 사용자에게 알림이 전송되며, 
          사용자는 새로운 약관에 동의해야 서비스 이용이 가능합니다.
        </div>
      </div>
    `;
  }
  
  if (type === 'delete') {
    return `
      <div id="delete-warning-banner" style="
        background: linear-gradient(90deg, #dc2626, #ef4444);
        color: white;
        padding: 12px 20px;
        border-radius: 8px;
        margin-bottom: 20px;
        display: flex;
        align-items: center;
        gap: 12px;
        font-size: 14px;
      ">
        <i class="fa-solid fa-trash-can" style="font-size: 18px;"></i>
        <div>
          <strong>주의:</strong> 삭제된 항목은 복구할 수 없습니다. 신중하게 선택하세요.
        </div>
      </div>
    `;
  }
  
  return '';
};

export default {
  showTermsWarning,
  showDeleteWarning,
  confirmTermsModification,
  createTermsChangeAnnouncement,
  confirmAnnouncementDeletion,
  renderWarningBanner
};
