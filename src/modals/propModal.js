import { db, auth, storage } from '../config/firebase.js';
import { collection, addDoc, serverTimestamp, Timestamp } from 'firebase/firestore';
import { ref, uploadString, getDownloadURL } from 'firebase/storage';
import { updateProgressLog, finishLog, showErrorCard, escapeHtml } from '../utils/logger.js';
import { customPrompt } from '../utils/dialog.js';
import { executeCaptcha } from '../utils/security.js';
import { closeModal } from '../utils/dom.js';
import Cropper from 'cropperjs';

// storage upload helpers
async function uploadToFirebaseStorage(base64) {
  const fileRef = ref(storage, `prop_images/${Date.now()}.png`);
  await uploadString(fileRef, base64, 'data_url');
  return await getDownloadURL(fileRef);
}
async function tryUploadFreeImage(base64) {
  const fd = new FormData();
  fd.append('key', '6d207e02198a847aa98d0a2a901485a5');
  fd.append('action', 'upload');
  fd.append('format', 'json');
  fd.append('source', base64);
  async function tryUpload(form, attempts=2){
    let lastErr = null;
    for(let i=0;i<attempts;i++){
      try{ const res = await fetch('https://freeimage.host/api/1/upload', { method: 'POST', body: form }); const json = await res.json(); if(res.ok) return {ok:true, res, json}; lastErr = {res, json}; } catch(e){ lastErr = e; }
    }
    return { ok:false, err:lastErr };
  }
  const upl = await tryUpload(fd, 2);
  if(!upl.ok) throw upl.err;
  const json = upl.json;
  const imageUrl = json?.image?.display_url || json?.image?.url || json?.data?.url || json?.data?.image?.display_url || json?.data?.image?.url;
  if(parseInt(json?.status_code) === 200 && imageUrl) return imageUrl;
  throw new Error('IMGHOST_BAD_RESP');
}
async function uploadImageBase64(base64) {
  try { return await uploadToFirebaseStorage(base64); }
  catch(e){ console.warn('firebase upload failed', e); }
  return await tryUploadFreeImage(base64);
}

let cropper;

export const renderPropModal = () => `
  <div id="modal-prop" class="modal-overlay hidden">
    <div class="modal-content" style="width:90%; max-width:600px; max-height:80vh; overflow:auto; padding:20px;">
      <div class="modal-header">
        <h2>사유지 시스템 등록</h2>
        <button class="close-modal"><i class="fa-solid fa-xmark"></i></button>
      </div>
      
      <input type="text" id="p-name" placeholder="사유지 이름">
      
      <div style="display:flex; gap:10px; flex-wrap:wrap;">
        <div style="flex:1;">
          <label style="font-size:11px; font-weight:bold; color:#888;">시작 좌표</label>
          <div style="display:flex; gap:5px;">
            <input type="number" id="p-sx" placeholder="X"><input type="number" id="p-sy" placeholder="Y"><input type="number" id="p-sz" placeholder="Z">
          </div>
        </div>
        <div style="flex:1;">
          <label style="font-size:11px; font-weight:bold; color:#888;">종료 좌표</label>
          <div style="display:flex; gap:5px;">
            <input type="number" id="p-ex" placeholder="X"><input type="number" id="p-ey" placeholder="Y"><input type="number" id="p-ez" placeholder="Z">
          </div>
        </div>
      </div>

      <input type="text" id="p-co" placeholder="공동사유자 (닉네임을 쉼표 , 로 구분)">
      
      <div style="display:flex; gap:10px; flex-wrap:wrap;">
        <select id="p-type" style="flex:1;">
          <option value="집">🏠 집</option>
          <option value="상점">🏪 상점</option>
          <option value="농장">🌾 농장</option>
          <option value="별장">🏖️ 별장</option>
          <option value="기타">🏳️ 기타</option>
        </select>
        <select id="p-forsale-status" style="flex:1;">
          <option value="none">비판매</option>
          <option value="sale">판매중</option>
        </select>
      </div>

      <div style="display:flex; gap:10px; flex-wrap:wrap;">
        <select id="p-cur" style="flex:1; display:none;">
          <option value="가스트 눈물">조각난 화폐</option>
          <option value="종이">화폐</option>
          <option value="책">응축 화폐</option>
        </select>
      </div>

      <textarea id="p-desc" placeholder="등록 사유 및 설명 (HTML 가능)" style="height:80px;"></textarea>
      
      <div style="background:var(--bg); padding:15px; border-radius:12px; margin-bottom:15px;">
        <label style="font-weight:bold; font-size:12px;">사진 첨부 (선택사항)</label>
        <input type="file" id="p-file" accept="image/*" style="background:white; margin-top:10px;">
        <input type="text" id="p-file-url" placeholder="이미지 URL (업로드 실패 시 입력)" style="display:none; margin-top:8px; padding:8px; width:100%;">
        <div id="p-crop-wrap" style="height:200px; display:none; overflow:hidden; margin-top:10px; position:relative; border-radius:10px;">
          <img id="p-img" style="max-width:100%;">
        </div>
      </div>

      <button id="btn-save-prop" class="btn btn-primary" style="margin-top:10px;">보안 검증 및 시스템 등록</button>
    </div>
  </div>
`;

