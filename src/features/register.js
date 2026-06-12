import { db, auth, storage } from '../config/firebase.js';
import { collection, addDoc, serverTimestamp, Timestamp, doc, updateDoc, getDoc, deleteDoc, getDocs, query } from 'firebase/firestore';
import { ref, uploadString, getDownloadURL, uploadBytes } from 'firebase/storage';
import { updateProgressLog, finishLog, showErrorCard, escapeHtml } from '../utils/logger.js';
import { customPrompt } from '../utils/dialog.js';
import { getMaxVolume, getIncludeYInVolume, getSizeLimitMessage } from '../utils/systemSettings.js';
import Cropper from 'cropperjs';
import pako from 'pako';

// Global cropper instance for image editing
let cropper = null;

// Modal helper function
const closeModal = (id) => {
  const el = document.getElementById(id);
  if (el) { el.classList.add('hidden'); el.style.display = 'none'; }
};

// Combining character blocking for anti-tampering (prevents zalgo/text terror)
function sanitizeCombiningChars(str) {
  if (!str || typeof str !== 'string') return str;
  // Remove combining characters (Unicode ranges: 0300-036F, 1DC0-1DFF, 20D0-20FF, FE20-FE2F)
  // These are the diacritical marks that stack on top of each other
  return str.replace(/[\u0300-\u036F\u1DC0-\u1DFF\u20D0-\u20FF\uFE20-\uFE2F]/g, '');
}

// Compression and Chunking Utilities
class ImageStorageManager {
  static MAX_CHUNK_SIZE = 900000; // 900KB per chunk (under 1MB limit)
  
  // Compress image data using pako
  static compress(bytes) {
    try {
      const compressed = pako.deflate(bytes, { level: 9 });
      console.log(`Original: ${bytes.length} bytes, Compressed: ${compressed.length} bytes, Ratio: ${(compressed.length / bytes.length * 100).toFixed(1)}%`);
      return compressed;
    } catch (error) {
      console.warn('Compression failed:', error);
      return bytes; // Fallback to original
    }
  }
  
  // Decompress image data
  static decompress(compressedBytes) {
    try {
      return pako.inflate(compressedBytes);
    } catch (error) {
      console.warn('Decompression failed:', error);
      return compressedBytes; // Fallback to original
    }
  }
  
  // Split data into chunks
  static chunkData(data) {
    const chunks = [];
    for (let i = 0; i < data.length; i += this.MAX_CHUNK_SIZE) {
      chunks.push(data.slice(i, i + this.MAX_CHUNK_SIZE));
    }
    return chunks;
  }
  
  // Combine chunks
  static combineChunks(chunks) {
    const totalLength = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
    const combined = new Uint8Array(totalLength);
    let offset = 0;
    
    for (const chunk of chunks) {
      combined.set(chunk, offset);
      offset += chunk.length;
    }
    
    return combined;
  }
}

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

// utility to upload base64 image to Firebase Storage
async function uploadToFirebaseStorage(base64) {
  const fileRef = ref(storage, `prop_images/${Date.now()}.png`);
  await uploadString(fileRef, base64, 'data_url');
  return await getDownloadURL(fileRef);
}

// Convert temp image to actual storage URL
async function convertTempImageToStorage(tempUrl) {
  // Handle GAS API stored images
  if (tempUrl.startsWith('gas:')) {
    const gasId = tempUrl.replace('gas:', '');
    console.log(' Converting GAS image to storage, ID:', gasId);
    
    try {
      // Fetch Base122 content from GAS API
      const base122Content = await GASImageAPI.get(gasId);
      
      // Decode Base122 to bytes
      const imageBytes = Base122Encoder.decode(base122Content);
      console.log(` GAS image decoded: ${imageBytes.length} bytes`);
      
      // Convert bytes to base64
      const base64 = btoa(String.fromCharCode(...imageBytes));
      const dataUrl = `data:image/jpeg;base64,${base64}`;
      
      // Upload to Firebase Storage
      return await uploadToFirebaseStorage(dataUrl);
    } catch (error) {
      console.error(' Failed to convert GAS image:', error);
      throw error;
    }
  }
  
  // Handle local temp images
  const tempId = tempUrl.replace('temp:', '');
  const tempDoc = await getDoc(doc(db, 'temp_images', tempId));
  
  if (!tempDoc.exists()) {
    throw new Error('Temp image not found');
  }
  
  const data = tempDoc.data();
  let imageBytes;
  
  // Handle different storage formats
  if (data.compressed) {
    // Single compressed chunk
    imageBytes = ImageStorageManager.decompress(new Uint8Array(data.compressed));
  } else if (data.chunks) {
    // Multiple chunks
    const chunkArrays = data.chunks.map(c => new Uint8Array(c.data));
    const combined = ImageStorageManager.combineChunks(chunkArrays);
    imageBytes = ImageStorageManager.decompress(combined);
  } else if (data.base122) {
    // Base-122 encoded
    imageBytes = Base122Encoder.decode(data.base122);
  } else {
    throw new Error('Unknown temp image format');
  }
  
  // Convert bytes to base64
  const base64 = btoa(String.fromCharCode(...imageBytes));
  const dataUrl = `data:image/jpeg;base64,${base64}`;
  
  // Upload to Firebase Storage
  return await uploadToFirebaseStorage(dataUrl);
}

