import { db, auth, storage } from '../config/firebase.js';
import { doc, updateDoc, deleteDoc, collection, query, where, getDocs, getDoc, Timestamp, serverTimestamp } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { updateProgressLog, finishLog, showErrorCard, escapeHtml } from '../utils/logger.js';
import { customConfirm } from '../utils/dialog.js';
import pako from 'pako';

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
        const index = (value >> (bits - 7)) & 0x7F;
        result += chars[index];
        bits -= 7;
      }
    }
    
    if (bits > 0) {
      const index = (value << (7 - bits)) & 0x7F;
      result += chars[index];
    }
    
    return result;
  }
  
  static decode(str) {
    const chars = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz!#$%&\'()*+,-./:;<=>?@[\\]^_`{|}~ ';
    const charMap = {};
    chars.split('').forEach((char, index) => {
      charMap[char] = index;
    });
    
    let result = new Uint8Array(Math.floor(str.length * 7 / 8));
    let value = 0;
    let bits = 0;
    let byteIndex = 0;
    
    for (let char of str) {
      if (charMap[char] === undefined) continue;
      value = (value << 7) | charMap[char];
      bits += 7;
      
      while (bits >= 8) {
        result[byteIndex++] = (value >> (bits - 8)) & 0xFF;
        bits -= 8;
      }
    }
    
    return result.slice(0, byteIndex);
  }
}

export const renderProfile = () => `
  <div id="modal-profile" class="modal-overlay hidden">
    <div class="modal-content" style="padding:0; width:95%; max-width:500px; max-height:95vh; overflow:auto;">
      <div class="canva-banner" style="position:relative;">
        <button class="close-modal"><i class="fa-solid fa-xmark"></i></button>
        <img id="set-head" class="canva-avatar" style="left:15px;">
      </div>
      <div style="padding:80px 30px 30px 30px;">
        <h2 style="font-weight:900; margin-bottom:5px;">계정 환경 설정</h2>
        <p style="color:#888; font-size:12px; margin-bottom:20px;">* 닉네임은 마인크래프트 계정에 종속되어 변경 불가</p>
        
        <div style="background:var(--bg); padding:15px; border-radius:12px; margin:15px 0;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:15px; flex-wrap:wrap; gap:10px;">
            <span style="display:flex; align-items:center; gap:8px; min-width:120px;">🌙 다크 모드</span>
            <input type="checkbox" id="set-dark" style="width:auto; margin:0; transform:scale(1.2);">
          </div>
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:15px; flex-wrap:wrap; gap:10px;">
            <span style="display:flex; align-items:center; gap:8px; min-width:120px;">🔠 글씨 크기 (10-20)</span>
            <div style="display:flex; align-items:center; gap:8px; flex:1; min-width:150px;">
              <input type="range" id="set-font-slider" value="14" min="10" max="20" style="flex:1; height:6px; background:var(--border); border-radius:3px; outline:none; accent:var(--primary);">
              <input type="number" id="set-font" value="14" min="10" max="20" style="width:60px; margin:0; padding:5px; border:1px solid var(--border); border-radius:4px; background:var(--card); color:var(--text);">
              <span style="color:var(--text); font-size:12px;">px</span>
            </div>
          </div>
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
            <span style="display:flex; align-items:center; gap:8px; min-width:120px;">👥 듀얼 로그인 허용</span>
            <input type="checkbox" id="set-dual" style="width:auto; margin:0; transform:scale(1.2);">
          </div>
        </div>
        <button id="btn-set-save" class="btn btn-primary" style="margin-bottom:20px; width:100%; padding:12px;">설정값 저장</button>
        
        <div style="border-top:1px dashed var(--border); padding-top:20px;">
          <h4 style="color:var(--danger); margin-bottom:10px;">⚠️ 위험 구역</h4>
          <div style="margin-bottom:10px;">
            <button id="btn-del-all" class="btn" style="background:#FF9800; color:white; font-size:12px; padding:12px 8px; border-radius:6px; width:100%;">🗑️ 내 사유지 일괄 삭제</button>
          </div>
          <button id="btn-quit" class="btn btn-danger" style="width:100%; padding:14px; border-radius:6px;">계정 영구 탈퇴</button>
        </div>
      </div>
    </div>
  </div>
`;