export const initPropModal = () => {
  // 판매 상태 드롭다운 로직
  const statusEl = document.getElementById('p-forsale-status');
  if (!statusEl) return; // 모달이 렌더링되지 않았으면 초기화 중단
  
  const handleStatusChange = () => {
    const curEl = document.getElementById('p-cur');
    if (curEl) curEl.style.display = (statusEl.value === 'sale') ? 'block' : 'none';
  };
  statusEl.onchange = handleStatusChange;
  handleStatusChange(); // 초기 상태 적용
  
  const fileInput = document.getElementById('p-file');
  if(!fileInput) return;

  fileInput.onchange = (e) => {
    const f = e.target.files[0]; if(!f) return;
    const MAX_BYTES = 127 * 1024 * 1024;
    if(f.size > MAX_BYTES){
      showErrorCard('업로드','SIZE','파일 크기가 127MB를 초과합니다. URL을 입력해 주세요.');
      document.getElementById('p-file-url').style.display='block';
      document.getElementById('p-crop-wrap').style.display='none';
      if(cropper){ cropper.destroy(); cropper=null; }
      return;
    }
    document.getElementById('p-file-url').style.display='none';
    document.getElementById('p-crop-wrap').style.display='block';
    const r = new FileReader();
    r.onload=(v)=>{
      const i=document.getElementById('p-img');
      i.src=v.target.result;
      if(cropper) cropper.destroy();
      cropper=new Cropper(i, {aspectRatio:16/9, viewMode:1, autoCropArea:0.9, responsive:true, movable:true, rotatable:true, zoomable:true});
    };
    r.readAsDataURL(f);
  };

  document.getElementById('btn-save-prop').onclick = async () => {
    try {
      // 1. 부피 계산 (10만 블록 제한)
      const sx=parseInt(document.getElementById('p-sx')?.value||0);
      const sy=parseInt(document.getElementById('p-sy')?.value||0);
      const sz=parseInt(document.getElementById('p-sz')?.value||0);
      const ex=parseInt(document.getElementById('p-ex')?.value||0);
      const ey=parseInt(document.getElementById('p-ey')?.value||0);
      const ez=parseInt(document.getElementById('p-ez')?.value||0);
      const vol = Math.abs(ex-sx) * Math.abs(ey-sy) * Math.abs(ez-sz);
      
      if(vol > 100000) return showErrorCard("등록", "LIMIT", `10만 블록을 초과했습니다. (현재: ${vol})`);

      // 2. 리캡차
      updateProgressLog("보안", "보안 토큰 인증 중...", "secure", 20);
      let t;
      try {
        t = await executeCaptcha('register');
      } catch (e) {
        console.error('executeCaptcha error:', e);
        return showErrorCard("보안", "RECAPTCHA_ERR", "보안 인증 중 오류가 발생했습니다.");
      }
      if(!t) return showErrorCard("보안", "RECAPTCHA_FAIL", "보안 인증에 실패했습니다.");
    
    // 3. 사진 업로드
    updateProgressLog("등록", "데이터 패키징...", "info", 40);
    let url = "none", hasP = false;
    // allow URL override
    const urlOverrideInput = document.getElementById('p-file-url');
    const urlOverride = urlOverrideInput ? (urlOverrideInput.value || '').trim() : '';
    if(urlOverride){ url = urlOverride; hasP = true; }
    else if(cropper) {
      updateProgressLog("업로드", "이미지 호스팅 전송 중...", "info", 60);
      const canvas = cropper.getCroppedCanvas({ width: 800 });
      const base64 = canvas.toDataURL('image/jpeg', 0.8).split(',')[1];
      try {
        url = await uploadImageBase64(base64);
        hasP = true;
      } catch(e) {
        console.error('image upload failed', e);
        const userUrl = await customPrompt('업로드 실패', '이미지 URL을 입력하세요 (http(s)...)');
        if(userUrl && /^https?:\/\//i.test(userUrl.trim())){ url = userUrl.trim(); hasP = true; }
        else return showErrorCard("업로드", "IMGHOST_ERR", `이미지 업로드 실패`);
      }
    }
    
    // 4. DB 저장
    updateProgressLog("등록", "DB 데이터 동기화...", "secure", 80);

    try {
      const saleStatus = document.getElementById('p-forsale-status').value;
      const currencyVal = saleStatus === 'sale' ? document.getElementById('p-cur').value : 'none';
      await addDoc(collection(db, "properties"), {
        name: document.getElementById('p-name').value || "이름 없는 사유지",
        coords: {sx, sy, sz, ex, ey, ez},
        type: document.getElementById('p-type').value,
        desc: document.getElementById('p-desc').value,
        currency: currencyVal,
        coOwners: document.getElementById('p-co').value.split(',').map(x=>x.trim()).filter(x=>x),
        imageUrl: url,
        ownerUuid: window.currentUUID,
        ownerName: document.getElementById('nav-name').innerText,
        createdAt: serverTimestamp(),
        isReported: false
      });
      finishLog("등록", "성공!", "success");
      closeModal('modal-prop');
      if(window.loadData) window.loadData();
    } catch(e) { 
      console.error('등록 오류:', e);
      showErrorCard("등록", "DB-ERR", escapeHtml(e.message)); 
    }
  } catch (e) {
    console.error('등록 오류:', e);
    showErrorCard("등록", "UNKNOWN_ERR", escapeHtml("등록 중 알 수 없는 오류가 발생했습니다."));
  }
  };
};