// helper using freeimage.host as fallback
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
    updateProgressLog("등록", "GAS API 업로드 시도 중...", "info", 55);
    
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
    updateProgressLog("등록", "GAS API 업로드 성공", "success", 60);
    
    return `gas:${gasId}`;
  } catch (gasError) {
    console.warn('GAS API upload failed:', gasError);
  }

  // Fall back to free image hosting as last resort
  console.log('Falling back to free image hosting...');
  return await tryUploadFreeImage(base64OrDataUrl);
}

// 사유지 영역 중복 체크 함수
// 두 3D 영역이 겹치는지 확인 (AABB 충돌 검사)
const checkOverlap = (newBox, existingBox) => {
  // 새 영역의 min/max 계산
  const newMinX = Math.min(newBox.sx, newBox.ex);
  const newMaxX = Math.max(newBox.sx, newBox.ex);
  const newMinY = Math.min(newBox.sy, newBox.ey);
  const newMaxY = Math.max(newBox.sy, newBox.ey);
  const newMinZ = Math.min(newBox.sz, newBox.ez);
  const newMaxZ = Math.max(newBox.sz, newBox.ez);
  
  // 기존 영역의 min/max 계산
  const existMinX = Math.min(existingBox.sx, existingBox.ex);
  const existMaxX = Math.max(existingBox.sx, existingBox.ex);
  const existMinY = Math.min(existingBox.sy, existingBox.ey);
  const existMaxY = Math.max(existingBox.sy, existingBox.ey);
  const existMinZ = Math.min(existingBox.sz, existingBox.ez);
  const existMaxZ = Math.max(existingBox.sz, existingBox.ez);
  
  // AABB 충돌 검사: 각 축에서 겹치는지 확인
  const overlapX = newMinX < existMaxX && newMaxX > existMinX;
  const overlapY = newMinY < existMaxY && newMaxY > existMinY;
  const overlapZ = newMinZ < existMaxZ && newMaxZ > existMinZ;
  
  // 3D에서 모두 겹쳐야 중복
  return overlapX && overlapY && overlapZ;
};

// 사유지 중복 체크 함수
const checkPropertyOverlap = async (newCoords, currentUUID) => {
  try {
    const q = query(collection(db, "properties"));
    const snap = await getDocs(q);
    
    for (const d of snap.docs) {
      const p = d.data();
      // 본인 사유지는 제외 (본인 땅과 겹쳐도 등록 가능)
      if (p.ownerUuid === currentUUID) continue;
      
      // 좌표가 없는 경우 스킵
      if (!p.coords || typeof p.coords.sx !== 'number') continue;
      
      // 월드가 다른 경우 겹치지 않음
      if (p.world && p.world !== document.getElementById('p-world')?.value) continue;
      
      // 영역 중복 체크
      if (checkOverlap(newCoords, p.coords)) {
        return {
          hasOverlap: true,
          overlappingProperty: {
            name: p.name || '이름 없음',
            ownerName: p.ownerName || '알 수 없음',
            coords: p.coords
          }
        };
      }
    }
    
    return { hasOverlap: false };
  } catch (error) {
    console.error('Overlap check error:', error);
    // 오류 시 중복 없음으로 처리 (등록 진행)
    return { hasOverlap: false, error: error.message };
  }
};