export const initProfile = async () => {
  // Load user profile image
  const loadProfileImage = async () => {
    try {
      console.log('Starting profile image load...');
      const user = auth.currentUser;
      if (!user) {
        console.log('No authenticated user found');
        return;
      }
      
      const userId = user.email.split('@')[0];
      const avatar = document.getElementById('set-head');
      console.log(`User ID: ${userId}, Avatar element:`, avatar);
      
      // Try to load custom profile image from Firestore - use currentUUID consistently
      console.log(`Loading user data for UUID: ${window.currentUUID}`);
      const userDoc = await getDoc(doc(db, "users", window.currentUUID));
      if (userDoc.exists()) {
        const userData = userDoc.data();
        console.log('User data loaded:', Object.keys(userData));
        
        // Try compressed chunks first (new method)
        if (userData.profileImageChunks && userData.profileImageChunks.length > 0) {
          try {
            console.log(`Loading ${userData.profileImageChunks.length} compressed chunks`);
            const chunks = userData.profileImageChunks
              .sort((a, b) => a.index - b.index) // Ensure correct order
              .map(chunk => new Uint8Array(chunk.data));
            
            const combinedCompressed = ImageStorageManager.combineChunks(chunks);
            const decompressedBytes = ImageStorageManager.decompress(combinedCompressed);
            const blob = new Blob([decompressedBytes], { type: 'image/jpeg' });
            avatar.src = URL.createObjectURL(blob);
            console.log('Compressed chunks loaded successfully');
            
            // Log compression info if available
            if (userData.compressionInfo) {
              console.log(`Compression info: ${userData.compressionInfo.originalSize} → ${userData.compressionInfo.compressedSize} bytes (${userData.compressionInfo.compressionRatio}% compression)`);
            }
            return;
          } catch (e) {
            console.warn('Failed to load compressed chunks:', e);
          }
        }
        
        // Try single compressed data
        if (userData.profileImageCompressed && userData.profileImageCompressed.length > 0) {
          try {
            console.log(`Loading single compressed image (${userData.profileImageCompressed.length} bytes)`);
            const compressedBytes = new Uint8Array(userData.profileImageCompressed);
            const decompressedBytes = ImageStorageManager.decompress(compressedBytes);
            const blob = new Blob([decompressedBytes], { type: 'image/jpeg' });
            avatar.src = URL.createObjectURL(blob);
            console.log('Single compressed image loaded successfully');
            
            // Log compression info if available
            if (userData.compressionInfo) {
              console.log(`Compression info: ${userData.compressionInfo.originalSize} → ${userData.compressionInfo.compressedSize} bytes (${userData.compressionInfo.compressionRatio}% compression)`);
            }
            return;
          } catch (e) {
            console.warn('Failed to load compressed image:', e);
          }
        }
        
        // Fallback to Base-122 (legacy method)
        if (userData.profileImageBase122) {
          try {
            console.log('Loading Base-122 encoded image (legacy)');
            const imageBytes = Base122Encoder.decode(userData.profileImageBase122);
            const blob = new Blob([imageBytes], { type: 'image/jpeg' });
            avatar.src = URL.createObjectURL(blob);
            console.log('Base-122 image loaded successfully');
            return;
          } catch (e) {
            console.warn('Failed to decode Base-122 image:', e);
          }
        }
        
        // Fallback to Firebase Storage URL
        if (userData.profileImage) {
          console.log('Loading Firebase Storage image:', userData.profileImage);
          avatar.src = userData.profileImage;
          return;
        }
      } else {
        console.log('No user document found');
      }
      
      // Fallback to Minecraft avatar
      console.log('Using Minecraft avatar fallback');
      avatar.src = `https://minotar.net/helm/${userId}/100.png`;
    } catch (error) {
      console.error('Failed to load profile image:', error);
      // Fallback to Minecraft avatar
      const user = auth.currentUser;
      if (user) {
        const userId = user.email.split('@')[0];
        document.getElementById('set-head').src = `https://minotar.net/helm/${userId}/100.png`;
      }
    }
  };

  // Load user settings and account info
  const loadUserData = async () => {
    try {
      const userDoc = await getDoc(doc(db, "users", window.currentUUID));
      if (userDoc.exists()) {
        const userData = userDoc.data();
        
        // Load settings
        const settings = userData.settings || {};
        document.getElementById('set-dark').checked = settings.dark || false;
        document.getElementById('set-font').value = settings.font || 14;
        document.getElementById('set-dual').checked = settings.dual || false;
        
        // Apply current settings
        document.body.classList.toggle('dark-mode', settings.dark || false);
        document.body.style.fontSize = (settings.font || 14) + 'px';
      }
    } catch (error) {
      console.warn('Failed to load user data:', error);
    }
  };

  // Handle profile image upload with compression, chunking, and Base-122 fallback
  const handleProfileUpload = async (file) => {
    if (!file) return;
    
    // Validate file
    if (!file.type.startsWith('image/')) {
      showErrorCard("업로드", "INVALID", '이미지 파일만 업로드할 수 있습니다.');
      return;
    }
    
    console.log(`🔄 Starting image upload: ${file.name} (${file.size} bytes)`);
    
    // Show large loading indicator
    updateProgressLog("프로필", "이미지 업로드 시작...", "info", 5);
    updateProgressLog("프로필", "파일 처리 중...", "info", 8);
    
    try {
      // Convert file to bytes
      const arrayBuffer = await file.arrayBuffer();
      let bytes = new Uint8Array(arrayBuffer);
      console.log(`📊 Converted to bytes: ${bytes.length} bytes`);
      
      // 1. Try Firebase Storage first
      try {
        console.log('🔥 Attempting Firebase Storage upload...');
        updateProgressLog("프로필", "Firebase Storage 시도 중...", "info", 10);
        
        const user = auth.currentUser;
        const userId = user.email.split('@')[0];
        const storageRef = ref(storage, `profile-images/${userId}/${Date.now()}_${file.name}`);
        
        updateProgressLog("프로필", "스토리지 경로 생성 완료", "info", 15);
        
        // Upload to Firebase Storage with timeout
        const uploadPromise = uploadBytes(storageRef, file);
        const timeoutPromise = new Promise((_, reject) => 
          setTimeout(() => reject(new Error('Firebase Storage upload timeout')), 15000) // 30초 → 15초로 단축
        );
        
        await Promise.race([uploadPromise, timeoutPromise]);
        console.log('✅ Firebase Storage upload successful');
        updateProgressLog("프로필", "Firebase Storage 업로드 성공", "success", 35);
        
        // Get download URL
        updateProgressLog("프로필", "다운로드 URL 요청 중...", "info", 40);
        const downloadURL = await getDownloadURL(storageRef);
        console.log('🔗 Got download URL:', downloadURL);
        updateProgressLog("프로필", "다운로드 URL 획득", "success", 50);
        
        // Update user document - use currentUUID consistently
        updateProgressLog("프로필", "Firestore 문서 업데이트 중...", "info", 60);
        await updateDoc(doc(db, "users", window.currentUUID), {
          profileImage: downloadURL,
          profileImageCompressed: null, // Clear compressed data
          profileImageChunks: null, // Clear chunks
          profileImageBase122: null, // Clear Base-122
          updatedAt: serverTimestamp()
        });
        console.log('💾 User document updated with Firebase Storage URL');
        updateProgressLog("프로필", "Firestore 저장 완료", "success", 75);
        
        // Update avatar display
        updateProgressLog("프로필", "프로필 이미지 적용 중...", "info", 85);
        document.getElementById('set-head').src = downloadURL;
        updateProgressLog("프로필", "프로필 이미지 표시 완료", "success", 95);
        
        finishLog("프로필", "이미지 업로드 완료 (Firebase)", "success");
        return; // Success, exit early
        
      } catch (storageError) {
        console.error('❌ Firebase Storage failed:', storageError);
        updateProgressLog("프로필", "Firebase Storage 실패, 압축 시도 중...", "warning", 30);
        console.log('🔄 Falling back to compressed storage...');
        
        // 2. Try compressed storage
        try {
          console.log('🗜️ Attempting compression...');
          updateProgressLog("프로필", "이미지 압축 중...", "info", 40);
          
          const compressedBytes = ImageStorageManager.compress(bytes);
          console.log(`📉 Compression: ${bytes.length} → ${compressedBytes.length} bytes (${(compressedBytes.length / bytes.length * 100).toFixed(1)}% compression)`);
          updateProgressLog("프로필", `압축 완료 (${(compressedBytes.length / bytes.length * 100).toFixed(1)}%)`, "success", 50);
          
          // Check if compressed data needs chunking
          const needsChunking = compressedBytes.length > ImageStorageManager.MAX_CHUNK_SIZE;
          
          if (needsChunking) {
            console.log('📦 Data needs chunking...');
            updateProgressLog("프로필", "데이터 분할 중...", "info", 60);
            
            // Split into chunks
            const chunks = ImageStorageManager.chunkData(compressedBytes);
            console.log(`🔪 Splitting into ${chunks.length} chunks, total size: ${compressedBytes.length} bytes`);
            updateProgressLog("프로필", `${chunks.length}개 조각으로 분할 완료`, "success", 70);
            
            // Store chunks in Firestore with timeout
            const chunkData = chunks.map((chunk, index) => ({
              index,
              data: Array.from(chunk), // Convert Uint8Array to array for Firestore
              size: chunk.length
            }));
            
            updateProgressLog("프로필", "Firestore에 청크 저장 중...", "info", 80);
            
            const updatePromise = updateDoc(doc(db, "users", window.currentUUID), {
              profileImageChunks: chunkData,
              profileImageCompressed: null, // Clear single compressed data
              profileImage: null, // Clear Firebase URL
              profileImageBase122: null, // Clear Base-122
              compressionInfo: {
                originalSize: bytes.length,
                compressedSize: compressedBytes.length,
                chunkCount: chunks.length,
                compressionRatio: (compressedBytes.length / bytes.length * 100).toFixed(1)
              },
              updatedAt: serverTimestamp()
            });
            
            const timeoutPromise = new Promise((_, reject) => 
              setTimeout(() => reject(new Error('Firestore chunk upload timeout')), 15000) // 30초 → 15초로 단축
            );
            
            await Promise.race([updatePromise, timeoutPromise]);
            console.log('✅ Chunks uploaded successfully');
            updateProgressLog("프로필", "청크 업로드 성공", "success", 90);
            
            // Decompress and display
            const decompressedBytes = ImageStorageManager.decompress(compressedBytes);
            const blob = new Blob([decompressedBytes], { type: file.type });
            document.getElementById('set-head').src = URL.createObjectURL(blob);
            
            finishLog("프로필", `이미지 업로드 완료 (압축+분할 ${chunks.length}개)`, "success");
            return; // Success, exit early
            
          } else {
            console.log('📄 Single chunk upload...');
            updateProgressLog("프로필", "단일 청크 업로드 중...", "info", 70);
            
            // Store as single compressed chunk
            const updatePromise = updateDoc(doc(db, "users", window.currentUUID), {
              profileImageCompressed: Array.from(compressedBytes), // Convert to array for Firestore
              profileImageChunks: null, // Clear chunks
              profileImage: null, // Clear Firebase URL
              profileImageBase122: null, // Clear Base-122
              compressionInfo: {
                originalSize: bytes.length,
                compressedSize: compressedBytes.length,
                chunkCount: 1,
                compressionRatio: (compressedBytes.length / bytes.length * 100).toFixed(1)
              },
              updatedAt: serverTimestamp()
            });
            
            const timeoutPromise = new Promise((_, reject) => 
              setTimeout(() => reject(new Error('Firestore compressed upload timeout')), 15000) // 30초 → 15초로 단축
            );
            
            await Promise.race([updatePromise, timeoutPromise]);
            console.log('✅ Compressed data uploaded successfully');
            updateProgressLog("프로필", "압축 데이터 업로드 성공", "success", 90);
            
            // Decompress and display
            const decompressedBytes = ImageStorageManager.decompress(compressedBytes);
            const blob = new Blob([decompressedBytes], { type: file.type });
            document.getElementById('set-head').src = URL.createObjectURL(blob);
            
            finishLog("프로필", `이미지 업로드 완료 (압축 ${(compressedBytes.length / bytes.length * 100).toFixed(1)}%)`, "success");
            return; // Success, exit early
          }
          
        } catch (compressionError) {
          console.error('❌ Compressed storage failed:', compressionError);
          updateProgressLog("프로필", "압축 저장 실패, Base-122 시도 중...", "warning", 60);
          console.log('🔄 Falling back to Base-122 encoding...');
          
          // 3. Try Base-122 as last resort
          try {
            console.log('🔤 Attempting Base-122 encoding...');
            updateProgressLog("프로필", "Base-122 인코딩 중...", "info", 70);
            
            const base122String = Base122Encoder.encode(bytes);
            console.log(`📝 Base-122 encoded: ${base122String.length} characters`);
            updateProgressLog("프로필", `Base-122 인코딩 완료 (${base122String.length}자)`, "success", 80);
            
            const updatePromise = updateDoc(doc(db, "users", window.currentUUID), {
              profileImageBase122: base122String,
              profileImage: null, // Clear Firebase URL
              profileImageCompressed: null, // Clear compressed data
              profileImageChunks: null, // Clear chunks
              updatedAt: serverTimestamp()
            });
            
            const timeoutPromise = new Promise((_, reject) => 
              setTimeout(() => reject(new Error('Base-122 upload timeout')), 15000) // 30초 → 15초로 단축
            );
            
            await Promise.race([updatePromise, timeoutPromise]);
            console.log('✅ Base-122 upload successful');
            updateProgressLog("프로필", "Base-122 업로드 성공", "success", 90);
            
            // Create blob from Base-122
            const imageBytes = Base122Encoder.decode(base122String);
            const blob = new Blob([imageBytes], { type: file.type });
            document.getElementById('set-head').src = URL.createObjectURL(blob);
            
            finishLog("프로필", "이미지 업로드 완료 (Base-122)", "success");
            
          } catch (base122Error) {
            console.error('❌ Base-122 encoding failed:', base122Error);
            updateProgressLog("프로필", "Base-122 실패, 모든 방법 실패", "error", 100);
            throw new Error('All upload methods failed');
          }
        }
      }
      
    } catch (error) {
      console.error('💥 Profile upload error:', error);
      console.error('📊 Error details:', {
        message: error.message,
        stack: error.stack,
        fileName: file.name,
        fileSize: file.size
      });
      updateProgressLog("프로필", "업로드 실패", "error", 100);
      showErrorCard("업로드", "ERROR", `프로필 이미지 업로드에 실패했습니다: ${escapeHtml(error.message)}`);
    }
  };

  // Initialize
  await loadProfileImage();
  await loadUserData();

  // Setup font slider live sync before events
  const fontSlider = document.getElementById('set-font-slider');
  const fontInput = document.getElementById('set-font');
  if (fontSlider && fontInput) {
    fontSlider.oninput = (e) => {
      const value = e.target.value;
      fontInput.value = value;
      document.body.style.fontSize = value + 'px';
    };
    
    fontInput.oninput = (e) => {
      const value = Math.min(20, Math.max(10, parseInt(e.target.value) || 14));
      fontSlider.value = value;
      fontInput.value = value;
      document.body.style.fontSize = value + 'px';
    };
  }

  // Event Listeners
  
  // Profile upload (using existing click handler pattern)
  document.getElementById('set-head').onclick = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = (e) => {
      const file = e.target.files[0];
      if (file) {
        handleProfileUpload(file);
      }
    };
    input.click();
  };

  // Save settings
  document.getElementById('btn-set-save').onclick = async () => {
    updateProgressLog("설정", "저장 중", "secure", 50);
    
    try {
      const dark = document.getElementById('set-dark').checked;
      const font = parseInt(document.getElementById('set-font').value) || 14;
      const dual = document.getElementById('set-dual').checked;
      
      // Apply settings immediately
      document.body.classList.toggle('dark-mode', dark);
      document.body.style.fontSize = font + 'px';
      
      // Save to database
      await updateDoc(doc(db, "users", window.currentUUID), { 
        settings: { dark, font, dual },
        updatedAt: serverTimestamp()
      });
      
      finishLog("설정", "저장 완료", "success");
    } catch (error) {
      showErrorCard("설정", "ERROR", "설정 저장에 실패했습니다.");
    }
  };

  // Delete all properties
  document.getElementById('btn-del-all').onclick = async () => {
    try {
      const snap = await getDocs(query(collection(db, "properties"), where("ownerUuid", "==", window.currentUUID)));
      if (snap.empty) {
        return showErrorCard("삭제", "INFO", "삭제할 사유지가 없습니다.");
      }
      
      const ok = await customConfirm(`정말 ${snap.size}개의 모든 사유지를 삭제하시겠습니까? 이 작업은 되돌릴 수 없습니다.`);
      if(!ok) return;
      
      updateProgressLog("삭제", "일괄 삭제 중...", "secure", 60);
      
      for(let dDoc of snap.docs) {
        await deleteDoc(dDoc.ref);
      }
      
      finishLog("삭제", `${snap.size}개 사유지 삭제 완료`, "success"); 
      if(window.loadData) window.loadData();
    } catch (error) {
      showErrorCard("삭제", "ERROR", "사유지 삭제에 실패했습니다.");
    }
  };

  // Account deletion
  document.getElementById('btn-quit').onclick = async () => {
    try {
      const snap = await getDocs(query(collection(db, "properties"), where("ownerUuid", "==", window.currentUUID)));
      if(!snap.empty) {
        return showErrorCard("탈퇴", "DENIED", "사유지를 먼저 모두 삭제하십시오.");
      }
      
      const ok = await customConfirm("⚠️ 영구 탈퇴 경고\n\n계정을 영구적으로 삭제하면 모든 데이터가 복구 불가능하게 삭제됩니다. 정말 탈퇴하시겠습니까?");
      if(!ok) return;
      
      await deleteDoc(doc(db, "users", window.currentUUID));
      await auth.signOut();
      window.location.hash = '#login';
      window.location.reload();
    } catch (error) {
      showErrorCard("탈퇴", "ERROR", "탈퇴 처리 중 오류가 발생했습니다.");
    }
  };
};
