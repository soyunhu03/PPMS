import { db, storage, auth } from '../config/firebase.js';

import { doc, getDoc, updateDoc, serverTimestamp, Timestamp, addDoc, collection } from 'firebase/firestore';

import { ref, uploadString, getDownloadURL, uploadBytes } from 'firebase/storage';

import { updateProgressLog, finishLog, showErrorCard, escapeHtml } from '../utils/logger.js';

import { executeCaptcha, executeCaptchaV2 } from '../utils/security.js';

import { closeModal, openModal } from '../utils/dom.js';

import { getIncludeYInVolume, getMaxVolume, getSizeLimitMessage } from '../utils/systemSettings.js';

import Cropper from 'cropperjs';

import pako from 'pako';

// Base-122 Encoding Implementation by Kevin Albertson
class Base122Encoder {
  static encode(bytes) {
    const chars = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz!#$%&\'()*+,-./:;<=>?@[\\]^_`{|}~ ';
    let result = '';
    let value = 0;
    let bits = 0;
    
    for (let byte of bytes) {
      value = (value << 8) | byte;
      bits += 8;
      
      while (bits >= 7) {
        bits -= 7;
        result += chars[(value >> bits) & 0x7F];
      }
    }
    
    if (bits > 0) {
      result += chars[(value << (7 - bits)) & 0x7F];
    }
    
    return result;
  }
  
  static decode(str) {
    const chars = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz!#$%&\'()*+,-./:;<=>?@[\\]^_`{|}~ ';
    let value = 0;
    let bits = 0;
    let byteIndex = 0;
    const result = new Uint8Array(Math.floor(str.length * 7 / 8));
    
    for (let i = 0; i < str.length; i++) {
      const charIndex = chars.indexOf(str[i]);
      if (charIndex === -1) continue;
      
      value = (value << 7) | charIndex;
      bits += 7;
      
      while (bits >= 8) {
        bits -= 8;
        if (byteIndex < result.length) {
          result[byteIndex++] = (value >> bits) & 0xFF;
        }
      }
    }
    
    return result.slice(0, byteIndex);
  }
}

// Google Apps Script Image API Configuration
const GAS_IMAGE_API_URL = 'https://script.googleusercontent.com/macros/echo?user_content_key=AWDtjMUSVwI1IkJycbpxqBkGsmA2FCU_pqY7ZP_Xw7sSLEb9cQwgFvb6C6SNHeLD7H_SfnqgS34wvpyYJDcFNUNNjoeOqSsMZ6woujCkGFZp1MsdGnTrEdlPBSRj_OLf3cU1ooC_ilmfF2MK0NKsVKxEM5IOL6QrMjaNQ_uGIDlxEGwkKZR1_hScTwXU31rEQ5lNBZ_ham4IBtbPcMIBFtX8X7GhI2S93IBQUiEn5BjhLitUGUO_13BI8REup47JfOCp2T5gwMw_JFd6crj9RM7KG2VPxl4ToFT7FpB83qJR&lib=MgbPI0egCU2I1vgveJKS7ozMREU3T2W7T';