// Handle property image upload
const handlePropertyImageUpload = async () => {
  let url = "none"; 
  let hasP = false;
  
  // Check for URL override first
  const urlOverrideInput = document.getElementById('p-file-url');
  const urlOverride = urlOverrideInput ? (urlOverrideInput.value || '').trim() : '';
  if(urlOverride){ 
    url = urlOverride; 
    hasP = true; 
    return { url, hasP };
  }
  
  // Check if cropper is available
  if(typeof cropper === 'undefined' || !cropper || !cropper.getCroppedCanvas || typeof cropper.getCroppedCanvas !== 'function') {
    return { url, hasP };
  }
  
  console.log('🔄 Starting property image upload...');
  updateProgressLog("등록", "이미지 업로드 시작...", "info", 35);
  
  try {
    // Get cropped canvas
    updateProgressLog("등록", "이미지 크롭 중...", "info", 40);
    const cvs = cropper.getCroppedCanvas({width:1200});
    const b64 = cvs.toDataURL('image/jpeg', 0.9);
    
    updateProgressLog("등록", "이미지 서버 전송 중...", "info", 50);
    
    try {
      const imageUrl = await uploadImageBase64(b64);
      url = imageUrl;
      hasP = true;
      updateProgressLog("등록", "이미지 업로드 성공", "success", 70);
      return { url, hasP };
    } catch (e) {
      console.error('image upload failed', e);
      updateProgressLog("등록", "이미지 업로드 실패, URL 입력 요청", "warning", 85);
      
      // Final fallback: ask user for URL
      const userUrl = await customPrompt('업로드 실패', '이미지 URL을 입력하세요 (http(s)...)');
      if(userUrl && /^https?:\/\//i.test(userUrl.trim())){ 
        url = userUrl.trim(); 
        hasP = true; 
        return { url, hasP };
      } else {
        return { url, hasP };
      }
    }
    
  } catch (error) {
    console.error('💥 Property image upload error:', error);
    updateProgressLog("등록", "업로드 실패", "error", 100);
    
    // Final fallback: ask user for URL
    const userUrl = await customPrompt('업로드 실패', '이미지 URL을 입력하세요 (http(s)...)');
    if(userUrl && /^https?:\/\//i.test(userUrl.trim())){ 
      url = userUrl.trim(); 
      hasP = true; 
      return { url, hasP };
    } else {
      return { url, hasP };
    }
  }
};

export const renderRegister = () => `
  <div id="modal-prop" class="modal-overlay hidden">
    <div class="modal-content" style="width:90%; max-width:600px; max-height:80vh; overflow:auto; padding:20px;">
      <button class="close-modal"><i class="fa-solid fa-xmark"></i></button>
      <h2 style="margin-bottom:20px; font-weight:900;">사유지 등록</h2>
      
      <input type="text" id="p-name" placeholder="사유지 이름" required>
      <div style="display:flex; gap:10px; flex-wrap:wrap; margin-bottom:10px;">
        <div style="flex:1;"><label style="font-size:11px; font-weight:bold; color:#888;">시작 좌표 *</label><div style="display:flex; gap:5px;"><input type="number" id="p-sx" placeholder="X" style="margin:0;" required><input type="number" id="p-sy" placeholder="Y" style="margin:0;" required><input type="number" id="p-sz" placeholder="Z" style="margin:0;" required></div></div>
        <div style="flex:1;"><label style="font-size:11px; font-weight:bold; color:#888;">종료 좌표 *</label><div style="display:flex; gap:5px;"><input type="number" id="p-ex" placeholder="X" style="margin:0;" required><input type="number" id="p-ey" placeholder="Y" style="margin:0;" required><input type="number" id="p-ez" placeholder="Z" style="margin:0;" required></div></div>
      </div>
      
      <input type="text" id="p-co" placeholder="공동사유자 닉네임 (쉼표 , 구분)">
      
      <div style="display:flex; gap:10px; align-items:center;">
        <select id="p-type" style="flex:1;"><option value="집">🏠 집</option><option value="상점">🏪 상점</option><option value="농장">🌾 농장</option><option value="별장">🏖️ 별장</option><option value="기타">🏳️ 기타</option></select>
        <select id="p-forsale-status" style="flex:1;"><option value="none">비판매</option><option value="sale">판매중</option></select>
      </div>
      
      <div style="display:flex; gap:10px; align-items:center; margin-top:8px;">
        <select id="p-world" style="flex:1;"><option value="overworld">🌍 오버월드</option><option value="nether">🔥 네더</option></select>
        <select id="p-cur" style="flex:1; display:none;"><option value="가스트 눈물">조각난 화폐</option><option value="종이">화폐</option><option value="책">응축 화폐</option></select>
        <input type="text" id="p-price" placeholder="판매가 입력 (ex: 5바다화폐)" style="flex:1; display:none;">
      </div>
      
      <textarea id="p-desc" placeholder="설명 (HTML 가능)" style="height:80px;"></textarea>
      
      <div style="background:var(--bg); padding:15px; border-radius:12px; margin-bottom:15px;">
        <label style="font-weight:bold; font-size:12px;">사진 첨부 (선택사항)</label>
        <input type="file" id="p-file" accept="image/*" style="background:white; margin-top:5px; padding:8px;">
        <input type="text" id="p-file-url" placeholder="이미지 URL (업로드 실패 시 입력)" style="display:none; margin-top:8px; padding:8px; width:100%;">
        <div id="p-crop-wrap" style="height:200px; display:none; overflow:hidden; margin-top:10px; position:relative; border-radius:10px; border:1px solid #ddd;">
            <img id="p-img" style="max-width:100%;">
            <div style="position:absolute; inset:0; background:rgba(0,0,0,0.5); display:flex; justify-content:center; align-items:center; opacity:0; transition:0.3s; color:white; cursor:pointer; font-weight:bold;" onmouseover="this.style.opacity=1" onmouseout="this.style.opacity=0" onclick="document.getElementById('p-file').click()">이미지 변경하기</div>
        </div>
      </div>
      
      <button id="btn-save-prop" class="btn btn-primary" style="height:55px; font-size:1.1rem;">보안 검증 및 시스템 등록</button>
    </div>
  </div>
`;

