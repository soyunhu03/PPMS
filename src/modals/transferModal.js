import { db } from '../config/firebase.js';
import { collection, addDoc } from 'firebase/firestore';
import { updateProgressLog, finishLog, showErrorCard, escapeHtml } from '../utils/logger.js';
import { fetchUUID } from '../utils/api.js';
import { closeModal } from '../utils/dom.js';
import { executeCaptchaV2 } from '../utils/security.js';

export const renderTransferModal = () => `
  <div id="modal-transfer" class="modal-overlay hidden">
    <div class="modal-content" style="width:450px; padding:0; overflow:hidden;">
      <div style="background:linear-gradient(135deg, #FF9800, #F57C00); padding:25px; color:white; position:relative;">
        <button class="close-modal" style="position:absolute; top:15px; right:15px; background:rgba(0,0,0,0.2); color:white; border:none; width:30px; height:30px; border-radius:50%; cursor:pointer;"><i class="fa-solid fa-xmark"></i></button>
        <h2 style="font-weight:900; margin:0;"><i class="fa-solid fa-user-gear"></i> 대표 사유자 위임</h2>
        <p style="font-size:0.8rem; opacity:0.9; margin-top:5px;">사유지 소유권을 다른 유저에게 넘깁니다.</p>
      </div>
      
      <div style="padding:30px;">
        <input type="hidden" id="trans-prop-id">
        
        <label style="font-weight:bold; font-size:0.85rem; color:#555;">위임할 유저 검색</label>
        <div style="display:flex; gap:10px; margin-top:5px; margin-bottom:20px;">
          <input type="text" id="trans-id" placeholder="마인크래프트 닉네임" style="margin:0; flex:1;">
          <button id="btn-trans-lookup" class="btn" style="width:70px; background:#f1f3f5; color:#333; padding:0;">조회</button>
        </div>

        <div id="trans-result" class="hidden" style="background:#f8f9fa; border:1px solid #eee; padding:15px; border-radius:12px; display:flex; align-items:center; gap:15px; margin-bottom:20px;">
          <img id="trans-head" src="" style="width:50px; height:50px; border-radius:10px; box-shadow:0 2px 5px rgba(0,0,0,0.1);">
          <div>
            <div id="trans-name" style="font-weight:900; font-size:1.1rem; color:#333;"></div>
            <div style="font-size:0.75rem; color:#00C853; font-weight:bold;">위임 가능 대상</div>
          </div>
        </div>

        <button id="btn-trans-submit" class="btn btn-primary" style="width:100%; box-shadow:0 4px 15px rgba(0,200,83,0.3);" disabled>이 유저에게 위임 요청하기</button>
      </div>
    </div>
  </div>
`;

export const initTransferModal = () => {
  let targetUuid = null;

  // 전역 함수로 등록 (home.js에서 호출)
  window.openTransferModal = (propId) => {
    document.getElementById('trans-prop-id').value = propId;
    document.getElementById('trans-id').value = '';
    document.getElementById('trans-result').classList.add('hidden');
    document.getElementById('btn-trans-submit').disabled = true;
    targetUuid = null;
    const el = document.getElementById('modal-transfer');
    if(el) { el.classList.remove('hidden'); el.style.display='flex'; }
  };

  document.getElementById('btn-trans-lookup').onclick = async () => {
    const val = document.getElementById('trans-id').value.trim();
    if(!val) return;
    updateProgressLog("조회", "대상 유저 검색 중...", "info", 40);
    
    const data = await fetchUUID(val);
    if(data && data.uuid) {
        targetUuid = data.uuid;
        document.getElementById('trans-head').src = `https://minotar.net/helm/${data.uuid}/50.png`;
        document.getElementById('trans-name').innerText = data.name;
        document.getElementById('trans-result').classList.remove('hidden');
        document.getElementById('btn-trans-submit').disabled = false;
        finishLog("조회", "유저 확인 완료", "success");
    } else {
        showErrorCard("조회", "USER_NOT_FOUND", "해당 닉네임을 찾을 수 없습니다.");
    }
  };

  document.getElementById('btn-trans-submit').onclick = async () => {
    if(!targetUuid) return;
    const propId = document.getElementById('trans-prop-id').value;
    
    // 리캡차 확인
    const cap = await executeCaptchaV2();
    if(!cap) {
      showErrorCard('보안', 'RECAPTCHA_FAIL', '보안 확인에 실패했습니다.');
      return;
    }
    
    updateProgressLog("위임", "위임 요청 데이터 전송 중...", "secure", 50);
    
    try {
      await addDoc(collection(db, "notifications"), {
        targetUuid: targetUuid, 
        title: "대표 사유자 위임 요청", 
        message: `당신에게 사유지 소유권을 위임하려고 합니다.`, 
        propId: propId, 
        type: 'transfer'
      });
      finishLog("위임", "요청이 전송되었습니다. 상대방이 수락하면 이전됩니다.", "success");
      closeModal('modal-transfer');
    } catch(e) {
      showErrorCard("위임", "DB-ERR", escapeHtml(e.message));
    }
  };
};