// Google Apps Script Image API Client
class GASImageAPI {
  // Upload image content (Base122 encoded) to GAS
  static async upload(content) {
    const payload = { content };
    const response = await fetch(GAS_IMAGE_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    
    if (!response.ok) {
      throw new Error(`GAS API upload failed: ${response.status}`);
    }
    
    const result = await response.json();
    if (!result.id) {
      throw new Error('GAS API did not return an ID');
    }
    
    return result.id;
  }
  
  // Retrieve image content from GAS by ID
  static async get(imageId) {
    const url = `${GAS_IMAGE_API_URL}&id=${encodeURIComponent(imageId)}`;
    const response = await fetch(url, {
      method: 'GET',
      headers: { 'Accept': 'application/json' }
    });
    
    if (!response.ok) {
      throw new Error(`GAS API get failed: ${response.status}`);
    }
    
    const result = await response.json();
    return result.content;
  }
}

// helpers for image uploading

async function uploadToFirebaseStorage(base64OrDataUrl) {

  const fileRef = ref(storage, `prop_images/${Date.now()}.png`);

  const dataUrl = String(base64OrDataUrl || '').startsWith('data:')

    ? base64OrDataUrl

    : `data:image/jpeg;base64,${base64OrDataUrl}`;

  await uploadString(fileRef, dataUrl, 'data_url');

  return await getDownloadURL(fileRef);

}

async function tryUploadFreeImage(base64OrDataUrl) {

  // imgbb는 순수 base64 문자열을 기대하므로 data URL이면 뒷부분(base64)만 추출

  const payload =

    typeof base64OrDataUrl === 'string' && base64OrDataUrl.startsWith('data:')

      ? base64OrDataUrl.split(',')[1]

      : base64OrDataUrl;



  const fd = new FormData();

  fd.append('key', 'e6659551675f3fdad4679a3ee54295e3'); // imgbb API key

  fd.append('image', payload);



  async function tryUpload(form, attempts = 2) {

    let lastErr = null;

    for (let i = 0; i < attempts; i++) {

      try {

        const res = await fetch('https://api.imgbb.com/1/upload', { method: 'POST', body: form });

        const json = await res.json();

        if (res.ok && json && json.success) return { ok: true, res, json };

        lastErr = { res, json };

      } catch (e) {

        lastErr = e;

      }

    }

    return { ok: false, err: lastErr };

  }



  const upl = await tryUpload(fd, 2);

  if (!upl.ok) throw upl.err;

  const json = upl.json;

  const imageUrl =

    json?.data?.url ||

    json?.data?.image?.url ||

    json?.data?.display_url ||

    json?.data?.medium?.url ||

    json?.data?.thumb?.url;

  if (json?.success && imageUrl) return imageUrl;

  throw new Error('IMGHOST_BAD_RESP');

}

async function uploadImageBase64(base64OrDataUrl) {
  // First try Firebase Storage
  try {
    console.log('Trying Firebase Storage upload...');
    const url = await uploadToFirebaseStorage(base64OrDataUrl);
    console.log('Firebase Storage upload successful:', url);
    return url;
  } catch (firebaseError) {
    console.warn('Firebase Storage upload failed:', firebaseError);
  }

  // Second, try GAS API with Base-122 encoding
  try {
    console.log('Trying GAS API upload with Base-122...');
    updateProgressLog("수정", "GAS API 업로드 시도 중...", "info", 65);
    
    // Convert data URL to bytes
    const dataUrl = String(base64OrDataUrl || '').startsWith('data:') 
      ? base64OrDataUrl 
      : `data:image/jpeg;base64,${base64OrDataUrl}`;
    const arrayBuffer = await fetch(dataUrl).then(r => r.arrayBuffer());
    const bytes = new Uint8Array(arrayBuffer);
    
    // Encode to Base-122 and upload
    const base122String = Base122Encoder.encode(bytes);
    console.log(`Base-122 encoded: ${base122String.length} characters`);
    
    const gasId = await GASImageAPI.upload(base122String);
    console.log('GAS API upload successful, ID:', gasId);
    updateProgressLog("수정", "GAS API 업로드 성공", "success", 70);
    
    return `gas:${gasId}`;
  } catch (gasError) {
    console.warn('GAS API upload failed:', gasError);
  }

  // Fall back to free image hosting as last resort
  console.log('Falling back to free image hosting...');
  return await tryUploadFreeImage(base64OrDataUrl);
}


// Combining character blocking for anti-tampering (prevents zalgo/text terror)
function sanitizeCombiningChars(str) {
  if (!str || typeof str !== 'string') return str;
  // Remove combining characters (Unicode ranges: 0300-036F, 1DC0-1DFF, 20D0-20FF, FE20-FE2F)
  // These are the diacritical marks that stack on top of each other
  return str.replace(/[\u0300-\u036F\u1DC0-\u1DFF\u20D0-\u20FF\uFE20-\uFE2F]/g, '');
}

let editCropper = null;



export const renderEdit = () => `

  <div id="modal-edit" class="modal-overlay hidden">

    <div class="modal-content" style="width:90%; max-width:600px; max-height:80vh; overflow:auto; padding:20px;">

      <button class="close-modal"><i class="fa-solid fa-xmark"></i></button>

      <h2 style="margin-bottom:20px; font-weight:900;">사유지 정보 수정</h2>

      <input type="hidden" id="e-id">

      <input type="hidden" id="e-original-createdAt">

      <input type="text" id="e-name" placeholder="사유지 이름">

      <div style="display:flex; gap:8px; margin-top:8px;">

        <label style="font-size:11px; color:#666; display:flex; align-items:center; gap:8px;">등록일 수정: <input id="e-createdAt" type="datetime-local" style="margin-left:6px;"></label>

      </div>

      

      <div style="display:flex; gap:10px; margin-bottom:10px;">

        <div style="flex:1;"><label style="font-size:11px; font-weight:bold; color:#888;">시작 (X,Y,Z)</label><div style="display:flex; gap:5px;"><input type="number" id="e-sx" style="margin:0;"><input type="number" id="e-sy" style="margin:0;"><input type="number" id="e-sz" style="margin:0;"></div></div>

        <div style="flex:1;"><label style="font-size:11px; font-weight:bold; color:#888;">종료 (X,Y,Z)</label><div style="display:flex; gap:5px;"><input type="number" id="e-ex" style="margin:0;"><input type="number" id="e-ey" style="margin:0;"><input type="number" id="e-ez" style="margin:0;"></div></div>

      </div>

      <div style="display:flex; gap:10px; align-items:center; margin-bottom:10px;">
        <select id="e-world" style="flex:1;"><option value="overworld">🌍 오버월드</option><option value="nether">🔥 네더</option></select>
      </div>

      <input type="text" id="e-co" placeholder="공동사유자 (콤마 구분)">

      

      <div style="display:flex; gap:10px; align-items:center;">

        <select id="e-type" style="flex:1;"><option value="집">집</option><option value="상점">상점</option><option value="농장">농장</option><option value="별장">별장</option><option value="기타">기타</option></select>

        <select id="e-forsale-status" style="flex:1;"><option value="none">비판매</option><option value="sale">판매중</option></select>

      </div>

      <div style="display:flex; gap:10px; align-items:center; margin-top:8px;">

        <select id="e-cur" style="flex:1;"><option value="가스트 눈물">가스트 눈물</option><option value="종이">화폐</option><option value="책">응축 화폐</option></select>

        <input type="text" id="e-price" placeholder="판매가 입력 (ex: 5바다화폐)" style="flex:1;">

      </div>

      

      <textarea id="e-desc" placeholder="설명"></textarea>

      

      <div style="background:var(--bg); padding:15px; border-radius:12px; margin-bottom:15px;">

        <!-- 기존 이미지 보기 섹션 -->

        <div id="e-current-image-section" style="margin-bottom:15px; padding:12px; background:white; border-radius:8px; border:1px solid #ddd; display:none;">

          <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:8px;">

            <label style="font-weight:bold; font-size:12px;">📷 현재 등록된 이미지</label>

            <button id="btn-view-current-img" class="btn" style="padding:6px 12px; font-size:11px; background:#3498db; color:white; border-radius:6px;">보기</button>

          </div>

          <div id="e-current-img-thumb" style="width:100%; height:100px; background-size:cover; background-position:center; border-radius:6px; display:none;"></div>

        </div>

        

        <!-- 이미지 뷰어 모달 -->

        <div id="e-img-viewer-modal" style="display:none; position:fixed; inset:0; background:rgba(0,0,0,0.8); z-index:10001; justify-content:center; align-items:center; flex-direction:column;">

          <div style="position:absolute; top:20px; right:20px; display:flex; gap:10px;">

            <button id="btn-close-img-viewer" style="background:rgba(255,255,255,0.9); border:none; padding:10px 15px; border-radius:8px; cursor:pointer; font-weight:bold;">✕ 닫기</button>

          </div>

          <img id="e-img-viewer-img" style="max-width:90%; max-height:80vh; border-radius:8px; box-shadow:0 10px 40px rgba(0,0,0,0.5);">

          <div id="e-img-viewer-url" style="margin-top:15px; padding:10px 20px; background:rgba(255,255,255,0.9); border-radius:8px; font-size:12px; max-width:80%; word-break:break-all; color:#333;"></div>

        </div>

        

        <label style="font-weight:bold; font-size:12px; color:#e74c3c;">🆕 새로운 이미지</label>

        <input type="file" id="e-file" accept="image/*" style="background:white; padding:8px; margin-top:5px;">

        <input type="text" id="e-file-url" placeholder="이미지 URL (직접 업로드 실패 시 입력)" style="display:none; margin-top:8px; padding:8px; width:100%;">

        <div id="e-crop-controls" style="display:none; margin-top:8px; gap:6px;">

          <button id="e-zoom-in" class="btn" style="padding:6px;">줌+</button>

          <button id="e-zoom-out" class="btn" style="padding:6px;">줌-</button>

          <button id="e-rotate-left" class="btn" style="padding:6px;">↺</button>

          <button id="e-rotate-right" class="btn" style="padding:6px;">↻</button>

          <button id="e-reset" class="btn" style="padding:6px;">리셋</button>

          <button id="e-preview-btn" class="btn" style="padding:6px;">미리보기</button>

        </div>

        <div id="e-crop-wrap" style="height:200px; display:none; overflow:hidden; margin-top:10px; position:relative; border-radius:10px; border:1px solid #ddd;"><img id="e-img" style="max-width:100%;"></div>

        <div id="e-preview-area" style="display:none; margin-top:8px;"><img id="e-preview" style="max-width:100%; border-radius:6px; box-shadow:0 4px 14px rgba(0,0,0,0.08);"></div>

      </div>

      

      <button id="btn-save-edit" class="btn btn-primary" style="height:50px; font-size:1.1rem;">수정 완료</button>

    </div>

  </div>

`;



export const initEdit = () => {

    let currentImageUrl = null; // 현재 이미지 URL 저장
    let editAutoRefreshTimer = null; // 자동 새로고침 타이머

    

    // 전역 함수로 노출 - 카드에서 접근 가능하도록

    window.openEditModal = async (id) => {

        try {

            console.log('Opening edit modal for:', id);
            
            // 기존 타이머 정리
            if (editAutoRefreshTimer) {
                clearInterval(editAutoRefreshTimer);
                editAutoRefreshTimer = null;
            }

            const snap = await getDoc(doc(db, "properties", id));

            if(!snap.exists()) {

                showErrorCard('수정', 'NOT_FOUND', '사유지를 찾을 수 없습니다.');

                return;

            }

            const p = snap.data();

            

            // 필드 값 설정

            const eId = document.getElementById('e-id');

            const eName = document.getElementById('e-name');

            const eOriginalCreatedAt = document.getElementById('e-original-createdAt');

            const eCreatedAt = document.getElementById('e-createdAt');

            const eSx = document.getElementById('e-sx');

            const eSy = document.getElementById('e-sy');

            const eSz = document.getElementById('e-sz');

            const eEx = document.getElementById('e-ex');

            const eEy = document.getElementById('e-ey');

            const eEz = document.getElementById('e-ez');

            const eCo = document.getElementById('e-co');

            const eType = document.getElementById('e-type');

            const eCur = document.getElementById('e-cur');

            const eDesc = document.getElementById('e-desc');
            const eWorld = document.getElementById('e-world');

            

            if(eId) eId.value = id;

            if(eName) eName.value = p.name || '';

            

            // 원래 등록일을 숨겨진 필드에 보관 (비교용)

            if(p.createdAt && eOriginalCreatedAt){ 

                try{ 

                    const od = p.createdAt.toDate(); 

                    eOriginalCreatedAt.value = new Date(od.getTime() - (od.getTimezoneOffset()*60000)).toISOString().slice(0,16); 

                } catch(e){ 

                    eOriginalCreatedAt.value = ''; 

                } 

            }

            if(p.createdAt && eCreatedAt){ 

                try{ 

                    const d = p.createdAt.toDate(); 

                    eCreatedAt.value = new Date(d.getTime() - (d.getTimezoneOffset()*60000)).toISOString().slice(0,16); 

                } catch(e){}

            }

            

            if(eSx) eSx.value = p.coords?.sx ?? "";

            if(eSy) eSy.value = p.coords?.sy ?? "";

            if(eSz) eSz.value = p.coords?.sz ?? "";

            if(eEx) eEx.value = p.coords?.ex ?? "";

            if(eEy) eEy.value = p.coords?.ey ?? "";

            if(eEz) eEz.value = p.coords?.ez ?? "";

            if(eCo) eCo.value = p.coOwners ? p.coOwners.join(',') : "";

            if(eType) eType.value = p.type || '집';

            if(eWorld) eWorld.value = p.world || 'overworld';

            if(eCur) eCur.value = p.currency || 'none';

            if(eDesc) eDesc.value = p.desc || '';

            currentImageUrl = p.imageUrl || null;

            const currentImgSection = document.getElementById('e-current-image-section');

            const currentImgThumb = document.getElementById('e-current-img-thumb');

            if (currentImageUrl && currentImageUrl !== 'none' && currentImageUrl !== 'temp:' && !String(currentImageUrl).startsWith('temp:')) {
                if (currentImgSection) currentImgSection.style.display = 'block';
                if (currentImgThumb) {
                    currentImgThumb.style.display = 'block';
                    currentImgThumb.style.backgroundImage = `url('${currentImageUrl}')`;
                }
            } else {
                if (currentImgSection) currentImgSection.style.display = 'none';
                if (currentImgThumb) {
                    currentImgThumb.style.display = 'none';
                    currentImgThumb.style.backgroundImage = '';
                }
            }

            const eImgViewerModal = document.getElementById('e-img-viewer-modal');
            if (eImgViewerModal) eImgViewerModal.style.display = 'none';

            // 판매 상태 및 체크박스 로직 update

            const statusEl = document.getElementById('e-forsale-status');

            const ePrice = document.getElementById('e-price');
            
            // 판매 상태 변경 이벤트 핸들러 (요소가 있을 때만)

            if (statusEl) {
                statusEl.onchange = () => {
                    const isSale = statusEl.value === 'sale';
                    if (eCur) eCur.style.display = isSale ? 'block' : 'none';
                    if (ePrice) ePrice.style.display = isSale ? 'block' : 'none';
                    // 판매중으로 변경될 때 가격 입력 필드에 포커스
                    if (isSale && ePrice && !ePrice.value) {
                        ePrice.focus();
                    }
                };
            }
            
            if(p.currency && p.currency !== 'none'){
                if (statusEl) statusEl.value = 'sale';
                if (eCur) eCur.style.display = 'block';
                if (ePrice) ePrice.style.display = 'block';
                if (eCur) eCur.value = p.currency;
            } else {
                if (statusEl) statusEl.value = 'none';
                if (eCur) eCur.style.display = 'none';
                if (ePrice) ePrice.style.display = 'none';
            }

            openModal('modal-edit');
            
            // 자동 새로고침 타이머 시작 (25초마다, 티 안나게)
            editAutoRefreshTimer = setInterval(async () => {
                try {
                    // 모달이 닫혔으면 타이머 정지
                    const modal = document.getElementById('modal-edit');
                    if (!modal || modal.style.display === 'none' || modal.classList.contains('hidden')) {
                        clearInterval(editAutoRefreshTimer);
                        editAutoRefreshTimer = null;
                        return;
                    }
                    
                    // 조용히 데이터만 새로고침 (사용자 입력은 건들지 않음)
                    const freshSnap = await getDoc(doc(db, "properties", id));
                    if (freshSnap.exists()) {
                        const freshData = freshSnap.data();
                        // 이미지 URL만 백그라운드 업데이트 (다른 사람이 변경했을 수 있음)
                        if (freshData.imageUrl && freshData.imageUrl !== currentImageUrl) {
                            currentImageUrl = freshData.imageUrl;
                            // 이미지 미리보기가 있으면 업데이트
                            const previewImg = document.getElementById('e-image-preview');
                            if (previewImg && previewImg.tagName === 'IMG') {
                                previewImg.src = currentImageUrl;
                            }
                        }
                    }
                } catch (err) {
                    // 조용히 실패 (사용자에게 알리지 않음)
                    console.log('[Edit Auto-refresh] Silent refresh failed:', err.message);
                }
            }, 25000); // 25초마다
        } catch (e) {
            console.error('Error opening edit modal:', e);
            showErrorCard('오류', 'EDIT_MODAL_ERROR', '수정 모달을 여는 중 오류가 발생했습니다.');
        }
    };

// 이미지 뷰어 버튼 이벤트

    const btnViewCurrentImg = document.getElementById('btn-view-current-img');
    if (btnViewCurrentImg) {
        btnViewCurrentImg.onclick = () => {
            if (currentImageUrl) {
                const viewerModal = document.getElementById('e-img-viewer-modal');
                const viewerImg = document.getElementById('e-img-viewer-img');
                const viewerUrl = document.getElementById('e-img-viewer-url');
                if (viewerModal && viewerImg && viewerUrl) {
                    viewerImg.src = currentImageUrl;
                    viewerUrl.textContent = currentImageUrl;
                    viewerModal.style.display = 'flex';
                }
            }
        };
    }

    // 이미지 뷰어 닫기 버튼
    const btnCloseImgViewer = document.getElementById('btn-close-img-viewer');
    if (btnCloseImgViewer) {
        btnCloseImgViewer.onclick = () => {
            const viewerModal = document.getElementById('e-img-viewer-modal');
            if (viewerModal) viewerModal.style.display = 'none';
        };
    }

    // 이미지 뷰어 모달 외부 클릭시 닫기
    const eImgViewerModal2 = document.getElementById('e-img-viewer-modal');
    if (eImgViewerModal2) {
        eImgViewerModal2.onclick = (e) => {
            if (e.target.id === 'e-img-viewer-modal') {
                eImgViewerModal2.style.display = 'none';
            }
        };
    }

    const MAX_BYTES = 127 * 1024 * 1024;
    
    // Enhanced file upload with drag & drop support
    const fileInput = document.getElementById('e-file');
    const uploadArea = fileInput?.parentElement;
    
    if (uploadArea && fileInput) {
      // Style the upload area for drag & drop
      uploadArea.style.cssText = `
        background: var(--bg); 
        padding: 20px; 
        border-radius: 12px; 
        margin-top: 10px;
        margin-bottom: 15px; 
        border: 2px dashed var(--border); 
        transition: all 0.3s; 
        cursor: pointer; 
        text-align: center;
      `;
      
      uploadArea.innerHTML = `
        <input type="file" id="e-file" accept="image/*" style="display:none;">
        <div id="e-upload-placeholder" style="padding: 20px;">
          <i class="fa-solid fa-cloud-arrow-up" style="font-size: 48px; color: #667eea; margin-bottom: 15px; display: block;"></i>
          <p style="margin: 0 0 8px 0; font-weight: 600; color: var(--text);">이미지를 여기에 끌어다 놓거나 클릭하여 선택</p>
          <p style="margin: 0; font-size: 12px; color: #888;">지원 형식: JPG, PNG, GIF, WEBP (최대 127MB)</p>
        </div>
        <div id="e-upload-preview" style="display: none; position: relative;">
          <img id="e-upload-thumb" style="max-width: 100%; max-height: 200px; border-radius: 8px;">
          <button id="e-remove-file" style="position: absolute; top: -10px; right: -10px; background: #ef4444; color: white; border: none; border-radius: 50%; width: 30px; height: 30px; cursor: pointer; font-size: 16px;">×</button>
        </div>
      `;
      
      // Re-get elements after HTML replacement
      const newFileInput = document.getElementById('e-file');
      const uploadPlaceholder = document.getElementById('e-upload-placeholder');
      const uploadPreview = document.getElementById('e-upload-preview');
      const uploadThumb = document.getElementById('e-upload-thumb');
      const removeFileBtn = document.getElementById('e-remove-file');
      
      // Click to open file dialog
      uploadArea.addEventListener('click', (e) => {
        if (e.target !== removeFileBtn && !removeFileBtn.contains(e.target)) {
          newFileInput.click();
        }
      });
      
      // Drag & drop events
      uploadArea.addEventListener('dragover', (e) => {
        e.preventDefault();
        uploadArea.style.borderColor = '#667eea';
        uploadArea.style.background = 'rgba(102, 126, 234, 0.05)';
      });
      
      uploadArea.addEventListener('dragleave', () => {
        uploadArea.style.borderColor = 'var(--border)';
        uploadArea.style.background = 'var(--bg)';
      });
      
      uploadArea.addEventListener('drop', (e) => {
        e.preventDefault();
        uploadArea.style.borderColor = 'var(--border)';
        uploadArea.style.background = 'var(--bg)';
        
        const files = e.dataTransfer.files;
        if (files.length > 0) {
          newFileInput.files = files;
          handleFileSelect(files[0]);
        }
      });
      
      // File input change handler
      newFileInput.addEventListener('change', (e) => {
        if (e.target.files.length > 0) {
          handleFileSelect(e.target.files[0]);
        }
      });
      
      // Remove file button
      removeFileBtn?.addEventListener('click', (e) => {
        e.stopPropagation();
        newFileInput.value = '';
        uploadPlaceholder.style.display = 'block';
        uploadPreview.style.display = 'none';
        if (editCropper) {
          editCropper.destroy();
          editCropper = null;
        }
        document.getElementById('e-crop-wrap').style.display = 'none';
        document.getElementById('e-crop-controls').style.display = 'none';
      });
      
      // Handle file selection
      function handleFileSelect(file) {
        if (!file) return;
        
        // Size check
        if (file.size > MAX_BYTES) {
          showErrorCard('업로드', 'SIZE', '파일 크기가 127MB를 초과합니다. URL을 입력해 주세요.');
          const fileUrlInput = document.getElementById('e-file-url');
          if (fileUrlInput) fileUrlInput.style.display = 'block';
          return;
        }
        
        // Show preview
        const reader = new FileReader();
        reader.onload = (e) => {
          uploadPlaceholder.style.display = 'none';
          uploadPreview.style.display = 'block';
          uploadThumb.src = e.target.result;
          
          // Initialize cropper - with null checks
          const fileUrlInput = document.getElementById('e-file-url');
          if (fileUrlInput) fileUrlInput.style.display = 'none';
          
          const cropWrap = document.getElementById('e-crop-wrap');
          if (cropWrap) cropWrap.style.display = 'block';
          
          const cropControls = document.getElementById('e-crop-controls');
          if (cropControls) cropControls.style.display = 'flex';
          
          const img = document.getElementById('e-img');
          if (img) {
            img.src = e.target.result;
            
            if (editCropper) editCropper.destroy();
            editCropper = new Cropper(img, {
              aspectRatio: 16/9,
              viewMode: 1,
              autoCropArea: 0.9,
              responsive: true,
              movable: true,
              rotatable: true,
              zoomable: true
            });
          }
          
          // Hook controls - with null checks
          const zoomIn = document.getElementById('e-zoom-in');
          if (zoomIn) zoomIn.onclick = () => editCropper?.zoom(0.1);
          
          const zoomOut = document.getElementById('e-zoom-out');
          if (zoomOut) zoomOut.onclick = () => editCropper?.zoom(-0.1);
          
          const rotateLeft = document.getElementById('e-rotate-left');
          if (rotateLeft) rotateLeft.onclick = () => editCropper?.rotate(-15);
          
          const rotateRight = document.getElementById('e-rotate-right');
          if (rotateRight) rotateRight.onclick = () => editCropper?.rotate(15);
          
          const resetBtn = document.getElementById('e-reset');
          if (resetBtn) resetBtn.onclick = () => {
            try { editCropper?.reset(); } catch(err) { console.error(err); }
          };
          
          const previewBtn = document.getElementById('e-preview-btn');
          if (previewBtn) previewBtn.onclick = () => {
            try {
              if (editCropper?.getCroppedCanvas) {
                const canvas = editCropper.getCroppedCanvas({ width: 1200 });
                const previewImg = document.getElementById('e-preview');
                if (previewImg) previewImg.src = canvas.toDataURL('image/jpeg', 0.9);
                const previewArea = document.getElementById('e-preview-area');
                if (previewArea) previewArea.style.display = 'block';
              }
            } catch (err) { console.error(err); }
          };
        };
        reader.readAsDataURL(file);
      }
    }

    document.getElementById('btn-save-edit').onclick = async () => {
        const id = document.getElementById('e-id').value;

        const sx = parseInt(document.getElementById('e-sx').value || 0);
        const sy = parseInt(document.getElementById('e-sy').value || 0);
        const sz = parseInt(document.getElementById('e-sz').value || 0);
        const ex = parseInt(document.getElementById('e-ex').value || 0);
        const ey = parseInt(document.getElementById('e-ey').value || 0);
        const ez = parseInt(document.getElementById('e-ez').value || 0);

        const includeY = await getIncludeYInVolume();
        const vol = includeY 
          ? Math.abs(ex - sx) * Math.abs(ey - sy) * Math.abs(ez - sz)
          : Math.abs(ex - sx) * Math.abs(ez - sz);

        const maxVol = await getMaxVolume();

        if (maxVol !== null && vol > maxVol) {
            const msg = await getSizeLimitMessage(vol);
            return showErrorCard("수정", "LIMIT", msg);
        }

        updateProgressLog("수정", "데이터 검증 중...", "secure", 30);

        let descVal = document.getElementById('e-desc').value || '';
        const priceVal = document.getElementById('e-price').value ? String(document.getElementById('e-price').value).trim() : '';
        const saleStatus = document.getElementById('e-forsale-status').value;
        
        const createdVal = document.getElementById('e-createdAt').value;
        const originalCreated = document.getElementById('e-original-createdAt').value;
        
        let updateData = {
            name: document.getElementById('e-name').value || '',
            coords: { sx, sy, sz, ex, ey, ez },
            coOwners: document.getElementById('e-co').value ? document.getElementById('e-co').value.split(',').map(s => s.trim()).filter(s => s) : [],
            type: document.getElementById('e-type').value || '집',
            world: document.getElementById('e-world')?.value || 'overworld',
            desc: descVal,
            updatedAt: serverTimestamp()
        };

        if (saleStatus === 'sale' && priceVal) {
            if (/판매가[:：]/i.test(descVal)) {
                descVal = descVal.replace(/판매가[:：]\s*[^\n\r]*/i, `판매가: ${priceVal}`);
            } else {
                descVal += `\n판매가: ${priceVal}`;
            }
            updateData.desc = descVal;
            updateData.currency = document.getElementById('e-cur').value || 'none';
        } else {
            updateData.currency = 'none';
            updateData.desc = descVal.replace(/판매가[:：]\s*[^\n\r]*/i, '').trim();
        }
        
        if (createdVal) {
            try {
                const d = new Date(createdVal);
                updateData.createdAt = Timestamp.fromDate(d);
            } catch (e) {}

            if (createdVal !== originalCreated) {
                updateData.updatedAt = serverTimestamp();
            }
        }

        // 이미지 처리
        if (editCropper && document.getElementById('e-crop-wrap').style.display === 'block' && editCropper.getCroppedCanvas) {
            updateProgressLog("업로드", "이미지 서버 전송 중...", "info", 60);

            const urlOverride = (document.getElementById('e-file-url').value || '').trim();

            if (urlOverride) {
                updateData.imageUrl = urlOverride;
            } else {
                try {
                    const base64 = editCropper.getCroppedCanvas({ width: 1200 }).toDataURL('image/jpeg', 0.9);
                    const imageUrl = await uploadImageBase64(base64);
                    updateData.imageUrl = imageUrl;
                } catch (e) {
                    console.error('image upload failed', e);
                    const { customPrompt } = await import('../utils/dialog.js');
                    const userUrl = await customPrompt('업로드 실패', '이미지 URL을 입력하세요 (http(s)...)');

                    if (userUrl && /^https?:\/\//i.test(userUrl.trim())) {
                        updateData.imageUrl = userUrl.trim();
                    } else {
                        return showErrorCard("업로드", "IMGHOST_ERR", `이미지 업로드 실패`);
                    }
                }
            }
        }

        try {
            console.log('[DEBUG] Edit - Attempting update:');
            console.log('[DEBUG] Property ID:', id);
            console.log('[DEBUG] Current UUID:', window.currentUUID);
            console.log('[DEBUG] Update data keys:', Object.keys(updateData));
            
            // 현재 문서의 소유자 정보 확인
            const currentDoc = await getDoc(doc(db, "properties", id));
            if (currentDoc.exists()) {
                const docData = currentDoc.data();
                console.log('[DEBUG] Document owner:', docData.owner);
                console.log('[DEBUG] Document ownerUuid:', docData.ownerUuid);
            }
            
            await updateDoc(doc(db, "properties", id), updateData);
            finishLog("수정", "성공적으로 변경되었습니다.", "success");
            closeModal('modal-edit');
            window.location.hash = '#home';
        } catch (e) {
            console.error('[DEBUG] Edit error details:', {
                code: e.code,
                message: e.message,
                stack: e.stack
            });
            const errorCode = e.code || 'DB-ERR';
            const errorMessage = e.message || '알 수 없는 오류가 발생했습니다.';
            showErrorCard("수정", errorCode, escapeHtml(errorMessage));
        }
    };
};