export const initRegister = () => {
  // 판매 상태 드롭다운 로직
  const statusEl = document.getElementById('p-forsale-status');
  const handleStatusChange = () => {
    const isSale = statusEl.value === 'sale';
    document.getElementById('p-cur').style.display = isSale ? 'block' : 'none';
    document.getElementById('p-price').style.display = isSale ? 'block' : 'none';
    // 판매중으로 변경될 때 가격 입력 필드에 포커스 (모달이 보일 때만)
    if(isSale && !document.getElementById('p-price').value) {
      const modalProp = document.getElementById('modal-prop');
      if(modalProp && modalProp.style.display !== 'none' && !modalProp.classList.contains('hidden')) {
        document.getElementById('p-price').focus();
      }
    }
  };
  statusEl.onchange = handleStatusChange;
  handleStatusChange(); // 초기 상태 적용
  
  document.getElementById('p-file').onchange = (e) => {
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
    const r = new FileReader(); r.onload=(v)=>{
      const i=document.getElementById('p-img'); i.src=v.target.result;
      if(cropper) cropper.destroy(); cropper=new Cropper(i, {aspectRatio:16/9, viewMode:1, autoCropArea:0.9, responsive:true, movable:true, rotatable:true, zoomable:true});
    }; r.readAsDataURL(f);
  };

  document.getElementById('btn-save-prop').onclick = async () => { 
    // Check if user is banned
    if (window.currentUUID) {
      try {
        const userDoc = await getDoc(doc(db, "users", window.currentUUID));
        if (userDoc.exists() && userDoc.data().banned) {
          return showErrorCard("접속 제한", "BANNED", "정지된 계정은 사유지를 등록할 수 없습니다.");
        }
      } catch (error) {
        console.error('Error checking banned status:', error);
      }
    }
    
    const sx=parseInt(document.getElementById('p-sx').value||0); const sy=parseInt(document.getElementById('p-sy').value||0); const sz=parseInt(document.getElementById('p-sz').value||0);
    const ex=parseInt(document.getElementById('p-ex').value||0); const ey=parseInt(document.getElementById('p-ey').value||0); const ez=parseInt(document.getElementById('p-ez').value||0);
    
    // 다른 사람 사유지와 중복 체크
    updateProgressLog("등록", "사유지 중복 확인 중...", "info", 15);
    const overlapCheck = await checkPropertyOverlap({sx, sy, sz, ex, ey, ez}, window.currentUUID);
    if (overlapCheck.hasOverlap) {
      const p = overlapCheck.overlappingProperty;
      return showErrorCard(
        "등록 거부", 
        "OVERLAP", 
        `다른 사용자의 사유지와 영역이 겹칩니다.\n\n` +
        `중복 사유지: "${escapeHtml(p.name)}" (등록자: ${escapeHtml(p.ownerName)})\n` +
        `해당 영역: (${p.coords.sx}, ${p.coords.sy}, ${p.coords.sz}) ~ (${p.coords.ex}, ${p.coords.ey}, ${p.coords.ez})\n\n` +
        `다른 위치를 선택해주세요.`
      );
    }
    
    // 동적 설정 로드
    const maxVolume = await getMaxVolume();
    const includeY = await getIncludeYInVolume();
    
    // 부피 계산 (Y좌표 포함 여부 적용)
    const vol = includeY 
      ? Math.abs(ex-sx) * Math.abs(ey-sy) * Math.abs(ez-sz)
      : Math.abs(ex-sx) * Math.abs(ez-sz);
    
    // 최대 부피 제한 확인 (0/null = 무제한)
    if(maxVolume !== null && vol > maxVolume) {
      const msg = await getSizeLimitMessage(vol);
      return showErrorCard("등록 거부", "LIMIT", msg);
    }

    updateProgressLog("보안", "보안 검증 중...", "secure", 20);
    
    const { url, hasP } = await handlePropertyImageUpload();
    
    updateProgressLog("등록", "데이터베이스 동기화 중...", "secure", 80);

    try {
      const saleStatus = document.getElementById('p-forsale-status').value;
      const currencyVal = saleStatus === 'sale' ? document.getElementById('p-cur').value : 'none';
      const priceVal = saleStatus === 'sale' ? (document.getElementById('p-price').value || '').trim() : '';

      // 설명에 판매가 추가
      let descVal = document.getElementById('p-desc').value || '';
      if(saleStatus === 'sale' && priceVal) {
        if(/판매가[:：]/i.test(descVal)) {
          descVal = descVal.replace(/판매가[:：]\s*[^\n\r]*/i, `판매가: ${priceVal}`);
        } else {
          descVal = (descVal ? descVal + '\n' : '') + `판매가: ${priceVal}`;
        }
      }

      const propertyDoc = await addDoc(collection(db, "properties"), {
        name: sanitizeCombiningChars(document.getElementById('p-name').value) || "",
        coords: {sx, sy, sz, ex, ey, ez}, type: sanitizeCombiningChars(document.getElementById('p-type').value),
        world: document.getElementById('p-world').value || 'overworld',
        desc: sanitizeCombiningChars(descVal), currency: sanitizeCombiningChars(currencyVal),
        coOwners: sanitizeCombiningChars(document.getElementById('p-co').value).split(',').map(x=>x.trim()).filter(x=>x),
        imageUrl: url, ownerUuid: window.currentUUID, ownerName: sanitizeCombiningChars(document.getElementById('nav-name').innerText),
        createdAt: serverTimestamp(), isReported: false
      });
      
      // Convert temp image to actual storage URL if needed
      if (url.startsWith('temp:')) {
        updateProgressLog("", "", "info", 90);
        try {
          const actualUrl = await convertTempImageToStorage(url);
          if (actualUrl !== url) {
            // Update the property with the actual URL
            await updateDoc(propertyDoc, { imageUrl: actualUrl });
            updateProgressLog("등록", "이미지 최적화 완료", "success", 95);
          }
        } catch (convertError) {
          console.warn('Failed to convert temp image:', convertError);
          // Continue even if conversion fails
        }
      }
      
      finishLog("등록", `성공! 시스템에 등록되었습니다.`, "success");
      closeModal('modal-prop');
      if(cropper){ cropper.destroy(); cropper=null; }
      document.getElementById('p-crop-wrap').style.display='none'; document.getElementById('p-file').value='';
      // Auto-refresh data after successful registration
      if(window.loadData) window.loadData();
    } catch(e) { 
      console.error('Registration error:', e);
      const errorCode = e.code || 'DB-ERR';
      const errorMessage = e.message || '알 수 없는 오류가 발생했습니다.';
      showErrorCard("등록", errorCode, escapeHtml(errorMessage));
    }
  };
};