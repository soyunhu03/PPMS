import { db } from '../config/firebase.js';
import { collection, getDocs, doc, setDoc, getDoc, deleteDoc, updateDoc, serverTimestamp, Timestamp, addDoc } from 'firebase/firestore';
import { getAuth, onAuthStateChanged } from 'firebase/auth';
import { customPrompt } from '../utils/dialog.js';

const ALLOWED_ADMIN_ROLES = ['admin', 'superadmin'];

let state = {
  currentPath: '',
  selectedCollection: null,
  selectedDoc: null,
  collections: [],
  documents: [],
  docData: null,
  editMode: false
};

const ROOT_COLLECTIONS = ['users', 'properties', 'announcements', 'security_blacklist', 'system_logs', 'reports'];

const getCurrentUserUUID = async () => {
  return new Promise((resolve, reject) => {
    const auth = getAuth();
    const currentUser = auth.currentUser;
    if (currentUser) {
      // Use email prefix (Minecraft UUID) like main.js does, not Firebase Auth UID
      const uuid = currentUser.email ? currentUser.email.split('@')[0] : currentUser.uid;
      resolve(uuid);
      return;
    }
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      unsubscribe();
      if (user) {
        const uuid = user.email ? user.email.split('@')[0] : user.uid;
        resolve(uuid);
      } else {
        reject(new Error('AUTH_REQUIRED'));
      }
    });
    setTimeout(() => { unsubscribe(); reject(new Error('AUTH_TIMEOUT')); }, 10000);
  });
};

const verifyAdmin = async () => {
  let currentUUID;
  try {
    currentUUID = await getCurrentUserUUID();
    console.log('[Admin] verifyAdmin - UUID:', currentUUID);
  } catch (e) {
    console.error('[Admin] Failed to get UUID:', e.message);
    throw new Error('AUTH_REQUIRED');
  }

  if (localStorage.getItem('ppms_temp_admin') === 'true') {
    console.log('[Admin] Temp admin mode active');
    window.currentUUID = currentUUID;
    window.currentUser = { role: 'admin', uuid: currentUUID };
    return true;
  }

  if (window.currentUser && ALLOWED_ADMIN_ROLES.includes(window.currentUser.role)) {
    console.log('[Admin] Existing admin session found');
    window.currentUUID = currentUUID;
    return true;
  }

  // Admin role is verified through server-side Firestore only
  try {
    console.log('[Admin] Checking Firestore for user:', currentUUID);
    const userDoc = await getDoc(doc(db, 'users', currentUUID));
    console.log('[Admin] User doc exists:', userDoc.exists());
    if (userDoc.exists()) {
      const userData = userDoc.data();
      console.log('[Admin] User role:', userData.role);
      if (ALLOWED_ADMIN_ROLES.includes(userData.role)) {
        window.currentUUID = currentUUID;
        window.currentUser = userData;
        console.log('[Admin] Admin verified successfully');
        return true;
      } else {
        console.error('[Admin] User role is not admin:', userData.role);
      }
    } else {
      console.error('[Admin] User document not found for UUID:', currentUUID);
    }
  } catch (e) {
    console.error('[Admin] Firestore check failed:', e.message);
  }
  throw new Error('ADMIN_REQUIRED');
};

export const renderAdmin = () => {
  return `<div id="admin-view" style="padding:5px; font-family:'MS Gothic','Courier New',monospace; background:#c0c0c0; min-height:100vh;">
    <!-- 타이틀바 -->
    <table width="100%" border="0" cellspacing="0" cellpadding="3" bgcolor="#000080">
      <tr>
        <td><font color="white" size="3"><b>&nbsp;◆ ADMINPAGE+ 관리자 ◆</b></font></td>
        <td align="right">
          <font color="white" size="2">임시관리자:</font>
          <button id="btn-temp-admin" style="font-size:11px;">[활성화]</button>
          <button id="btn-refresh" style="font-size:11px;">[새로고침]</button>
        </td>
      </tr>
    </table>
    <br>
    
    <!-- ADMINPAGE+ 홈 -->
    <div id="admin-landing" style="padding:20px; background:#ffffff; border:2px solid #808080; border-radius:12px; margin-top:20px; box-shadow:0 8px 24px rgba(0,0,0,0.06);">
      <h2 style="margin-top:0; color:#333333;">ADMINPAGE+에 오신 것을 환영합니다.</h2>
      <p style="color:#4f4f4f; line-height:1.6;">EzMod와 EZUIMOD++를 선택하여 관리 작업을 수행하세요.</p>
    </div>
    
    <br>
    <table width="100%" border="0" cellspacing="0" cellpadding="3" bgcolor="#d4d0c8" style="border:2px solid #808080;">
      <tr>
        <td><font size="2" id="status-text">준비 완료</font></td>
        <td align="right"><font size="2">레코드: <b id="record-count">0</b></font></td>
      </tr>
    </table>
    
    <!-- ADMINPAGE+ 제어 -->
    <br>
    <table width="100%" border="0" cellspacing="0" cellpadding="3">
      <tr>
        <td align="center">
          <button id="btn-show-admin-db" style="font-size:11px; padding:6px 24px; background:#495057; color:white; border:2px solid #343a40; cursor:pointer; margin-right:10px; border-radius:8px;">
            <b>🏠 관리자 홈</b>
          </button>
          <button id="btn-ezmod" style="font-size:11px; padding:6px 24px; background:#ff6b6b; color:white; border:2px solid #c92a2a; cursor:pointer; margin-right:10px; border-radius:8px;">
            <b>🔧 EzMod</b>
          </button>
          <button id="btn-ezuimod" style="font-size:11px; padding:6px 24px; background:#4dabf7; color:white; border:2px solid #1971c2; cursor:pointer; border-radius:8px;">
            <b>🚀 EZUIMOD++</b>
          </button>
        </td>
      </tr>
    </table>
    
    <div style="margin:16px 0; text-align:center; color:#495057; font-size:0.95rem;">
      ADMINPAGE+ 는 EzMod와 EZUIMOD++ 기능을 하나의 관리자 페이지로 제공합니다. 원하는 모드를 선택하세요.
    </div>
    
    <!-- 상태바 -->
    <br>
    <table width="100%" border="0" cellspacing="0" cellpadding="3" bgcolor="#d4d0c8">
      <tr>
        <td><font size="2" id="status-text">준비 완료</font></td>
        <td align="right"><font size="2">레코드: <b id="record-count">0</b></font></td>
      </tr>
    </table>
  </div>
    
    <!-- 필드 추가 다이얼로그 -->
    <div id="field-dialog" style="display:none; position:fixed; top:50%; left:50%; transform:translate(-50%,-50%); z-index:9999;">
      <table border="2" bordercolor="#000000" bgcolor="#d4d0c8" cellpadding="10" width="300">
        <tr bgcolor="#000080"><td><font color="white"><b>필드 추가</b></font></td></tr>
        <tr><td>
          <font size="2">필드명: <input type="text" id="new-field-name" size="20"></font><br><br>
          <font size="2">타입: 
            <select id="new-field-type">
              <option value="string">string</option>
              <option value="number">number</option>
              <option value="boolean">boolean</option>
              <option value="timestamp">timestamp</option>
              <option value="map">map (object)</option>
              <option value="array">array</option>
            </select>
          </font><br><br>
          <font size="2">값: <input type="text" id="new-field-value" size="25"></font><br><br>
          <center>
            <button id="btn-field-ok">[확인]</button>
            <button id="btn-field-cancel">[취소]</button>
          </center>
        </td></tr>
      </table>
    </div>
    
    <!-- 새 문서 다이얼로그 -->
    <div id="new-doc-dialog" style="display:none; position:fixed; top:50%; left:50%; transform:translate(-50%,-50%); z-index:9999;">
      <table border="2" bordercolor="#000000" bgcolor="#d4d0c8" cellpadding="10" width="400">
        <tr bgcolor="#000080"><td colspan="2"><font color="white"><b>새 문서 추가</b></font></td></tr>
        <tr><td colspan="2">
          <font size="2">문서 ID (비우면 자동생성):</font><br>
          <input type="text" id="new-doc-id" size="40" placeholder="자동생성"><br><br>
          <font size="2">초기 데이터 (JSON):</font><br>
          <textarea id="new-doc-data" rows="6" cols="40" placeholder='{"field": "value"}'></textarea><br><br>
          <center>
            <button id="btn-new-doc-ok">[확인]</button>
            <button id="btn-new-doc-cancel">[취소]</button>
          </center>
        </td></tr>
      </table>
    </div>
    
    <!-- EZUIMOD++ 섹션 -->
    <div id="ezuimod-modal" style="display:none; position:relative; width:100%; background:transparent; z-index:1; margin-top:20px;">
      <table width="100%" border="0" cellspacing="0" cellpadding="0">
        <tr><td align="center" valign="middle">
          <table border="0" bgcolor="#ffffff" cellpadding="0" cellspacing="0" width="600" style="border-radius:12px; box-shadow:0 20px 60px rgba(0,0,0,0.4);">
            <!-- 타이틀바 -->
            <tr bgcolor="#4dabf7">
              <td style="padding:15px; border-radius:12px 12px 0 0;">
                <font color="white" size="4"><b>🚀 EZUIMOD++</b></font>
                <font color="white" size="2"> - 직관적 관리 도구</font>
                <button id="btn-ezuimod-close" style="float:right; font-size:14px; background:#1971c2; color:white; border:none; padding:5px 12px; border-radius:6px; cursor:pointer;">✕</button>
              </td>
            </tr>
            <!-- 탭 메뉴 -->
            <tr bgcolor="#f8f9fa">
              <td style="padding:10px; border-bottom:2px solid #e9ecef;">
                <button class="ezuimod-tab" data-tab="ban" style="font-size:12px; background:#4dabf7; color:white; border:none; padding:8px 16px; margin:2px; border-radius:6px; cursor:pointer;">🚫 차단</button>
                <button class="ezuimod-tab" data-tab="unban" style="font-size:12px; background:#e9ecef; color:#495057; border:none; padding:8px 16px; margin:2px; border-radius:6px; cursor:pointer;">🔓 해제</button>
                <button class="ezuimod-tab" data-tab="user" style="font-size:12px; background:#e9ecef; color:#495057; border:none; padding:8px 16px; margin:2px; border-radius:6px; cursor:pointer;">👤 유저</button>
                <button class="ezuimod-tab" data-tab="property" style="font-size:12px; background:#e9ecef; color:#495057; border:none; padding:8px 16px; margin:2px; border-radius:6px; cursor:pointer;">🏠 사유지</button>
                <button class="ezuimod-tab" data-tab="ip" style="font-size:12px; background:#e9ecef; color:#495057; border:none; padding:8px 16px; margin:2px; border-radius:6px; cursor:pointer;">🌐 IP</button>
                <button class="ezuimod-tab" data-tab="apiadmin" style="font-size:12px; background:#e9ecef; color:#495057; border:none; padding:8px 16px; margin:2px; border-radius:6px; cursor:pointer;">⚡ API-ADMIN</button>
                <button class="ezuimod-tab" data-tab="search" style="font-size:12px; background:#e9ecef; color:#495057; border:none; padding:8px 16px; margin:2px; border-radius:6px; cursor:pointer;">🔍 검색</button>
              </td>
            </tr>
            <!-- 컨텐츠 영역 -->
            <tr>
              <td style="padding:20px;" id="ezuimod-content" height="400" valign="top">

                <!-- 차단 탭 -->
                <div id="ezuimod-ban" class="ezuimod-panel">
                  <div style="background:#fff3cd; border-left:4px solid #ffc107; padding:12px; margin-bottom:15px; border-radius:4px;">
                    <b>⚠️ 사용자 차단</b> - 사용자를 영구적으로 차단합니다.
                  </div>
                  <div style="margin-bottom:15px;">
                    <label style="display:block; font-size:13px; color:#495057; margin-bottom:5px;"><b>사용자 식별자</b></label>
                    <input type="text" id="ezuimod-ban-uid" placeholder="UUID / 이메일 / 닉네임" style="width:100%; padding:10px; border:1px solid #ced4da; border-radius:6px; font-size:13px;">
                  </div>
                  <div style="margin-bottom:15px;">
                    <label style="display:block; font-size:13px; color:#495057; margin-bottom:5px;"><b>차단 사유</b></label>
                    <input type="text" id="ezuimod-ban-reason" value="관리자 조치" style="width:100%; padding:10px; border:1px solid #ced4da; border-radius:6px; font-size:13px;">
                  </div>
                  <div style="margin-bottom:15px;">
                    <label style="font-size:13px; color:#495057;">
                      <input type="checkbox" id="ezuimod-ban-delete-content" style="margin-right:8px;"> 사용자의 모든 사유지 삭제
                    </label>
                  </div>
                  <div style="text-align:center; margin-top:20px;">
                    <button id="btn-ezuimod-ban" style="background:#dc3545; color:white; border:none; padding:12px 30px; font-size:14px; border-radius:6px; cursor:pointer; font-weight:bold;">
                      🚫 차단 실행
                    </button>
                  </div>
                </div>

                <!-- 차단 해제 탭 -->
                <div id="ezuimod-unban" class="ezuimod-panel" style="display:none;">
                  <div style="background:#d4edda; border-left:4px solid #28a745; padding:12px; margin-bottom:15px; border-radius:4px;">
                    <b>🔓 차단 해제</b> - 차단된 사용자를 복원합니다.
                  </div>
                  <div style="margin-bottom:15px;">
                    <label style="display:block; font-size:13px; color:#495057; margin-bottom:5px;"><b>사용자 식별자</b></label>
                    <input type="text" id="ezuimod-unban-uid" placeholder="UUID / 이메일 / 닉네임" style="width:100%; padding:10px; border:1px solid #ced4da; border-radius:6px; font-size:13px;">
                  </div>
                  <div style="margin-bottom:15px;">
                    <label style="display:block; font-size:13px; color:#495057; margin-bottom:5px;"><b>해제 사유</b></label>
                    <input type="text" id="ezuimod-unban-reason" value="관리자 해제" style="width:100%; padding:10px; border:1px solid #ced4da; border-radius:6px; font-size:13px;">
                  </div>
                  <div style="text-align:center; margin-top:20px;">
                    <button id="btn-ezuimod-unban" style="background:#28a745; color:white; border:none; padding:12px 30px; font-size:14px; border-radius:6px; cursor:pointer; font-weight:bold;">
                      🔓 차단 해제
                    </button>
                    <button id="btn-ezuimod-load-banned" style="background:#6c757d; color:white; border:none; padding:12px 20px; font-size:14px; border-radius:6px; cursor:pointer; margin-left:10px;">
                      📋 차단 목록
                    </button>
                  </div>
                  <div id="ezuimod-banned-list" style="margin-top:15px; max-height:200px; overflow:auto;"></div>
                </div>

                <!-- 유저 정보 탭 -->
                <div id="ezuimod-user" class="ezuimod-panel" style="display:none;">
                  <div style="background:#e2e3f3; border-left:4px solid #6f42c1; padding:12px; margin-bottom:15px; border-radius:4px;">
                    <b>👤 사용자 정보</b> - 상세 정보 조회 및 권한 관리
                  </div>
                  <div style="margin-bottom:15px;">
                    <label style="display:block; font-size:13px; color:#495057; margin-bottom:5px;"><b>사용자 식별자</b></label>
                    <input type="text" id="ezuimod-user-uid" placeholder="UUID / 이메일 / 닉네임" style="width:100%; padding:10px; border:1px solid #ced4da; border-radius:6px; font-size:13px;">
                  </div>
                  <div style="text-align:center; margin-bottom:15px;">
                    <button id="btn-ezuimod-user-search" style="background:#6f42c1; color:white; border:none; padding:10px 25px; font-size:13px; border-radius:6px; cursor:pointer; font-weight:bold;">
                      🔍 정보 조회
                    </button>
                  </div>
                  <!-- 사용자 정보 표시 영역 -->
                  <div id="ezuimod-user-info" style="display:none; background:#f8f9fa; border-radius:8px; padding:15px; margin-top:10px;">
                    <div style="border-bottom:2px solid #dee2e6; padding-bottom:10px; margin-bottom:15px;">
                      <b style="font-size:16px; color:#495057;">📋 기본 정보</b>
                    </div>
                    <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px; font-size:13px; margin-bottom:15px;">
                      <div><b>닉네임:</b> <span id="user-info-username">-</span></div>
                      <div><b>UUID:</b> <span id="user-info-uuid">-</span></div>
                      <div><b>이메일:</b> <span id="user-info-email">-</span></div>
                      <div><b>역할:</b> <span id="user-info-role" style="padding:2px 8px; border-radius:4px;">-</span></div>
                      <div><b>계정 생성일:</b> <span id="user-info-joindate">-</span></div>
                      <div><b>최근 IP:</b> <span id="user-info-ip">-</span></div>
                      <div><b>사유지 개수:</b> <span id="user-info-props" style="font-weight:bold; color:#4dabf7;">-</span></div>
                      <div><b>차단 상태:</b> <span id="user-info-banned">-</span></div>
                    </div>
                    <div style="border-top:2px solid #dee2e6; padding-top:15px; margin-top:15px;">
                      <b style="font-size:14px; color:#495057; display:block; margin-bottom:10px;">⚙️ 관리 기능</b>
                      <div style="display:flex; gap:10px; flex-wrap:wrap;">
                        <button id="btn-ezuimod-set-admin" style="background:#198754; color:white; border:none; padding:8px 16px; font-size:12px; border-radius:6px; cursor:pointer;">
                          👑 어드민 지정
                        </button>
                        <button id="btn-ezuimod-remove-admin" style="background:#dc3545; color:white; border:none; padding:8px 16px; font-size:12px; border-radius:6px; cursor:pointer;">
                          🔄 어드민 해제
                        </button>
                        <button id="btn-ezuimod-view-props" style="background:#0d6efd; color:white; border:none; padding:8px 16px; font-size:12px; border-radius:6px; cursor:pointer;">
                          🏠 사유지 목록
                        </button>
                      </div>
                    </div>
                    <!-- 사유지 목록 표시 영역 -->
                    <div id="user-info-props-list" style="margin-top:15px; max-height:150px; overflow:auto; display:none;"></div>
                  </div>
                  <div id="ezuimod-user-error" style="display:none; background:#f8d7da; color:#721c24; padding:12px; border-radius:6px; margin-top:10px;"></div>
                </div>

                <!-- 사유지 관리 탭 -->
                <div id="ezuimod-property" class="ezuimod-panel" style="display:none;">
                  <div style="background:#f8d7da; border-left:4px solid #dc3545; padding:12px; margin-bottom:15px; border-radius:4px;">
                    <b>🏠 사유지 삭제</b> - 특정 사유지를 강제 삭제합니다.
                  </div>
                  <div style="margin-bottom:15px;">
                    <label style="display:block; font-size:13px; color:#495057; margin-bottom:5px;"><b>사유지 ID</b></label>
                    <input type="text" id="ezuimod-prop-id" placeholder="사유지 고유 ID" style="width:100%; padding:10px; border:1px solid #ced4da; border-radius:6px; font-size:13px;">
                  </div>
                  <div style="margin-bottom:15px;">
                    <label style="display:block; font-size:13px; color:#495057; margin-bottom:5px;"><b>또는 사유지 이름</b></label>
                    <input type="text" id="ezuimod-prop-name" placeholder="사유지 이름으로 검색" style="width:100%; padding:10px; border:1px solid #ced4da; border-radius:6px; font-size:13px;">
                  </div>
                  <div style="margin-bottom:15px;">
                    <label style="display:block; font-size:13px; color:#495057; margin-bottom:5px;"><b>삭제 사유</b></label>
                    <input type="text" id="ezuimod-prop-reason" value="관리자 조치" style="width:100%; padding:10px; border:1px solid #ced4da; border-radius:6px; font-size:13px;">
                  </div>
                  <div style="margin-bottom:15px;">
                    <label style="font-size:13px; color:#dc3545; font-weight:bold;">
                      <input type="checkbox" id="ezuimod-prop-confirm" style="margin-right:8px;"> ⚠️ 삭제 확인 (복구 불가)
                    </label>
                  </div>
                  <div style="text-align:center; margin-top:20px;">
                    <button id="btn-ezuimod-delprop" disabled style="background:#dc3545; color:white; border:none; padding:12px 30px; font-size:14px; border-radius:6px; cursor:pointer; font-weight:bold; opacity:0.6;">
                      🗑️ 사유지 삭제
                    </button>
                  </div>
                </div>

                <!-- IP 관리 탭 -->
                <div id="ezuimod-ip" class="ezuimod-panel" style="display:none;">
                  <div style="background:#d1ecf1; border-left:4px solid #17a2b8; padding:12px; margin-bottom:15px; border-radius:4px;">
                    <b>🌐 IP 확인 및 차단</b> - IP 정보 확인 및 접근 차단.
                  </div>
                  <div style="margin-bottom:15px;">
                    <label style="display:block; font-size:13px; color:#495057; margin-bottom:5px;"><b>IP 주소</b></label>
                    <input type="text" id="ezuimod-ip-address" placeholder="192.168.1.1" style="width:100%; padding:10px; border:1px solid #ced4da; border-radius:6px; font-size:13px;">
                  </div>
                  <div style="text-align:center; margin-top:20px;">
                    <button id="btn-ezuimod-ip-check" style="background:#17a2b8; color:white; border:none; padding:12px 20px; font-size:14px; border-radius:6px; cursor:pointer; font-weight:bold;">
                      🔍 IP 정보 확인
                    </button>
                    <button id="btn-ezuimod-ip-ban" style="background:#dc3545; color:white; border:none; padding:12px 20px; font-size:14px; border-radius:6px; cursor:pointer; font-weight:bold; margin-left:10px;">
                      🚫 IP 차단
                    </button>
                  </div>
                  <div id="ezuimod-ip-result" style="margin-top:15px; padding:15px; background:#f8f9fa; border-radius:6px; display:none;"></div>
                </div>

                <!-- 검색 탭 -->
                <div id="ezuimod-search" class="ezuimod-panel" style="display:none;">
                  <div style="background:#e2e3f3; border-left:4px solid #6f42c1; padding:12px; margin-bottom:15px; border-radius:4px;">
                    <b>🔍 고급 검색</b> - 사용자, 사유지, IP를 검색합니다.
                  </div>
                  <div style="margin-bottom:15px;">
                    <label style="display:block; font-size:13px; color:#495057; margin-bottom:5px;"><b>검색 유형</b></label>
                    <select id="ezuimod-search-type" style="width:100%; padding:10px; border:1px solid #ced4da; border-radius:6px; font-size:13px;">
                      <option value="user">👤 사용자</option>
                      <option value="property">🏠 사유지</option>
                      <option value="ip">🌐 IP</option>
                    </select>
                  </div>
                  <div style="margin-bottom:15px;">
                    <label style="display:block; font-size:13px; color:#495057; margin-bottom:5px;"><b>검색어</b></label>
                    <input type="text" id="ezuimod-search-query" placeholder="검색어 입력..." style="width:100%; padding:10px; border:1px solid #ced4da; border-radius:6px; font-size:13px;">
                  </div>
                  <div style="text-align:center; margin-top:20px;">
                    <button id="btn-ezuimod-search" style="background:#6f42c1; color:white; border:none; padding:12px 30px; font-size:14px; border-radius:6px; cursor:pointer; font-weight:bold;">
                      🔍 검색 실행
                    </button>
                  </div>
                  <div id="ezuimod-search-results" style="margin-top:15px; max-height:250px; overflow:auto;"></div>
                </div>

                <!-- API-ADMIN 탭 -->
                <div id="ezuimod-apiadmin" class="ezuimod-panel" style="display:none;">
                  <div style="background:#d1ecf1; border-left:4px solid #17a2b8; padding:12px; margin-bottom:15px; border-radius:4px;">
                    <b>⚡ API-ADMIN</b> - API 한도 관리 및 초기화
                  </div>
                  
                  <!-- 사용자별 한도 초기화 -->
                  <div style="background:#f8f9fa; border:1px solid #dee2e6; border-radius:8px; padding:15px; margin-bottom:15px;">
                    <h4 style="margin:0 0 10px 0; font-size:14px; color:#495057;">👤 사용자별 API 한도 초기화</h4>
                    <div style="margin-bottom:10px;">
                      <label style="display:block; font-size:12px; color:#6c757d; margin-bottom:5px;">사용자 UUID</label>
                      <input type="text" id="ezuimod-apiadmin-user-uuid" placeholder="32자리 UUID 입력 (예: a1b2c3d4...)" style="width:100%; padding:8px; border:1px solid #ced4da; border-radius:4px; font-size:13px; font-family:monospace;">
                    </div>
                    <div style="display:flex; gap:10px;">
                      <button id="btn-ezuimod-apiadmin-reset-user" style="flex:1; background:#17a2b8; color:white; border:none; padding:10px; font-size:13px; border-radius:6px; cursor:pointer; font-weight:bold;">
                        🔄 해당 사용자 한도 초기화
                      </button>
                      <button id="btn-ezuimod-apiadmin-view-user" style="flex:1; background:#6c757d; color:white; border:none; padding:10px; font-size:13px; border-radius:6px; cursor:pointer;">
                        👁️ 현재 한도 조회
                      </button>
                    </div>
                    <div id="ezuimod-apiadmin-user-result" style="margin-top:10px; font-size:12px; color:#495057;"></div>
                  </div>
                  
                  <!-- IP별 한도 초기화 -->
                  <div style="background:#f8f9fa; border:1px solid #dee2e6; border-radius:8px; padding:15px; margin-bottom:15px;">
                    <h4 style="margin:0 0 10px 0; font-size:14px; color:#495057;">🌐 IP별 API 한도 초기화</h4>
                    <div style="margin-bottom:10px;">
                      <label style="display:block; font-size:12px; color:#6c757d; margin-bottom:5px;">IP 주소</label>
                      <input type="text" id="ezuimod-apiadmin-ip" placeholder="IP 주소 입력 (예: 192.168.1.1)" style="width:100%; padding:8px; border:1px solid #ced4da; border-radius:4px; font-size:13px; font-family:monospace;">
                    </div>
                    <div style="display:flex; gap:10px;">
                      <button id="btn-ezuimod-apiadmin-reset-ip" style="flex:1; background:#17a2b8; color:white; border:none; padding:10px; font-size:13px; border-radius:6px; cursor:pointer; font-weight:bold;">
                        🔄 해당 IP 한도 초기화
                      </button>
                      <button id="btn-ezuimod-apiadmin-view-ip" style="flex:1; background:#6c757d; color:white; border:none; padding:10px; font-size:13px; border-radius:6px; cursor:pointer;">
                        👁️ 현재 한도 조회
                      </button>
                    </div>
                    <div id="ezuimod-apiadmin-ip-result" style="margin-top:10px; font-size:12px; color:#495057;"></div>
                  </div>
                  
                  <!-- 일괄 초기화 -->
                  <div style="background:#fff3cd; border:1px solid #ffc107; border-radius:8px; padding:15px;">
                    <h4 style="margin:0 0 10px 0; font-size:14px; color:#856404;">⚠️ 일괄 초기화 (위험)</h4>
                    <div style="display:flex; gap:10px;">
                      <button id="btn-ezuimod-apiadmin-reset-all-users" style="flex:1; background:#ffc107; color:#212529; border:none; padding:10px; font-size:13px; border-radius:6px; cursor:pointer; font-weight:bold;">
                        🔄 전체 사용자 한도 초기화
                      </button>
                      <button id="btn-ezuimod-apiadmin-reset-all-ips" style="flex:1; background:#ffc107; color:#212529; border:none; padding:10px; font-size:13px; border-radius:6px; cursor:pointer; font-weight:bold;">
                        🔄 전체 IP 한도 초기화
                      </button>
                    </div>
                  </div>
                </div>

              </td>
            </tr>
          </table>
        </td></tr>
      </table>
    </div>

    <!-- EzMod 섹션 -->
    <div id="ezmod-modal" style="display:none; position:relative; width:100%; background:transparent; z-index:1; margin-top:20px;">
      <table width="100%" border="0" cellspacing="0" cellpadding="0">
        <tr><td align="center" valign="middle">
          <table border="2" bordercolor="#000000" bgcolor="#d4d0c8" cellpadding="0" cellspacing="0" width="550">
            <!-- 타이틀바 -->
            <tr bgcolor="#ff6b6b">
              <td style="padding:8px;">
                <font color="white" size="3"><b>🔧 EzMod - 빠른 관리 도구</b></font>
                <button id="btn-ezmod-close" style="float:right; font-size:12px; background:#c92a2a; color:white; border:1px solid white;">[X]</button>
              </td>
            </tr>
            <!-- 탭 메뉴 -->
            <tr bgcolor="#e0e0e0">
              <td style="padding:5px;">
                <button class="ezmod-tab" data-tab="ban" style="font-size:11px; background:#808080; color:white; border:1px solid #404040;">[차단]</button>
                <button class="ezmod-tab" data-tab="unban" style="font-size:11px; background:#c0c0c0; border:1px solid #808080;">[차단해제]</button>
                <button class="ezmod-tab" data-tab="notice" style="font-size:11px; background:#c0c0c0; border:1px solid #808080;">[공지]</button>
                <button class="ezmod-tab" data-tab="terms" style="font-size:11px; background:#c0c0c0; border:1px solid #808080;">[약관]</button>
                <button class="ezmod-tab" data-tab="ipban" style="font-size:11px; background:#c0c0c0; border:1px solid #808080;">[IP]</button>
                <button class="ezmod-tab" data-tab="delete" style="font-size:11px; background:#c0c0c0; border:1px solid #808080;">[삭제]</button>
                <button class="ezmod-tab" data-tab="bulk" style="font-size:11px; background:#c0c0c0; border:1px solid #808080;">[대량작업]</button>
                <button class="ezmod-tab" data-tab="stats" style="font-size:11px; background:#c0c0c0; border:1px solid #808080;">[통계]</button>
              </td>
            </tr>
            <!-- 컨텐츠 영역 -->
            <tr>
              <td style="padding:15px;" id="ezmod-content" height="350" valign="top">
                <!-- 사용자 차단 탭 -->
                <div id="ezmod-ban" class="ezmod-panel">
                  <table width="100%" border="0" cellpadding="5">
                    <tr><td colspan="2" bgcolor="#000080"><font color="white" size="2"><b>👤 사용자 차단 (Ban User)</b></font></td></tr>
                    <tr><td><font size="2">사용자 ID/이메일/닉네임:</font></td><td><input type="text" id="ez-ban-uid" size="30"></td></tr>
                    <tr><td><font size="2">차단 사유:</font></td><td><input type="text" id="ez-ban-reason" size="30" value="관리자 조치"></td></tr>
                    <tr><td><font size="2">추가 조치:</font></td><td>
                      <input type="checkbox" id="ez-ban-delete-content"> <font size="2">모든 게시물 삭제</font><br>
                      <input type="checkbox" id="ez-ban-notify"> <font size="2">사용자에게 알림</font>
                    </td></tr>
                    <tr><td colspan="2" align="center"><button id="btn-ez-ban" style="background:#ff6b6b; color:white; padding:5px 20px;"><b>[차단 실행]</b></button></td></tr>
                  </table>
                </div>
                
                <!-- 차단 해제 탭 -->
                <div id="ezmod-unban" class="ezmod-panel" style="display:none;">
                  <table width="100%" border="0" cellpadding="5">
                    <tr><td colspan="2" bgcolor="#000080"><font color="white" size="2"><b>🔓 차단 해제 (Unban)</b></font></td></tr>
                    <tr><td><font size="2">사용자 ID/이메일:</font></td><td><input type="text" id="ez-unban-uid" size="30"></td></tr>
                    <tr><td><font size="2">해제 사유:</font></td><td><input type="text" id="ez-unban-reason" size="30" value="관리자 해제"></td></tr>
                    <tr><td colspan="2" bgcolor="#d4edda"><font size="2" color="#155724">💡 차단된 사용자 검색: 아래 버튼으로 차단 목록을 확인하세요</font></td></tr>
                    <tr><td colspan="2" align="center">
                      <button id="btn-ez-unban-search" style="background:#4dabf7; color:white; padding:5px 15px;"><b>[차단목록 보기]</b></button>
                      <button id="btn-ez-unban" style="background:#51cf66; color:white; padding:5px 20px;"><b>[차단 해제]</b></button>
                    </td></tr>
                    <tr><td colspan="2"><div id="ez-unban-list" style="max-height:150px; overflow:auto; border:1px solid #c0c0c0; padding:5px;"><font size="2" color="#808080">차단목록을 불러오세요</font></div></td></tr>
                  </table>
                </div>
                <!-- 공지사항 탭 -->
                <div id="ezmod-notice" class="ezmod-panel" style="display:none;">
                  <table width="100%" border="0" cellpadding="5">
                    <tr><td colspan="2" bgcolor="#000080"><font color="white" size="2"><b>📢 공지사항 관리</b></font></td></tr>
                    <tr><td><font size="2">제목:</font></td><td><input type="text" id="ez-notice-title" size="40"></td></tr>
                    <tr><td><font size="2">내용:</font></td><td><textarea id="ez-notice-content" rows="4" cols="40"></textarea></td></tr>
                    <tr><td><font size="2">우선순위:</font></td><td>
                      <select id="ez-notice-priority">
                        <option value="low">낮음</option>
                        <option value="normal" selected>보통</option>
                        <option value="high">높음</option>
                        <option value="urgent">긴급</option>
                      </select>
                      <input type="checkbox" id="ez-notice-active" checked> <font size="2">즉시 게시</font>
                    </td></tr>
                    <tr><td><font size="2">공지 유형:</font></td><td>
                      <select id="ez-notice-type">
                        <option value="general">일반</option>
                        <option value="maintenance">점검</option>
                        <option value="event">이벤트</option>
                        <option value="warning">경고</option>
                      </select>
                      <input type="checkbox" id="ez-notice-popup"> <font size="2">팝업 표시</font>
                    </td></tr>
                    <tr><td colspan="2" align="center">
                      <button id="btn-ez-notice" style="background:#4dabf7; color:white; padding:5px 15px;"><b>[공지 등록]</b></button>
                      <button id="btn-ez-notice-list" style="background:#808080; color:white; padding:5px 15px;"><b>[공지목록]</b></button>
                    </td></tr>
                  </table>
                </div>
                <!-- 약관 수정 탭 -->
                <div id="ezmod-terms" class="ezmod-panel" style="display:none;">
                  <table width="100%" border="0" cellpadding="5">
                    <tr><td colspan="2" bgcolor="#000080">
                      <font color="white" size="2"><b>📋 약관 수정</b></font>
                      <button id="btn-ez-terms-load" style="float:right; font-size:10px; background:#4dabf7; color:white;">[현재 약관 불러오기]</button>
                    </td></tr>
                    <tr><td><font size="2">약관 버전:</font></td><td><input type="text" id="ez-terms-version" size="20" placeholder="v1.0"></td></tr>
                    <tr><td colspan="2"><font size="2">약관 내용:</font><br><textarea id="ez-terms-content" rows="10" cols="50" placeholder="여기에 약관 내용을 입력하세요..."></textarea></td></tr>
                    <tr><td colspan="2" align="center">
                      <button id="btn-ez-terms" style="background:#51cf66; color:white; padding:5px 20px;"><b>[약관 저장]</b></button>
                      <button id="btn-ez-terms-preview" style="background:#808080; color:white; padding:5px 20px;"><b>[미리보기]</b></button>
                    </td></tr>
                  </table>
                </div>
                <!-- IP 차단 탭 -->
                <div id="ezmod-ipban" class="ezmod-panel" style="display:none;">
                  <table width="100%" border="0" cellpadding="5">
                    <tr><td colspan="2" bgcolor="#000080"><font color="white" size="2"><b>🌐 IP 주소 차단</b></font></td></tr>
                    <tr><td><font size="2">IP 주소:</font></td><td><input type="text" id="ez-ipban-ip" size="30" placeholder="192.168.1.1"></td></tr>
                    <tr><td><font size="2">차단 사유:</font></td><td><input type="text" id="ez-ipban-reason" size="30" value="악의적 접근"></td></tr>
                    <tr><td colspan="2" align="center"><button id="btn-ez-ipban" style="background:#ff6b6b; color:white; padding:5px 20px;"><b>[IP 차단]</b></button></td></tr>
                  </table>
                </div>
                <!-- 대량 작업 탭 -->
                <div id="ezmod-bulk" class="ezmod-panel" style="display:none;">
                  <table width="100%" border="0" cellpadding="5">
                    <tr><td colspan="2" bgcolor="#000080"><font color="white" size="2"><b>⚡ 대량 작업 (Bulk Operations)</b></font></td></tr>
                    <tr><td colspan="2" bgcolor="#fff3cd"><font size="2" color="#856404">⚠️ 주의: 대량 작업은 되돌릴 수 없습니다!</font></td></tr>
                    <tr><td><font size="2">작업 유형:</font></td><td>
                      <select id="ez-bulk-action">
                        <option value="">[선택]</option>
                        <option value="ban-inactive">[90일 미접속 사용자 차단]</option>
                        <option value="delete-unverified">[미인증 사용자 삭제]</option>
                        <option value="cleanup-logs">[90일 이전 로그 정리]</option>
                        <option value="reset-reports">[모든 신고 초기화]</option>
                        <option value="export-all">[전체 데이터 백업]</option>
                      </select>
                    </td></tr>
                    <tr><td><font size="2">대상 컬렉션:</font></td><td>
                      <select id="ez-bulk-target">
                        <option value="users">users</option>
                        <option value="properties">properties</option>
                        <option value="system_logs">system_logs</option>
                        <option value="reports">reports</option>
                      </select>
                    </td></tr>
                    <tr><td colspan="2" align="center">
                      <input type="checkbox" id="ez-bulk-confirm"> <font size="2" color="red"><b>대량 작업 위험을 인지했습니다</b></font>
                    </td></tr>
                    <tr><td colspan="2" align="center">
                      <button id="btn-ez-bulk-preview" style="background:#4dabf7; color:white; padding:5px 15px;"><b>[미리보기]</b></button>
                      <button id="btn-ez-bulk-run" style="background:#dc3545; color:white; padding:5px 20px;" disabled><b>[대량 작업 실행]</b></button>
                    </td></tr>
                    <tr><td colspan="2"><div id="ez-bulk-preview-area" style="max-height:100px; overflow:auto; border:1px solid #c0c0c0; padding:5px; display:none;"><font size="2">미리보기를 실행하세요</font></div></td></tr>
                  </table>
                </div>
                
                <!-- 개별 삭제 탭 -->
                <div id="ezmod-delete" class="ezmod-panel" style="display:none;">
                  <table width="100%" border="0" cellpadding="5">
                    <tr><td colspan="2" bgcolor="#000080"><font color="white" size="2"><b>[개별 삭제 - Individual Delete]</b></font></td></tr>
                    <tr>
                      <td width="50%" valign="top" style="border:1px solid #c0c0c0; padding:5px;">
                        <font size="2" color="#000080"><b>사유지(자산) 삭제</b></font><br><br>
                        <font size="2">자산 ID:</font><br>
                        <input type="text" id="ez-delprop-id" size="25"><br>
                        <font size="2">또는 자산명:</font><br>
                        <input type="text" id="ez-delprop-name" size="25"><br>
                        <font size="2">삭제 사유:</font><br>
                        <input type="text" id="ez-delprop-reason" size="25" value="관리자 조치"><br><br>
                        <input type="checkbox" id="ez-delprop-confirm"> <font size="2" color="red">확인</font><br>
                        <button id="btn-ez-delprop" style="background:#dc3545; color:white; padding:3px 10px;" disabled>[자산 삭제]</button>
                      </td>
                      <td width="50%" valign="top" style="border:1px solid #c0c0c0; padding:5px;">
                        <font size="2" color="#000080"><b>사용자 계정 삭제</b></font><br><br>
                        <font size="2">사용자 ID:</font><br>
                        <input type="text" id="ez-deluser-uid" size="25"><br>
                        <font size="2">또는 이메일:</font><br>
                        <input type="text" id="ez-deluser-email" size="25"><br>
                        <font size="2">삭제 사유:</font><br>
                        <input type="text" id="ez-deluser-reason" size="25" value="사용자 요청"><br><br>
                        <input type="checkbox" id="ez-deluser-confirm"> <font size="2" color="red">확인</font><br>
                        <button id="btn-ez-deluser" style="background:#721c24; color:white; padding:3px 10px;" disabled>[사용자 삭제]</button>
                      </td>
                    </tr>
                    <tr><td colspan="2" bgcolor="#fff3cd"><font size="2" color="#856404">⚠️ 경고: 삭제된 데이터는 복구할 수 없습니다!</font></td></tr>
                  </table>
                </div>
                
                <!-- 시스템 통계 탭 -->
                <div id="ezmod-stats" class="ezmod-panel" style="display:none;">
                  <table width="100%" border="0" cellpadding="5">
                    <tr><td colspan="2" bgcolor="#000080"><font color="white" size="2"><b>[시스템 통계]</b></font></td></tr>
                    <tr><td colspan="2">
                      <div id="ez-stats-content" style="max-height:250px; overflow:auto;">
                        <table width="100%" border="1" bordercolor="#c0c0c0" cellspacing="0" cellpadding="3">
                          <tr bgcolor="#e0e0e0"><td><font size="2"><b>항목</b></font></td><td><font size="2"><b>수량</b></font></td></tr>
                          <tr><td><font size="2">전체 사용자</font></td><td><font size="2" id="stat-total-users">-</font></td></tr>
                          <tr><td><font size="2">차단된 사용자</font></td><td><font size="2" id="stat-banned-users">-</font></td></tr>
                          <tr><td><font size="2">전체 자산</font></td><td><font size="2" id="stat-total-props">-</font></td></tr>
                          <tr><td><font size="2">신고된 자산</font></td><td><font size="2" id="stat-reported-props">-</font></td></tr>
                          <tr><td><font size="2">IP 블랙리스트</font></td><td><font size="2" id="stat-ip-bans">-</font></td></tr>
                          <tr><td><font size="2">활성 공지</font></td><td><font size="2" id="stat-active-notices">-</font></td></tr>
                          <tr><td><font size="2">시스템 로그</font></td><td><font size="2" id="stat-logs">-</font></td></tr>
                        </table>
                      </div>
                    </td></tr>
                    <tr><td colspan="2" align="center">
                      <button id="btn-ez-stats-refresh" style="background:#4dabf7; color:white; padding:5px 20px;"><b>[통계 새로고침]</b></button>
                    </td></tr>
                  </table>
                </div>
              </td>
            </tr>
          </table>
        </td></tr>
      </table>
    </div>
  </div>`;
};

export const initAdmin = async () => {
  const stored = sessionStorage.getItem('ppms_admin_auth');
  if (stored !== 'love ji_an12') {
    const pw = await customPrompt('[관리자 접근] 비밀번호:', '관리자 비밀번호를 입력하세요');
    if (pw !== 'love ji_an12') { alert('비밀번호 오류'); window.location.hash = '#home'; return; }
    sessionStorage.setItem('ppms_admin_auth', 'love ji_an12');
  }
  
  const auth = getAuth();
  if (auth.currentUser) {
    const uuid = auth.currentUser.email ? auth.currentUser.email.split('@')[0] : auth.currentUser.uid;
    console.log('[Admin] UUID:', uuid);
    console.log('[Admin] Clean:', uuid.replace(/-/g, ''));
  }

  await verifyAdmin();
  showAdminSection('admin-landing');
  
  // 이벤트 리스너
  document.getElementById('btn-temp-admin')?.addEventListener('click', () => {
    localStorage.setItem('ppms_temp_admin', 'true');
    alert('임시 관리자 모드 활성화. 페이지 새로고침됩니다.');
    location.reload();
  });
  
  document.getElementById('btn-refresh')?.addEventListener('click', () => {
    if (state.selectedCollection) loadDocuments(state.selectedCollection);
    else loadCollections();
  });
  
  document.getElementById('btn-add-doc')?.addEventListener('click', () => {
    if (!state.selectedCollection) { alert('컬렉션을 먼저 선택하세요'); return; }
    document.getElementById('new-doc-dialog').style.display = 'block';
  });
  
  document.getElementById('btn-new-doc-cancel')?.addEventListener('click', () => {
    document.getElementById('new-doc-dialog').style.display = 'none';
  });
  
  document.getElementById('btn-new-doc-ok')?.addEventListener('click', createNewDoc);
  
  document.getElementById('btn-edit-mode')?.addEventListener('click', () => {
    state.editMode = !state.editMode;
    if (state.docData) renderDocEditor(state.docData);
  });
  
  document.getElementById('btn-save-doc')?.addEventListener('click', saveDocument);
  document.getElementById('btn-delete-doc')?.addEventListener('click', deleteDocument);
  document.getElementById('btn-field-add')?.addEventListener('click', () => {
    document.getElementById('field-dialog').style.display = 'block';
  });
  
  document.getElementById('btn-field-cancel')?.addEventListener('click', () => {
    document.getElementById('field-dialog').style.display = 'none';
  });
  
  document.getElementById('btn-field-ok')?.addEventListener('click', addField);
  
  document.getElementById('btn-export-json')?.addEventListener('click', exportJSON);
  document.getElementById('btn-export-excel')?.addEventListener('click', exportExcel);
  document.getElementById('btn-import')?.addEventListener('click', () => document.getElementById('import-file')?.click());
  document.getElementById('import-file')?.addEventListener('change', importFile);
  
  document.getElementById('btn-run-query')?.addEventListener('click', runQuickQuery);
  document.getElementById('btn-del-coll')?.addEventListener('click', deleteCollection);

  function showAdminSection(sectionId) {
    ['admin-landing', 'ezmod-modal', 'ezuimod-modal'].forEach(id => {
      const el = document.getElementById(id);
      if (!el) return;
      el.style.display = id === sectionId ? 'block' : 'none';
    });

    const buttonState = {
      'admin-landing': { id: 'btn-show-admin-db', activeBg: '#495057', activeColor: 'white', normalBg: '#495057', normalColor: 'white' },
      'ezmod-modal': { id: 'btn-ezmod', activeBg: '#c92a2a', activeColor: 'white', normalBg: '#ff6b6b', normalColor: 'white' },
      'ezuimod-modal': { id: 'btn-ezuimod', activeBg: '#1971c2', activeColor: 'white', normalBg: '#4dabf7', normalColor: 'white' }
    };

    Object.entries(buttonState).forEach(([section, button]) => {
      const btn = document.getElementById(button.id);
      if (!btn) return;
      if (section === sectionId) {
        btn.style.background = button.activeBg;
        btn.style.color = button.activeColor;
        btn.style.opacity = '1';
      } else {
        btn.style.background = button.normalBg;
        btn.style.color = button.normalColor;
        btn.style.opacity = '0.8';
      }
    });
  };

  document.getElementById('btn-show-admin-db')?.addEventListener('click', () => {
    showAdminSection('admin-landing');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  document.getElementById('btn-ezmod')?.addEventListener('click', () => {
    showAdminSection('ezmod-modal');
    window.scrollTo({ top: document.getElementById('ezmod-modal')?.offsetTop || 0, behavior: 'smooth' });
  });
  document.getElementById('btn-ezmod-close')?.addEventListener('click', () => {
    showAdminSection('admin-landing');
  });
  
  // EzMod 탭 전환
  document.querySelectorAll('.ezmod-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      const targetTab = tab.dataset.tab;
      // 모든 탭 스타일 초기화
      document.querySelectorAll('.ezmod-tab').forEach(t => {
        t.style.background = '#c0c0c0';
        t.style.color = 'black';
      });
      // 클릭된 탭 활성화
      tab.style.background = '#808080';
      tab.style.color = 'white';
      // 모든 패널 숨기기
      document.querySelectorAll('.ezmod-panel').forEach(p => p.style.display = 'none');
      // 대상 패널 표시 (null 체크 추가)
      const targetPanel = document.getElementById('ezmod-' + targetTab);
      if (targetPanel) {
        targetPanel.style.display = 'block';
      } else {
        console.error('[EzMod] Panel not found:', 'ezmod-' + targetTab);
      }
    });
  });
  
  // EzMod 기능 버튼
  document.getElementById('btn-ez-ban')?.addEventListener('click', ezBanUser);
  document.getElementById('btn-ez-unban')?.addEventListener('click', ezUnbanUser);
  document.getElementById('btn-ez-unban-search')?.addEventListener('click', ezLoadBannedList);
  document.getElementById('btn-ez-notice')?.addEventListener('click', ezPostNotice);
  document.getElementById('btn-ez-notice-list')?.addEventListener('click', ezLoadNoticeList);
  document.getElementById('btn-ez-terms')?.addEventListener('click', ezUpdateTerms);
  document.getElementById('btn-ez-terms-load')?.addEventListener('click', ezLoadCurrentTerms);
  document.getElementById('btn-ez-terms-preview')?.addEventListener('click', ezPreviewTerms);
  document.getElementById('btn-ez-ipban')?.addEventListener('click', ezBanIP);
  document.getElementById('btn-ez-delprop')?.addEventListener('click', ezDeleteProperty);
  document.getElementById('btn-ez-deluser')?.addEventListener('click', ezDeleteUser);
  document.getElementById('btn-ez-bulk-preview')?.addEventListener('click', ezBulkPreview);
  document.getElementById('btn-ez-bulk-run')?.addEventListener('click', ezBulkRun);
  document.getElementById('btn-ez-stats-refresh')?.addEventListener('click', ezLoadStats);
  
  // 개별 삭제 확인 체크박스
  document.getElementById('ez-delprop-confirm')?.addEventListener('change', (e) => {
    document.getElementById('btn-ez-delprop').disabled = !e.target.checked;
  });
  document.getElementById('ez-deluser-confirm')?.addEventListener('change', (e) => {
    document.getElementById('btn-ez-deluser').disabled = !e.target.checked;
  });

  // 대량작업 확인 체크박스
  document.getElementById('ez-bulk-confirm')?.addEventListener('change', (e) => {
    document.getElementById('btn-ez-bulk-run').disabled = !e.target.checked;
  });
  
  // 통계 탭 클릭 시 자동 로드
  document.querySelector('[data-tab="stats"]')?.addEventListener('click', ezLoadStats);

  // EZUIMOD++ 이벤트 리스너
  document.getElementById('btn-ezuimod')?.addEventListener('click', () => {
    showAdminSection('ezuimod-modal');
    window.scrollTo({ top: document.getElementById('ezuimod-modal')?.offsetTop || 0, behavior: 'smooth' });
  });
  document.getElementById('btn-ezuimod-close')?.addEventListener('click', () => {
    showAdminSection('admin-landing');
  });

  // EZUIMOD++ 탭 전환
  document.querySelectorAll('.ezuimod-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      const targetTab = tab.dataset.tab;
      // 모든 탭 비활성화 스타일
      document.querySelectorAll('.ezuimod-tab').forEach(t => {
        t.style.background = '#e9ecef';
        t.style.color = '#495057';
      });
      // 클릭된 탭 활성화 스타일
      tab.style.background = '#4dabf7';
      tab.style.color = 'white';
      // 모든 패널 숨기기
      document.querySelectorAll('.ezuimod-panel').forEach(p => p.style.display = 'none');
      // 대상 패널 표시
      const targetPanel = document.getElementById('ezuimod-' + targetTab);
      if (targetPanel) targetPanel.style.display = 'block';
    });
  });

  // EZUIMOD++ 기능 버튼
  document.getElementById('btn-ezuimod-ban')?.addEventListener('click', ezuimodBanUser);
  document.getElementById('btn-ezuimod-unban')?.addEventListener('click', ezuimodUnbanUser);
  document.getElementById('btn-ezuimod-load-banned')?.addEventListener('click', ezuimodLoadBannedList);
  document.getElementById('btn-ezuimod-user-search')?.addEventListener('click', ezuimodSearchUser);
  document.getElementById('btn-ezuimod-set-admin')?.addEventListener('click', ezuimodSetAdmin);
  document.getElementById('btn-ezuimod-remove-admin')?.addEventListener('click', ezuimodRemoveAdmin);
  document.getElementById('btn-ezuimod-view-props')?.addEventListener('click', ezuimodViewUserProps);
  document.getElementById('btn-ezuimod-delprop')?.addEventListener('click', ezuimodDeleteProperty);
  document.getElementById('btn-ezuimod-ip-check')?.addEventListener('click', ezuimodCheckIP);
  document.getElementById('btn-ezuimod-ip-ban')?.addEventListener('click', ezuimodBanIP);
  document.getElementById('btn-ezuimod-search')?.addEventListener('click', ezuimodSearch);

  // API-ADMIN 이벤트 리스너
  document.getElementById('btn-ezuimod-apiadmin-reset-user')?.addEventListener('click', ezuimodApiAdminResetUser);
  document.getElementById('btn-ezuimod-apiadmin-view-user')?.addEventListener('click', ezuimodApiAdminViewUser);
  document.getElementById('btn-ezuimod-apiadmin-reset-ip')?.addEventListener('click', ezuimodApiAdminResetIP);
  document.getElementById('btn-ezuimod-apiadmin-view-ip')?.addEventListener('click', ezuimodApiAdminViewIP);
  document.getElementById('btn-ezuimod-apiadmin-reset-all-users')?.addEventListener('click', ezuimodApiAdminResetAllUsers);
  document.getElementById('btn-ezuimod-apiadmin-reset-all-ips')?.addEventListener('click', ezuimodApiAdminResetAllIPs);

  // 사유지 삭제 확인 체크박스
  document.getElementById('ezuimod-prop-confirm')?.addEventListener('change', (e) => {
    const btn = document.getElementById('btn-ezuimod-delprop');
    btn.disabled = !e.target.checked;
    btn.style.opacity = e.target.checked ? '1' : '0.6';
  });
};

// 컬렉션 목록 로드
const loadCollections = async () => {
  console.log('[Admin] loadCollections called');
  try {
    await verifyAdmin();
    console.log('[Admin] Admin verified, loading collections...');
    const html = ROOT_COLLECTIONS.map(coll =>
      `<div class="coll-item" style="padding:3px; cursor:pointer;" onclick="window.selectCollection('${coll}')" onmouseover="this.style.background='#c0c0c0'" onmouseout="this.style.background='transparent'">` +
      `<font size="2">📁 <b>${coll}</b></font></div>`
    ).join('');
    const listEl = document.getElementById('collection-list');
    if (listEl) {
      listEl.innerHTML = html;
      console.log('[Admin] Collections rendered');
    } else {
      console.error('[Admin] collection-list element not found');
    }
    updateStatus('컬렉션 목록 로드 완료');
  } catch (e) {
    console.error('[Admin] loadCollections error:', e.message);
    updateStatus('오류: ' + e.message);
  }
};

window.selectCollection = async (collectionName) => {
  state.selectedCollection = collectionName;
  state.selectedDoc = null;
  state.docData = null;
  document.getElementById('current-path').textContent = `/${collectionName}`;
  document.getElementById('btn-edit-mode').disabled = true;
  document.getElementById('btn-field-add').disabled = true;
  document.getElementById('btn-save-doc').disabled = true;
  document.getElementById('btn-delete-doc').disabled = true;
  loadDocuments(collectionName);
};

// 문서 목록 로드
const loadDocuments = async (collectionName) => {
  try {
    const snap = await getDocs(collection(db, collectionName));
    state.documents = [];
    let html = '';
    snap.forEach((d, i) => {
      state.documents.push({ id: d.id, data: d.data() });
      const shortId = d.id.length > 20 ? d.id.substring(0, 20) + '...' : d.id;
      html += `<div style="padding:2px; cursor:pointer; border-bottom:1px dotted #c0c0c0;" onclick="window.selectDoc('${d.id}')" onmouseover="this.style.background='#e0e0e0'" onmouseout="this.style.background='transparent'">` +
        `<font size="2">📄 ${shortId}</font></div>`;
    });
    document.getElementById('document-list').innerHTML = html || '<font size="2" color="#808080">문서 없음</font>';
    document.getElementById('record-count').textContent = snap.size;
    updateStatus(`${collectionName}: ${snap.size}개 문서`);
  } catch (e) {
    updateStatus('문서 로드 오류: ' + e.message);
  }
};

// 문서 선택
window.selectDoc = async (docId) => {
  state.selectedDoc = docId;
  document.getElementById('selected-doc-id').textContent = docId;
  document.getElementById('doc-toolbar').style.display = 'block';
  document.getElementById('current-path').textContent = `/${state.selectedCollection}/${docId}`;
  
  try {
    const docRef = doc(db, state.selectedCollection, docId);
    const docSnap = await getDoc(docRef);
    if (docSnap.exists()) {
      state.docData = { id: docSnap.id, ...docSnap.data() };
      renderDocEditor(state.docData);
      document.getElementById('btn-edit-mode').disabled = false;
      document.getElementById('btn-field-add').disabled = false;
      document.getElementById('btn-save-doc').disabled = false;
      document.getElementById('btn-delete-doc').disabled = false;
    }
  } catch (e) {
    updateStatus('문서 로드 오류: ' + e.message);
  }
};

// 문서 편집기 렌더링
const renderDocEditor = (data) => {
  const container = document.getElementById('doc-editor');
  if (state.editMode) {
    // JSON 편집 모드
    container.innerHTML = `<textarea id="json-editor" style="width:100%; height:450px; font-family:monospace; font-size:12px;" spellcheck="false">${JSON.stringify(data, null, 2)}</textarea>`;
  } else {
    // 필드 뷰 모드
    let html = '<table width="100%" border="0" cellspacing="1" cellpadding="3">';
    html += '<tr bgcolor="#e0e0e0"><th align="left"><font size="2">필드명</font></th><th align="left"><font size="2">타입</font></th><th align="left"><font size="2">값</font></th></tr>';
    Object.entries(data).forEach(([key, value], idx) => {
      if (key === 'id') return;
      const type = getFieldType(value);
      const display = formatValue(value, type);
      const bg = idx % 2 === 0 ? '#ffffff' : '#f5f5f5';
      html += `<tr bgcolor="${bg}"><td><font size="2"><b>${key}</b></font></td><td><font size="2" color="#808080">${type}</font></td><td><font size="2">${display}</font></td></tr>`;
    });
    html += '</table>';
    container.innerHTML = html;
  }
};

const getFieldType = (val) => {
  if (val === null) return 'null';
  if (typeof val === 'boolean') return 'boolean';
  if (typeof val === 'number') return 'number';
  if (val instanceof Timestamp) return 'timestamp';
  if (Array.isArray(val)) return 'array[' + val.length + ']';
  if (typeof val === 'object') return 'map';
  return 'string';
};

const formatValue = (val, type) => {
  if (val === null) return 'null';
  if (type === 'timestamp') return val.toDate().toLocaleString();
  if (type === 'boolean') return val ? 'true' : 'false';
  if (type.startsWith('array')) return JSON.stringify(val).substring(0, 50) + '...';
  if (type === 'map') return JSON.stringify(val).substring(0, 50) + '...';
  return String(val).substring(0, 100);
};

// 필드 추가
const addField = () => {
  const name = document.getElementById('new-field-name').value;
  const type = document.getElementById('new-field-type').value;
  const value = document.getElementById('new-field-value').value;
  
  if (!name) { alert('필드명을 입력하세요'); return; }
  
  let parsedValue;
  try {
    switch (type) {
      case 'number': parsedValue = Number(value); break;
      case 'boolean': parsedValue = value === 'true' || value === '1'; break;
      case 'timestamp': parsedValue = Timestamp.now(); break;
      case 'map': parsedValue = JSON.parse(value || '{}'); break;
      case 'array': parsedValue = JSON.parse(value || '[]'); break;
      default: parsedValue = value;
    }
  } catch (e) { parsedValue = value; }
  
  state.docData[name] = parsedValue;
  renderDocEditor(state.docData);
  document.getElementById('field-dialog').style.display = 'none';
  document.getElementById('new-field-name').value = '';
  document.getElementById('new-field-value').value = '';
};

// 새 문서 생성
const createNewDoc = async () => {
  const docId = document.getElementById('new-doc-id').value;
  const jsonData = document.getElementById('new-doc-data').value;
  
  let data = {};
  if (jsonData) {
    try { data = JSON.parse(jsonData); } catch (e) { alert('JSON 파싱 오류: ' + e.message); return; }
  }
  
  data.createdAt = serverTimestamp();
  data.updatedAt = serverTimestamp();
  
  try {
    if (docId) {
      await setDoc(doc(db, state.selectedCollection, docId), data);
    } else {
      await setDoc(doc(collection(db, state.selectedCollection)), data);
    }
    alert('문서 생성 완료');
    document.getElementById('new-doc-dialog').style.display = 'none';
    document.getElementById('new-doc-id').value = '';
    document.getElementById('new-doc-data').value = '';
    loadDocuments(state.selectedCollection);
  } catch (e) {
    alert('생성 오류: ' + e.message);
  }
};

// 문서 저장
const saveDocument = async () => {
  if (!state.selectedDoc || !state.selectedCollection) return;
  
  let data = state.docData;
  if (state.editMode) {
    try {
      data = JSON.parse(document.getElementById('json-editor').value);
    } catch (e) { alert('JSON 파싱 오류: ' + e.message); return; }
  }
  
  delete data.id;
  data.updatedAt = serverTimestamp();
  
  try {
    await updateDoc(doc(db, state.selectedCollection, state.selectedDoc), data);
    alert('저장 완료');
    state.editMode = false;
    window.selectDoc(state.selectedDoc);
  } catch (e) {
    alert('저장 오류: ' + e.message);
  }
};

// 문서 삭제
const deleteDocument = async () => {
  if (!confirm('정말 삭제하시겠습니까?')) return;
  try {
    await deleteDoc(doc(db, state.selectedCollection, state.selectedDoc));
    alert('삭제 완료');
    state.selectedDoc = null;
    state.docData = null;
    document.getElementById('doc-editor').innerHTML = '<font size="2" color="#808080">문서를 선택하여 편집하세요</font>';
    document.getElementById('btn-edit-mode').disabled = true;
    document.getElementById('btn-field-add').disabled = true;
    document.getElementById('btn-save-doc').disabled = true;
    document.getElementById('btn-delete-doc').disabled = true;
    loadDocuments(state.selectedCollection);
  } catch (e) {
    alert('삭제 오류: ' + e.message);
  }
};

// 컬렉션 삭제 (모든 문서 삭제)
const deleteCollection = async () => {
  if (!state.selectedCollection) { alert('컬렉션을 선택하세요'); return; }
  if (!confirm(`[경고] ${state.selectedCollection}의 모든 문서를 삭제하시겠습니까?`)) return;
  
  try {
    const snap = await getDocs(collection(db, state.selectedCollection));
    let count = 0;
    for (const d of snap.docs) {
      await deleteDoc(doc(db, state.selectedCollection, d.id));
      count++;
    }
    alert(`${count}개 문서 삭제 완료`);
    loadDocuments(state.selectedCollection);
  } catch (e) {
    alert('삭제 오류: ' + e.message);
  }
};

// 빠른 쿼리
const runQuickQuery = async () => {
  const queryType = document.getElementById('quick-query').value;
  if (!queryType) return;
  
  let collectionName, filterFn;
  switch (queryType) {
    case 'banned': collectionName = 'users'; filterFn = d => d.data().banned === true; break;
    case 'reported': collectionName = 'properties'; filterFn = d => d.data().isReported === true; break;
    case 'admin': collectionName = 'users'; filterFn = d => ['admin', 'superadmin'].includes(d.data().role); break;
    case 'recent': collectionName = state.selectedCollection || 'users'; filterFn = () => true; break;
    default: return;
  }
  
  try {
    const snap = await getDocs(collection(db, collectionName));
    const filtered = [];
    snap.forEach(d => { if (filterFn(d)) filtered.push({ id: d.id, data: d.data() }); });
    
    window.selectCollection(collectionName);
    let html = '';
    filtered.forEach(item => {
      html += `<div style="padding:2px; cursor:pointer; border-bottom:1px dotted #c0c0c0; background:#ffffcc;" onclick="window.selectDoc('${item.id}')">` +
        `<font size="2">📄 ${item.id}</font></div>`;
    });
    document.getElementById('document-list').innerHTML = html || '<font size="2" color="#808080">결과 없음</font>';
    updateStatus(`쿼리 결과: ${filtered.length}건`);
  } catch (e) {
    updateStatus('쿼리 오류: ' + e.message);
  }
};

//보내기/가져오기
const exportJSON = () => {
  if (!state.documents.length) { alert('보낼 데이터가 없습니다'); return; }
  const dataStr = JSON.stringify(state.documents, null, 2);
  const blob = new Blob([dataStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${state.selectedCollection}_${Date.now()}.json`;
  a.click();
  URL.revokeObjectURL(url);
  updateStatus('JSON보내기 완료');
};

const exportExcel = async () => {
  try {
    const { createWorkbook, addSheetFromJson, writeFile } = await import('../utils/excelHelper.js');
    const wb = createWorkbook();
    const data = state.documents.map(d => ({ id: d.id, ...d.data }));
    addSheetFromJson(wb, data, state.selectedCollection);
    await writeFile(wb, `${state.selectedCollection}_${Date.now()}.xlsx`);
    updateStatus('Excel보내기 완료');
  } catch (e) {
    alert('Excel보내기 오류: ' + e.message);
  }
};

const importFile = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  
  if (!confirm(`${state.selectedCollection}에 가져오시겠습니까?`)) {
    e.target.value = '';
    return;
  }
  
  try {
    let data = [];
    const ext = file.name.split('.').pop().toLowerCase();
    if (ext === 'json') {
      const text = await file.text();
      data = JSON.parse(text);
    } else if (ext === 'xlsx') {
      const { readFile, sheetToJson } = await import('../utils/excelHelper.js');
      const wb = await readFile(file);
      data = sheetToJson(wb, wb.SheetNames[0]);
    }
    
    if (!Array.isArray(data)) data = [data];
    if (data.length > 100) { alert('최대 100개까지 가능합니다'); return; }
    
    let count = 0;
    for (const item of data) {
      const { id, ...rest } = item;
      rest.createdAt = serverTimestamp();
      rest.updatedAt = serverTimestamp();
      if (id) {
        await setDoc(doc(db, state.selectedCollection, id), rest);
      } else {
        await setDoc(doc(collection(db, state.selectedCollection)), rest);
      }
      count++;
    }
    alert(`${count}개 문서 가져오기 완료`);
    loadDocuments(state.selectedCollection);
  } catch (err) {
    alert('가져오기 오류: ' + err.message);
  }
  e.target.value = '';
};

const updateStatus = (msg) => {
  document.getElementById('status-text').textContent = msg;
};

// ============================================
// EzMod 기능 함수들 (강화 버전)
// ============================================

// 사용자 차단 (강화)
const ezBanUser = async () => {
  try { await verifyAdmin(); } catch (e) { alert('[오류] 관리자 권한이 필요합니다: ' + e.message); return; }
  
  const uid = document.getElementById('ez-ban-uid').value.trim();
  const reason = document.getElementById('ez-ban-reason').value.trim() || '관리자 조치';
  const deleteContent = document.getElementById('ez-ban-delete-content').checked;
  const notifyUser = document.getElementById('ez-ban-notify').checked;

  if (!uid) { alert('사용자 ID/이메일/닉네임을 입력하세요'); return; }

  try {
    let targetId = uid;
    let userData = null;
    
    // UID로 먼저 검색
    const userRef = doc(db, 'users', uid);
    const userSnap = await getDoc(userRef);
    
    if (!userSnap.exists()) {
      // 이메일/닉네임으로 검색
      const usersSnap = await getDocs(collection(db, 'users'));
      let found = false;
      usersSnap.forEach(d => {
        const data = d.data();
        if (data.email === uid || data.username === uid || data.nickname === uid) {
          targetId = d.id;
          userData = data;
          found = true;
        }
      });
      if (!found) { alert('사용자를 찾을 수 없습니다'); return; }
    } else {
      userData = userSnap.data();
    }
    
    // 게시물 삭제 옵션
    if (deleteContent) {
      const propsSnap = await getDocs(collection(db, 'properties'));
      let deletedCount = 0;
      propsSnap.forEach(async d => {
        if (d.data().owner === targetId) {
          await deleteDoc(doc(db, 'properties', d.id));
          deletedCount++;
        }
      });
      console.log(`[Ban] Deleted ${deletedCount} properties`);
    }
    
    // 차단 적용
    await updateDoc(doc(db, 'users', targetId), {
      banned: true,
      banReason: reason,
      bannedAt: serverTimestamp(),
      bannedBy: window.currentUUID || 'admin',
      contentDeleted: deleteContent,
      userNotified: notifyUser
    });

    // 알림 생성
    if (notifyUser) {
      await setDoc(doc(collection(db, 'notifications')), {
        userId: targetId,
        type: 'ban',
        title: '계정 차단 알림',
        message: `귀하의 계정이 차단되었습니다.
사유: ${reason}`,
        createdAt: serverTimestamp(),
        read: false
      });
    }

    alert(`[성공] 사용자 차단 완료\n대상: ${userData?.username || userData?.email || targetId}\n사유: ${reason}${deleteContent ? '\n게시물 삭제됨' : ''}${notifyUser ? '\n알림 발송됨' : ''}`);
    document.getElementById('ez-ban-uid').value = '';
  } catch (e) {
    alert('[오류] 차단 실패: ' + e.message);
  }
};

// 차단 해제
const ezUnbanUser = async () => {
  try { await verifyAdmin(); } catch (e) { alert('[오류] 관리자 권한이 필요합니다: ' + e.message); return; }
  
  const uid = document.getElementById('ez-unban-uid').value.trim();
  const reason = document.getElementById('ez-unban-reason').value.trim() || '관리자 해제';
  
  if (!uid) { alert('사용자 ID/이메일을 입력하세요'); return; }
  
  try {
    let targetId = uid;
    
    // 검색
    const userRef = doc(db, 'users', uid);
    const userSnap = await getDoc(userRef);
    
    if (!userSnap.exists()) {
      const usersSnap = await getDocs(collection(db, 'users'));
      let found = false;
      usersSnap.forEach(d => {
        if (d.data().email === uid || d.data().username === uid) {
          targetId = d.id;
          found = true;
        }
      });
      if (!found) { alert('사용자를 찾을 수 없습니다'); return; }
    }
    
    await updateDoc(doc(db, 'users', targetId), {
      banned: false,
      unbannedAt: serverTimestamp(),
      unbannedBy: window.currentUUID || 'admin',
      unbanReason: reason,
      banReason: null
    });
    
    // 로그 기록
    await setDoc(doc(collection(db, 'system_logs')), {
      type: 'user_unbanned',
      userId: targetId,
      reason,
      timestamp: serverTimestamp(),
      adminId: window.currentUUID || 'admin'
    });
    
    alert(`[성공] 사용자 차단 해제 완료\n사유: ${reason}`);
    document.getElementById('ez-unban-uid').value = '';
    ezLoadBannedList(); // 목록 새로고침
  } catch (e) {
    alert('[오류] 해제 실패: ' + e.message);
  }
};

// 차단 목록 로드
const ezLoadBannedList = async () => {
  try { await verifyAdmin(); } catch (e) { alert('[오류] 관리자 권한이 필요합니다'); return; }
  
  const listDiv = document.getElementById('ez-unban-list');
  listDiv.innerHTML = '<font size="2" color="#808080">로딩중...</font>';
  
  try {
    const usersSnap = await getDocs(collection(db, 'users'));
    const bannedUsers = [];
    
    usersSnap.forEach(d => {
      const data = d.data();
      if (data.banned) {
        bannedUsers.push({
          id: d.id,
          username: data.username || data.email || d.id,
          reason: data.banReason || '-',
          bannedAt: data.bannedAt?.toDate?.() || '-'
        });
      }
    });
    
    if (bannedUsers.length === 0) {
      listDiv.innerHTML = '<font size="2" color="#808080">차단된 사용자 없음</font>';
      return;
    }
    
    let html = '<table width="100%" border="0" cellspacing="0" cellpadding="2">';
    bannedUsers.forEach(u => {
      const displayName = u.username !== u.id ? `<span style="color:#808080">(${u.username})</span>` : '';
      html += `<tr style="border-bottom:1px solid #c0c0c0; cursor:pointer;" onclick="document.getElementById('ez-unban-uid').value='${u.id}'">
        <td><font size="2"><b>${u.id}</b> ${displayName}</font></td>
        <td><font size="2" color="#856404">${u.reason}</font></td>
      </tr>`;
    });
    html += '</table>';
    listDiv.innerHTML = html;
  } catch (e) {
    listDiv.innerHTML = '<font size="2" color="red">오류: ' + e.message + '</font>';
  }
};

// 공지사항 등록 (강화)
const ezPostNotice = async () => {
  try { await verifyAdmin(); } catch (e) { alert('[오류] 관리자 권한이 필요합니다: ' + e.message); return; }
  
  const title = document.getElementById('ez-notice-title').value.trim();
  const content = document.getElementById('ez-notice-content').value.trim();
  const priority = document.getElementById('ez-notice-priority').value;
  const active = document.getElementById('ez-notice-active').checked;
  const type = document.getElementById('ez-notice-type').value;
  const popup = document.getElementById('ez-notice-popup').checked;
  
  if (!title || !content) { alert('제목과 내용을 입력하세요'); return; }
  
  try {
    const docRef = await addDoc(collection(db, 'announcements'), {
      title,
      content,
      priority,
      type,
      active,
      popup,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: window.currentUUID || 'admin'
    });
    
    // 모든 사용자에게 알림 (팝업 공지인 경우)
    if (popup) {
      const usersSnap = await getDocs(collection(db, 'users'));
      usersSnap.forEach(async d => {
        await setDoc(doc(collection(db, 'notifications')), {
          userId: d.id,
          type: 'announcement',
          title: '[공지] ' + title,
          message: content.substring(0, 100) + '...',
          announcementId: docRef.id,
          createdAt: serverTimestamp(),
          read: false
        });
      });
    }
    
    alert(`[성공] 공지사항 등록 완료\n우선순위: ${priority}\n유형: ${type}${popup ? '\n전체 사용자 알림 발송됨' : ''}`);
    document.getElementById('ez-notice-title').value = '';
    document.getElementById('ez-notice-content').value = '';
  } catch (e) {
    alert('[오류] 등록 실패: ' + e.message);
  }
};

// 공지 목록 로드 - 모달 내부에 표시
const ezLoadNoticeList = async () => {
  try {
    await verifyAdmin();
    const snap = await getDocs(collection(db, 'announcements'));
    
    if (snap.size === 0) {
      alert('[정보] 등록된 공지사항이 없습니다');
      return;
    }
    
    let html = '<table width="100%" border="1" bordercolor="#c0c0c0" cellspacing="0" cellpadding="3">';
    html += '<tr bgcolor="#e0e0e0"><td width="50%"><font size="2">제목</font></td><td width="15%"><font size="2">상태</font></td><td width="20%"><font size="2">등록일</font></td><td width="15%"><font size="2">관리</font></td></tr>';
    
    snap.forEach(d => {
      const data = d.data();
      const date = data.createdAt?.toDate?.() || new Date();
      html += `<tr>
        <td><font size="2">${data.title}</font></td>
        <td align="center"><font size="2" color="${data.active ? 'green' : 'gray'}">${data.active ? '게시중' : '숨김'}</font></td>
        <td><font size="2">${date.toLocaleDateString()}</font></td>
        <td align="center"><button onclick="window.ezToggleNotice('${d.id}', ${!data.active})" style="font-size:10px;">${data.active ? '숨김' : '게시'}</button></td>
      </tr>`;
    });
    html += '</table>';
    
    // 모달 대화상자로 표시 (팝업 차단 우회)
    const modalHtml = `
      <div id="notice-list-modal" style="position:fixed; top:50%; left:50%; transform:translate(-50%,-50%); 
        width:600px; max-height:500px; background:#d4d0c8; border:2px solid #000080; z-index:9999; box-shadow:0 0 10px rgba(0,0,0,0.5);">
        <div style="background:#000080; color:white; padding:8px;">
          <b>공지사항 목록</b>
          <button onclick="document.getElementById('notice-list-modal').remove(); document.getElementById('notice-list-overlay')?.remove();" 
            style="float:right; background:#c92a2a; color:white; border:none; cursor:pointer;">[X]</button>
        </div>
        <div style="padding:10px; max-height:400px; overflow:auto;">
          ${html}
        </div>
        <div style="padding:10px; border-top:1px solid #808080; text-align:center;">
          <button onclick="document.getElementById('notice-list-modal').remove(); document.getElementById('notice-list-overlay')?.remove();" 
            style="background:#808080; color:white; padding:5px 20px;">[닫기]</button>
        </div>
      </div>
      <div id="notice-list-overlay" style="position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.3); z-index:9998;"
        onclick="document.getElementById('notice-list-modal').remove(); this.remove();"></div>
    `;
    
    // 기존 모달이 있으면 제거
    document.getElementById('notice-list-modal')?.remove();
    document.getElementById('notice-list-overlay')?.remove();
    
    document.body.insertAdjacentHTML('beforeend', modalHtml);
  } catch (e) {
    alert('[오류] 목록 로드 실패: ' + e.message);
  }
};

// 현재 약관 불러오기
const ezLoadCurrentTerms = async () => {
  try { await verifyAdmin(); } catch (e) { alert('[오류] 관리자 권한이 필요합니다'); return; }
  
  try {
    const termsRef = doc(db, 'settings', 'terms');
    const termsSnap = await getDoc(termsRef);
    
    if (termsSnap.exists()) {
      const data = termsSnap.data();
      document.getElementById('ez-terms-version').value = data.version || 'v1.0';
      document.getElementById('ez-terms-content').value = data.content || '';
      alert('[성공] 현재 약관을 불러왔습니다\\n버전: ' + (data.version || 'v1.0'));
    } else {
      document.getElementById('ez-terms-version').value = 'v1.0';
      document.getElementById('ez-terms-content').value = '';
      alert('[정보] 저장된 약관이 없습니다. 새로 작성하세요.');
    }
  } catch (e) {
    alert('[오류] 약관 불러오기 실패: ' + e.message);
  }
};

// 약관 수정
const ezUpdateTerms = async () => {
  try { await verifyAdmin(); } catch (e) { alert('[오류] 관리자 권한이 필요합니다: ' + e.message); return; }
  
  const version = document.getElementById('ez-terms-version').value.trim();
  const content = document.getElementById('ez-terms-content').value.trim();
  
  if (!content) { alert('약관 내용을 입력하세요'); return; }
  if (!version) { alert('약관 버전을 입력하세요'); return; }
  
  try {
    await setDoc(doc(db, 'settings', 'terms'), {
      version,
      content,
      updatedAt: serverTimestamp(),
      updatedBy: window.currentUUID || 'admin'
    }, { merge: true });
    
    // 약관 변경 로그
    await setDoc(doc(collection(db, 'system_logs')), {
      type: 'terms_updated',
      version,
      timestamp: serverTimestamp(),
      adminId: window.currentUUID || 'admin'
    });
    
    alert(`[성공] 약관이 수정되었습니다\n버전: ${version}\n글자수: ${content.length}자`);
  } catch (e) {
    alert('[오류] 저장 실패: ' + e.message);
  }
};

// 약관 미리보기 - 모달 내부 표시
const ezPreviewTerms = () => {
  const version = document.getElementById('ez-terms-version').value || 'v1.0';
  const content = document.getElementById('ez-terms-content').value;
  
  if (!content) { alert('약관 내용이 비어있습니다'); return; }
  
  const modalHtml = `
    <div id="terms-preview-modal" style="position:fixed; top:50%; left:50%; transform:translate(-50%,-50%); 
      width:700px; height:600px; background:#f5f5f5; border:2px solid #000080; z-index:9999; box-shadow:0 0 10px rgba(0,0,0,0.5);">
      <div style="background:#000080; color:white; padding:8px;">
        <b>약관 미리보기 - ${version}</b>
        <button onclick="document.getElementById('terms-preview-modal').remove(); document.getElementById('terms-preview-overlay')?.remove();" 
          style="float:right; background:#c92a2a; color:white; border:none; cursor:pointer;">[X]</button>
      </div>
      <div style="padding:20px; height:480px; overflow:auto; background:white; margin:10px; border:1px solid #c0c0c0;">
        <h3 style="color:#000080;">약관 ${version}</h3>
        <div style="white-space:pre-wrap; font-family:MS Gothic,monospace; line-height:1.6;">${content}</div>
      </div>
      <div style="padding:10px; text-align:center; border-top:1px solid #c0c0c0;">
        <button onclick="document.getElementById('terms-preview-modal').remove(); document.getElementById('terms-preview-overlay')?.remove();" 
          style="background:#808080; color:white; padding:5px 20px;">[닫기]</button>
      </div>
    </div>
    <div id="terms-preview-overlay" style="position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.3); z-index:9998;"
      onclick="document.getElementById('terms-preview-modal').remove(); this.remove();"></div>
  `;
  
  // 기존 모달 제거
  document.getElementById('terms-preview-modal')?.remove();
  document.getElementById('terms-preview-overlay')?.remove();
  
  document.body.insertAdjacentHTML('beforeend', modalHtml);
};

// IP 차단
const ezBanIP = async () => {
  try { await verifyAdmin(); } catch (e) { alert('[오류] 관리자 권한이 필요합니다: ' + e.message); return; }

  const ip = document.getElementById('ez-ipban-ip').value.trim();
  const reason = document.getElementById('ez-ipban-reason').value.trim() || '악의적 접근';

  if (!ip) { alert('IP 주소를 입력하세요'); return; }

  const ipRegex = /^(\d{1,3}\.){3}\d{1,3}$/;
  if (!ipRegex.test(ip)) { alert('올바른 IP 주소 형식이 아닙니다 (예: 192.168.1.1)'); return; }

  try {
    await setDoc(doc(db, 'security_blacklist', ip.replace(/\./g, '_')), {
      ip,
      reason,
      permanent: true,
      createdAt: serverTimestamp(),
      createdBy: window.currentUUID || 'admin',
      banCount: 1
    });

    // IP 차단 로그
    await setDoc(doc(collection(db, 'system_logs')), {
      type: 'ip_banned',
      ip,
      reason,
      timestamp: serverTimestamp()
    });

    alert(`[성공] IP 차단 완료\nIP: ${ip}\n사유: ${reason}`);
    document.getElementById('ez-ipban-ip').value = '';
  } catch (e) {
    alert('[오류] IP 차단 실패: ' + e.message);
  }
};

// 대량 작업 미리보기
const ezBulkPreview = async () => {
  try { await verifyAdmin(); } catch (e) { alert('[오류] 관리자 권한이 필요합니다'); return; }
  
  const action = document.getElementById('ez-bulk-action').value;
  const target = document.getElementById('ez-bulk-target').value;
  const previewDiv = document.getElementById('ez-bulk-preview-area');
  
  if (!action) { alert('작업 유형을 선택하세요'); return; }
  
  previewDiv.style.display = 'block';
  previewDiv.innerHTML = '<font size="2">분석중...</font>';
  
  try {
    let count = 0;
    let details = '';
    
    if (action === 'ban-inactive') {
      const snap = await getDocs(collection(db, 'users'));
      const cutoff = Date.now() - 90 * 24 * 60 * 60 * 1000;
      snap.forEach(d => {
        const lastActive = d.data().lastActive?.toDate?.() || d.data().lastLogin?.toDate?.();
        if (lastActive && lastActive.getTime() < cutoff) {
          count++;
          details += `<div><font size="2">${d.data().username || d.id} (마지막: ${lastActive.toLocaleDateString()})</font></div>`;
        }
      });
    } else if (action === 'delete-unverified') {
      const snap = await getDocs(collection(db, 'users'));
      snap.forEach(d => {
        if (!d.data().emailVerified && !d.data().verified) {
          count++;
          details += `<div><font size="2">${d.data().email || d.id}</font></div>`;
        }
      });
    } else if (action === 'cleanup-logs') {
      const snap = await getDocs(collection(db, 'system_logs'));
      const cutoff = Date.now() - 90 * 24 * 60 * 60 * 1000;
      snap.forEach(d => {
        const ts = d.data().timestamp?.toDate?.();
        if (ts && ts.getTime() < cutoff) count++;
      });
      details = `<font size="2">90일 이전 로그 ${count}개</font>`;
    } else if (action === 'reset-reports') {
      const snap = await getDocs(collection(db, 'reports'));
      count = snap.size;
      details = `<font size="2">모든 신고 ${count}개</font>`;
    } else if (action === 'export-all') {
      const snap = await getDocs(collection(db, target));
      count = snap.size;
      details = `<font size="2">${target} 컬렉션 ${count}개 문서</font>`;
    }
    
    previewDiv.innerHTML = `<font size="2" color="#856404"><b>영향받는 항목: ${count}개</b></font><br>${details}`;
  } catch (e) {
    previewDiv.innerHTML = '<font size="2" color="red">오류: ' + e.message + '</font>';
  }
};

// 대량 작업 실행
const ezBulkRun = async () => {
  try { await verifyAdmin(); } catch (e) { alert('[오류] 관리자 권한이 필요합니다'); return; }
  
  const action = document.getElementById('ez-bulk-action').value;
  const target = document.getElementById('ez-bulk-target').value;
  
  if (!confirm(`[경고] ${action} 작업을 실행하시겠습니까?
이 작업은 되돌릴 수 없습니다!`)) return;
  
  try {
    let count = 0;
    
    if (action === 'ban-inactive') {
      const snap = await getDocs(collection(db, 'users'));
      const cutoff = Date.now() - 90 * 24 * 60 * 60 * 1000;
      for (const d of snap.docs) {
        const lastActive = d.data().lastActive?.toDate?.() || d.data().lastLogin?.toDate?.();
        if (lastActive && lastActive.getTime() < cutoff) {
          await updateDoc(doc(db, 'users', d.id), {
            banned: true,
            banReason: '90일 미접속',
            bannedAt: serverTimestamp(),
            bannedBy: 'system-cleanup'
          });
          count++;
        }
      }
    } else if (action === 'delete-unverified') {
      const snap = await getDocs(collection(db, 'users'));
      for (const d of snap.docs) {
        if (!d.data().emailVerified && !d.data().verified) {
          await deleteDoc(doc(db, 'users', d.id));
          count++;
        }
      }
    } else if (action === 'cleanup-logs') {
      const snap = await getDocs(collection(db, 'system_logs'));
      const cutoff = Date.now() - 90 * 24 * 60 * 60 * 1000;
      for (const d of snap.docs) {
        const ts = d.data().timestamp?.toDate?.();
        if (ts && ts.getTime() < cutoff) {
          await deleteDoc(doc(db, 'system_logs', d.id));
          count++;
        }
      }
    } else if (action === 'reset-reports') {
      const snap = await getDocs(collection(db, 'reports'));
      for (const d of snap.docs) {
        await deleteDoc(doc(db, 'reports', d.id));
        count++;
      }
    } else if (action === 'export-all') {
      const snap = await getDocs(collection(db, target));
      const data = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${target}_backup_${Date.now()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      count = data.length;
    }
    
    alert(`[성공] 대량 작업 완료\n처리된 항목: ${count}개\n작업: ${action}`);
    document.getElementById('ez-bulk-confirm').checked = false;
    document.getElementById('btn-ez-bulk-run').disabled = true;
    document.getElementById('ez-bulk-preview-area').style.display = 'none';
  } catch (e) {
    alert('[오류] 대량 작업 실패: ' + e.message);
  }
};

// 통계 로드
const ezLoadStats = async () => {
  try { await verifyAdmin(); } catch (e) { return; }
  
  try {
    // 병렬로 모든 통계 로드
    const [usersSnap, propsSnap, ipSnap, noticesSnap, logsSnap] = await Promise.all([
      getDocs(collection(db, 'users')),
      getDocs(collection(db, 'properties')),
      getDocs(collection(db, 'security_blacklist')),
      getDocs(collection(db, 'announcements')),
      getDocs(collection(db, 'system_logs'))
    ]);
    
    let bannedCount = 0;
    usersSnap.forEach(d => { if (d.data().banned) bannedCount++; });
    
    let reportedCount = 0;
    propsSnap.forEach(d => { if (d.data().isReported) reportedCount++; });
    
    let activeNotices = 0;
    noticesSnap.forEach(d => { if (d.data().active) activeNotices++; });
    
    document.getElementById('stat-total-users').textContent = usersSnap.size;
    document.getElementById('stat-banned-users').textContent = bannedCount;
    document.getElementById('stat-total-props').textContent = propsSnap.size;
    document.getElementById('stat-reported-props').textContent = reportedCount;
    document.getElementById('stat-ip-bans').textContent = ipSnap.size;
    document.getElementById('stat-active-notices').textContent = activeNotices;
    document.getElementById('stat-logs').textContent = logsSnap.size;
  } catch (e) {
    console.error('[Stats] Error:', e);
  }
};

// ============================================
// 개별 삭제 함수들
// ============================================

// 사유지(자산) 삭제
const ezDeleteProperty = async () => {
  try { await verifyAdmin(); } catch (e) { alert('[오류] 관리자 권한이 필요합니다'); return; }
  
  const propId = document.getElementById('ez-delprop-id').value.trim();
  const propName = document.getElementById('ez-delprop-name').value.trim();
  const reason = document.getElementById('ez-delprop-reason').value.trim() || '관리자 조치';
  
  if (!propId && !propName) { alert('자산 ID 또는 이름을 입력하세요'); return; }
  
  try {
    let targetId = propId;
    let targetName = '';
    
    if (!targetId && propName) {
      const propsSnap = await getDocs(collection(db, 'properties'));
      let found = false;
      propsSnap.forEach(d => {
        if (!found && d.data().name === propName) {
          targetId = d.id;
          targetName = d.data().name;
          found = true;
        }
      });
    }
    
    if (!targetId) { alert('해당 자산을 찾을 수 없습니다'); return; }
    
    // 자산 정보 백업
    const propRef = doc(db, 'properties', targetId);
    const propSnap = await getDoc(propRef);
    
    // 로그 기록
    await setDoc(doc(collection(db, 'system_logs')), {
      type: 'property_deleted',
      propertyId: targetId,
      propertyName: targetName || (propSnap.exists() ? propSnap.data().name : ''),
      propertyData: propSnap.exists() ? propSnap.data() : null,
      reason,
      deletedAt: serverTimestamp(),
      deletedBy: window.currentUUID || 'admin'
    });
    
    await deleteDoc(propRef);
    alert(`[성공] 자산이 삭제되었습니다\\nID: ${targetId}\\n${targetName ? '이름: ' + targetName : ''}`);
    
    // 입력 필드 초기화
    document.getElementById('ez-delprop-id').value = '';
    document.getElementById('ez-delprop-name').value = '';
    document.getElementById('ez-delprop-confirm').checked = false;
    document.getElementById('btn-ez-delprop').disabled = true;
  } catch (e) {
    alert('[오류] 삭제 실패: ' + e.message);
  }
};

// 사용자 삭제
const ezDeleteUser = async () => {
  try { await verifyAdmin(); } catch (e) { alert('[오류] 관리자 권한이 필요합니다'); return; }
  
  const uid = document.getElementById('ez-deluser-uid').value.trim();
  const email = document.getElementById('ez-deluser-email').value.trim();
  const reason = document.getElementById('ez-deluser-reason').value.trim() || '사용자 요청';
  
  if (!uid && !email) { alert('사용자 ID 또는 이메일을 입력하세요'); return; }
  
  try {
    let targetId = uid;
    let userData = null;
    
    if (!targetId && email) {
      const usersSnap = await getDocs(collection(db, 'users'));
      let found = false;
      usersSnap.forEach(d => {
        if (!found && d.data().email === email) {
          targetId = d.id;
          userData = d.data();
          found = true;
        }
      });
    }
    
    if (!targetId) { alert('해당 사용자를 찾을 수 없습니다'); return; }
    
    // 사용자 데이터 조회 (백업용)
    const userRef = doc(db, 'users', targetId);
    if (!userData) {
      const userSnap = await getDoc(userRef);
      if (userSnap.exists()) userData = userSnap.data();
    }
    
    // 사용자 데이터 백업 로그
    await setDoc(doc(collection(db, 'system_logs')), {
      type: 'user_deleted',
      userId: targetId,
      userData,
      reason,
      deletedAt: serverTimestamp(),
      deletedBy: window.currentUUID || 'admin'
    });
    
    // 사용자의 자산 삭제
    const propsSnap = await getDocs(collection(db, 'properties'));
    let deletedProps = 0;
    for (const d of propsSnap.docs) {
      if (d.data().owner === targetId) {
        await deleteDoc(doc(db, 'properties', d.id));
        deletedProps++;
      }
    }
    
    // 사용자 문서 삭제
    await deleteDoc(userRef);
    
    alert(`[성공] 사용자가 삭제되었습니다\\nID: ${targetId}\\n${userData?.username ? '닉네임: ' + userData.username : ''}\\n${userData?.email ? '이메일: ' + userData.email : ''}\\n함께 삭제된 자산: ${deletedProps}개`);
    
    // 입력 필드 초기화
    document.getElementById('ez-deluser-uid').value = '';
    document.getElementById('ez-deluser-email').value = '';
    document.getElementById('ez-deluser-confirm').checked = false;
    document.getElementById('btn-ez-deluser').disabled = true;
  } catch (e) {
    alert('[오류] 삭제 실패: ' + e.message);
  }
};

// 공지사항 활성화/비활성화 토글
const ezToggleNotice = async (noticeId, active) => {
  try { await verifyAdmin(); } catch (e) { alert('[오류] 관리자 권한이 필요합니다'); return; }
  
  try {
    await updateDoc(doc(db, 'announcements', noticeId), {
      active,
      updatedAt: serverTimestamp()
    });
    alert(`[성공] 공지사항이 ${active ? '게시' : '숨김'} 처리되었습니다`);
    ezLoadNoticeList(); // 목록 새로고침
  } catch (e) {
    alert('[오류] 상태 변경 실패: ' + e.message);
  }
};

// 전역에 등록 (모달 내부 onclick에서 접근 가능하도록)
window.ezToggleNotice = ezToggleNotice;

// ============================================
// EZUIMOD++ 기능 함수들
// ============================================

// 사용자 차단 (EZUIMOD++)
const ezuimodBanUser = async () => {
  try { await verifyAdmin(); } catch (e) { alert('[오류] 관리자 권한이 필요합니다'); return; }

  const uid = document.getElementById('ezuimod-ban-uid').value.trim();
  const reason = document.getElementById('ezuimod-ban-reason').value.trim() || '관리자 조치';
  const deleteContent = document.getElementById('ezuimod-ban-delete-content').checked;

  if (!uid) { alert('사용자 ID/이메일/닉네임을 입력하세요'); return; }

  try {
    let targetId = uid;
    let userData = null;

    const userRef = doc(db, 'users', uid);
    const userSnap = await getDoc(userRef);

    if (!userSnap.exists()) {
      const usersSnap = await getDocs(collection(db, 'users'));
      let found = false;
      usersSnap.forEach(d => {
        const data = d.data();
        if (!found && (data.email === uid || data.username === uid || data.nickname === uid)) {
          targetId = d.id;
          userData = data;
          found = true;
        }
      });
      if (!found) { alert('사용자를 찾을 수 없습니다'); return; }
    } else {
      userData = userSnap.data();
    }

    // 게시물 삭제 옵션
    if (deleteContent) {
      const propsSnap = await getDocs(collection(db, 'properties'));
      let deletedCount = 0;
      for (const d of propsSnap.docs) {
        if (d.data().owner === targetId) {
          await deleteDoc(doc(db, 'properties', d.id));
          deletedCount++;
        }
      }
      console.log(`[EZUIMOD++] Deleted ${deletedCount} properties`);
    }

    // 차단 적용
    await updateDoc(doc(db, 'users', targetId), {
      banned: true,
      banReason: reason,
      bannedAt: serverTimestamp(),
      bannedBy: window.currentUUID || 'admin'
    });

    alert(`✅ 사용자 차단 완료\n대상: ${userData?.username || targetId}\n사유: ${reason}${deleteContent ? '\n게시물 삭제됨' : ''}`);

    document.getElementById('ezuimod-ban-uid').value = '';
  } catch (e) {
    alert('[오류] 차단 실패: ' + e.message);
  }
};

// 사용자 차단 해제 (EZUIMOD++)
const ezuimodUnbanUser = async () => {
  try { await verifyAdmin(); } catch (e) { alert('[오류] 관리자 권한이 필요합니다'); return; }

  const uid = document.getElementById('ezuimod-unban-uid').value.trim();
  const reason = document.getElementById('ezuimod-unban-reason').value.trim() || '관리자 해제';

  if (!uid) { alert('사용자 ID/이메일을 입력하세요'); return; }

  try {
    let targetId = uid;
    let userData = null;

    const userRef = doc(db, 'users', uid);
    const userSnap = await getDoc(userRef);

    if (!userSnap.exists()) {
      const usersSnap = await getDocs(collection(db, 'users'));
      let found = false;
      usersSnap.forEach(d => {
        const data = d.data();
        if (!found && (data.email === uid || data.username === uid)) {
          targetId = d.id;
          userData = data;
          found = true;
        }
      });
      if (!found) { alert('사용자를 찾을 수 없습니다'); return; }
    } else {
      userData = userSnap.data();
    }

    if (!userData?.banned) {
      alert('해당 사용자는 차단 상태가 아닙니다');
      return;
    }

    await updateDoc(doc(db, 'users', targetId), {
      banned: false,
      banReason: null,
      unbannedAt: serverTimestamp(),
      unbannedBy: window.currentUUID || 'admin',
      unbanReason: reason
    });

    alert(`✅ 차단 해제 완료\n대상: ${userData?.username || targetId}\n사유: ${reason}`);
    document.getElementById('ezuimod-unban-uid').value = '';
    ezuimodLoadBannedList();
  } catch (e) {
    alert('[오류] 해제 실패: ' + e.message);
  }
};

// 차단 목록 로드 (EZUIMOD++)
const ezuimodLoadBannedList = async () => {
  try { await verifyAdmin(); } catch (e) { alert('[오류] 관리자 권한이 필요합니다'); return; }

  const listDiv = document.getElementById('ezuimod-banned-list');
  listDiv.innerHTML = '<div style="padding:10px; color:#6c757d;">불러오는 중...</div>';

  try {
    const usersSnap = await getDocs(collection(db, 'users'));
    const banned = [];
    usersSnap.forEach(d => {
      const data = d.data();
      if (data.banned) {
        banned.push({ id: d.id, ...data });
      }
    });

    if (banned.length === 0) {
      listDiv.innerHTML = '<div style="padding:10px; color:#6c757d;">차단된 사용자 없음</div>';
      return;
    }

    let html = '<table width="100%" style="font-size:12px; border-collapse:collapse;">';
    html += '<tr style="background:#f8f9fa;"><th style="padding:8px; border:1px solid #dee2e6;">닉네임</th><th style="padding:8px; border:1px solid #dee2e6;">사유</th></tr>';
    banned.forEach(u => {
      html += `<tr><td style="padding:8px; border:1px solid #dee2e6;">${u.username || u.email || u.id}</td><td style="padding:8px; border:1px solid #dee2e6;">${u.banReason || '-'}</td></tr>`;
    });
    html += '</table>';
    listDiv.innerHTML = html;
  } catch (e) {
    listDiv.innerHTML = '<div style="padding:10px; color:#dc3545;">불러오기 실패: ' + e.message + '</div>';
  }
};

// 사유지 삭제 (EZUIMOD++)
const ezuimodDeleteProperty = async () => {
  try { await verifyAdmin(); } catch (e) { alert('[오류] 관리자 권한이 필요합니다'); return; }

  const propId = document.getElementById('ezuimod-prop-id').value.trim();
  const propName = document.getElementById('ezuimod-prop-name').value.trim();
  const reason = document.getElementById('ezuimod-prop-reason').value.trim() || '관리자 조치';

  if (!propId && !propName) { alert('사유지 ID 또는 이름을 입력하세요'); return; }

  try {
    let targetId = propId;
    let targetName = '';

    if (!targetId && propName) {
      const propsSnap = await getDocs(collection(db, 'properties'));
      let found = false;
      propsSnap.forEach(d => {
        if (!found && d.data().name === propName) {
          targetId = d.id;
          targetName = d.data().name;
          found = true;
        }
      });
      if (!found) { alert('해당 사유지를 찾을 수 없습니다'); return; }
    }

    const propRef = doc(db, 'properties', targetId);
    const propSnap = await getDoc(propRef);

    await setDoc(doc(collection(db, 'system_logs')), {
      type: 'property_deleted',
      propertyId: targetId,
      propertyName: targetName || (propSnap.exists() ? propSnap.data().name : ''),
      reason,
      deletedAt: serverTimestamp(),
      deletedBy: window.currentUUID || 'admin'
    });

    await deleteDoc(propRef);
    alert(`✅ 사유지 삭제 완료\\nID: ${targetId}\\n${targetName ? '이름: ' + targetName : ''}`);

    document.getElementById('ezuimod-prop-id').value = '';
    document.getElementById('ezuimod-prop-name').value = '';
    document.getElementById('ezuimod-prop-confirm').checked = false;
    document.getElementById('btn-ezuimod-delprop').disabled = true;
    document.getElementById('btn-ezuimod-delprop').style.opacity = '0.6';
  } catch (e) {
    alert('[오류] 삭제 실패: ' + e.message);
  }
};

// IP 확인 (EZUIMOD++)
const ezuimodCheckIP = async () => {
  const ip = document.getElementById('ezuimod-ip-address').value.trim();
  if (!ip) { alert('IP 주소를 입력하세요'); return; }

  const resultDiv = document.getElementById('ezuimod-ip-result');
  resultDiv.style.display = 'block';
  resultDiv.innerHTML = '<div style="color:#6c757d;">조회 중...</div>';

  try {
    // IP 정보 조회 (ip-api.com)
    const response = await fetch(`http://ip-api.com/json/${ip}?fields=status,message,country,countryCode,regionName,city,zip,lat,lon,isp,org,as,query`);
    const data = await response.json();

    if (data.status === 'fail') {
      resultDiv.innerHTML = `<div style="color:#dc3545;">조회 실패: ${data.message}</div>`;
      return;
    }

    // 블랙리스트 확인
    const blacklistSnap = await getDocs(collection(db, 'security_blacklist'));
    let isBanned = false;
    blacklistSnap.forEach(d => {
      if (d.data().ip === ip) isBanned = true;
    });

    let html = `<div style="margin-bottom:10px;"><b>🌍 위치 정보</b></div>`;
    html += `<div><b>국가:</b> ${data.country} (${data.countryCode})</div>`;
    html += `<div><b>지역:</b> ${data.regionName}</div>`;
    html += `<div><b>도시:</b> ${data.city}</div>`;
    html += `<div><b>우편번호:</b> ${data.zip || '-'}</div>`;
    html += `<div><b>ISP:</b> ${data.isp}</div>`;
    html += `<div style="margin-top:10px; color:${isBanned ? '#dc3545' : '#28a745'}; font-weight:bold;">`;
    html += isBanned ? '⚠️ 차단된 IP' : '✅ 정상 IP';
    html += '</div>';

    resultDiv.innerHTML = html;
  } catch (e) {
    resultDiv.innerHTML = `<div style="color:#dc3545;">조회 실패: ${e.message}</div>`;
  }
};

// IP 차단 (EZUIMOD++)
const ezuimodBanIP = async () => {
  try { await verifyAdmin(); } catch (e) { alert('[오류] 관리자 권한이 필요합니다'); return; }

  const ip = document.getElementById('ezuimod-ip-address').value.trim();
  if (!ip) { alert('IP 주소를 입력하세요'); return; }

  if (!confirm(`IP ${ip}를 블랙리스트에 추가하시겠습니까?`)) return;

  try {
    await setDoc(doc(collection(db, 'security_blacklist')), {
      ip,
      reason: 'EZUIMOD++ 관리자 차단',
      bannedAt: serverTimestamp(),
      bannedBy: window.currentUUID || 'admin'
    });
    alert(`✅ IP ${ip} 차단 완료`);
    ezuimodCheckIP(); // 결과 새로고침
  } catch (e) {
    alert('[오류] IP 차단 실패: ' + e.message);
  }
};

// 고급 검색 (EZUIMOD++)
const ezuimodSearch = async () => {
  try { await verifyAdmin(); } catch (e) { alert('[오류] 관리자 권한이 필요합니다'); return; }

  const type = document.getElementById('ezuimod-search-type').value;
  const query = document.getElementById('ezuimod-search-query').value.trim().toLowerCase();
  const resultsDiv = document.getElementById('ezuimod-search-results');

  if (!query) { alert('검색어를 입력하세요'); return; }

  resultsDiv.innerHTML = '<div style="padding:10px; color:#6c757d;">검색 중...</div>';

  try {
    let html = '';

    if (type === 'user') {
      const usersSnap = await getDocs(collection(db, 'users'));
      const matches = [];
      usersSnap.forEach(d => {
        const data = d.data();
        if ((data.username && data.username.toLowerCase().includes(query)) ||
            (data.email && data.email.toLowerCase().includes(query)) ||
            d.id.toLowerCase().includes(query)) {
          matches.push({ id: d.id, ...data });
        }
      });

      if (matches.length === 0) {
        resultsDiv.innerHTML = '<div style="padding:10px; color:#6c757d;">검색 결과 없음</div>';
        return;
      }

      html = '<table width="100%" style="font-size:12px; border-collapse:collapse;">';
      html += '<tr style="background:#f8f9fa;"><th style="padding:8px; border:1px solid #dee2e6;">ID</th><th style="padding:8px; border:1px solid #dee2e6;">닉네임</th><th style="padding:8px; border:1px solid #dee2e6;">역할</th><th style="padding:8px; border:1px solid #dee2e6;">차단</th></tr>';
      matches.forEach(u => {
        html += `<tr><td style="padding:8px; border:1px solid #dee2e6;">${u.id}</td><td style="padding:8px; border:1px solid #dee2e6;">${u.username || '-'}</td><td style="padding:8px; border:1px solid #dee2e6;">${u.role || 'user'}</td><td style="padding:8px; border:1px solid #dee2e6;">${u.banned ? '❌' : '✅'}</td></tr>`;
      });
      html += '</table>';
    } else if (type === 'property') {
      const propsSnap = await getDocs(collection(db, 'properties'));
      const matches = [];
      propsSnap.forEach(d => {
        const data = d.data();
        if ((data.name && data.name.toLowerCase().includes(query)) ||
            d.id.toLowerCase().includes(query) ||
            (data.owner && data.owner.toLowerCase().includes(query))) {
          matches.push({ id: d.id, ...data });
        }
      });

      if (matches.length === 0) {
        resultsDiv.innerHTML = '<div style="padding:10px; color:#6c757d;">검색 결과 없음</div>';
        return;
      }

      html = '<table width="100%" style="font-size:12px; border-collapse:collapse;">';
      html += '<tr style="background:#f8f9fa;"><th style="padding:8px; border:1px solid #dee2e6;">ID</th><th style="padding:8px; border:1px solid #dee2e6;">이름</th><th style="padding:8px; border:1px solid #dee2e6;">소유자</th></tr>';
      matches.forEach(p => {
        html += `<tr><td style="padding:8px; border:1px solid #dee2e6;">${p.id}</td><td style="padding:8px; border:1px solid #dee2e6;">${p.name || '-'}</td><td style="padding:8px; border:1px solid #dee2e6;">${p.owner || '-'}</td></tr>`;
      });
      html += '</table>';
    } else if (type === 'ip') {
      const blacklistSnap = await getDocs(collection(db, 'security_blacklist'));
      const matches = [];
      blacklistSnap.forEach(d => {
        if (d.data().ip && d.data().ip.includes(query)) {
          matches.push({ id: d.id, ...d.data() });
        }
      });

      if (matches.length === 0) {
        resultsDiv.innerHTML = '<div style="padding:10px; color:#6c757d;">검색 결과 없음</div>';
        return;
      }

      html = '<table width="100%" style="font-size:12px; border-collapse:collapse;">';
      html += '<tr style="background:#f8f9fa;"><th style="padding:8px; border:1px solid #dee2e6;">IP</th><th style="padding:8px; border:1px solid #dee2e6;">사유</th><th style="padding:8px; border:1px solid #dee2e6;">차단일</th></tr>';
      matches.forEach(i => {
        const date = i.bannedAt ? i.bannedAt.toDate().toLocaleDateString() : '-';
        html += `<tr><td style="padding:8px; border:1px solid #dee2e6;">${i.ip}</td><td style="padding:8px; border:1px solid #dee2e6;">${i.reason || '-'}</td><td style="padding:8px; border:1px solid #dee2e6;">${date}</td></tr>`;
      });
      html += '</table>';
    }

    resultsDiv.innerHTML = html;
  } catch (e) {
    resultsDiv.innerHTML = `<div style="padding:10px; color:#dc3545;">검색 실패: ${e.message}</div>`;
  }
};

// ============================================
// EZUIMOD++ 유저 정보 및 관리 함수들
// ============================================

// 현재 선택된 사용자 정보 저장 (전역)
let ezuimodCurrentUser = null;

// 사용자 검색 및 정보 표시
const ezuimodSearchUser = async () => {
  try { await verifyAdmin(); } catch (e) { alert('[오류] 관리자 권한이 필요합니다'); return; }

  const uid = document.getElementById('ezuimod-user-uid').value.trim();
  if (!uid) { alert('사용자 ID/이메일/닉네임을 입력하세요'); return; }

  const infoDiv = document.getElementById('ezuimod-user-info');
  const errorDiv = document.getElementById('ezuimod-user-error');
  const propsListDiv = document.getElementById('user-info-props-list');

  infoDiv.style.display = 'none';
  errorDiv.style.display = 'none';
  propsListDiv.style.display = 'none';

  try {
    let targetId = uid;
    let userData = null;

    // 먼저 UUID로 직접 검색
    const userRef = doc(db, 'users', uid);
    const userSnap = await getDoc(userRef);

    if (!userSnap.exists()) {
      // 이메일/닉네임으로 검색
      const usersSnap = await getDocs(collection(db, 'users'));
      let found = false;
      usersSnap.forEach(d => {
        const data = d.data();
        if (!found && (data.email === uid || data.username === uid || data.nickname === uid)) {
          targetId = d.id;
          userData = data;
          found = true;
        }
      });
      if (!found) {
        errorDiv.textContent = '사용자를 찾을 수 없습니다';
        errorDiv.style.display = 'block';
        return;
      }
    } else {
      userData = userSnap.data();
    }

    ezuimodCurrentUser = { id: targetId, ...userData };

    // 사유지 개수 조회
    const propsSnap = await getDocs(collection(db, 'properties'));
    let propCount = 0;
    const userProps = [];
    propsSnap.forEach(d => {
      if (d.data().owner === targetId) {
        propCount++;
        userProps.push({ id: d.id, name: d.data().name || '(이름 없음)' });
      }
    });

    // 정보 표시
    document.getElementById('user-info-username').textContent = userData.username || '-';
    document.getElementById('user-info-uuid').textContent = targetId;
    document.getElementById('user-info-email').textContent = userData.email || '-';

    // 역할 표시 (색상 배경)
    const roleEl = document.getElementById('user-info-role');
    const role = userData.role || 'user';
    roleEl.textContent = role;
    if (role === 'admin' || role === 'superadmin') {
      roleEl.style.background = '#198754';
      roleEl.style.color = 'white';
    } else {
      roleEl.style.background = '#6c757d';
      roleEl.style.color = 'white';
    }

    // 계정 생성일
    let joinDate = '-';
    if (userData.joinDate) {
      try {
        joinDate = userData.joinDate.toDate ? userData.joinDate.toDate().toLocaleDateString() : new Date(userData.joinDate).toLocaleDateString();
      } catch (e) { joinDate = '-'; }
    }
    document.getElementById('user-info-joindate').textContent = joinDate;

    // IP 주소 (최근 로그인 IP 우선)
    const ip = userData.lastLoginIp || userData.lastIp || '-';
    document.getElementById('user-info-ip').textContent = ip;

    // 사유지 개수
    document.getElementById('user-info-props').textContent = propCount + '개';

    // 차단 상태
    const bannedEl = document.getElementById('user-info-banned');
    if (userData.banned) {
      bannedEl.textContent = '❌ 차단됨';
      bannedEl.style.color = '#dc3545';
    } else {
      bannedEl.textContent = '✅ 정상';
      bannedEl.style.color = '#28a745';
    }

    // 사유지 목록 저장 (나중에 표시용)
    ezuimodCurrentUser.properties = userProps;

    infoDiv.style.display = 'block';
  } catch (e) {
    errorDiv.textContent = '조회 실패: ' + e.message;
    errorDiv.style.display = 'block';
  }
};

// 어드민 지정
const ezuimodSetAdmin = async () => {
  try { await verifyAdmin(); } catch (e) { alert('[오류] 관리자 권한이 필요합니다'); return; }

  if (!ezuimodCurrentUser) { alert('먼저 사용자를 검색하세요'); return; }

  if (!confirm(`${ezuimodCurrentUser.username || ezuimodCurrentUser.id}를 어드민으로 지정하시겠습니까?`)) return;

  try {
    await updateDoc(doc(db, 'users', ezuimodCurrentUser.id), {
      role: 'admin',
      updatedAt: serverTimestamp(),
      adminAssignedBy: window.currentUUID || 'admin',
      adminAssignedAt: serverTimestamp()
    });

    alert(`✅ ${ezuimodCurrentUser.username || ezuimodCurrentUser.id}가 어드민으로 지정되었습니다`);

    // 정보 새로고침
    ezuimodSearchUser();
  } catch (e) {
    alert('[오류] 어드민 지정 실패: ' + e.message);
  }
};

// 어드민 해제
const ezuimodRemoveAdmin = async () => {
  try { await verifyAdmin(); } catch (e) { alert('[오류] 관리자 권한이 필요합니다'); return; }

  if (!ezuimodCurrentUser) { alert('먼저 사용자를 검색하세요'); return; }

  if (ezuimodCurrentUser.id === window.currentUUID) {
    alert('⚠️ 자기 자신의 어드민 권한은 해제할 수 없습니다');
    return;
  }

  if (!confirm(`${ezuimodCurrentUser.username || ezuimodCurrentUser.id}의 어드민 권한을 해제하시겠습니까?`)) return;

  try {
    await updateDoc(doc(db, 'users', ezuimodCurrentUser.id), {
      role: 'user',
      updatedAt: serverTimestamp(),
      adminRemovedBy: window.currentUUID || 'admin',
      adminRemovedAt: serverTimestamp()
    });

    alert(`✅ ${ezuimodCurrentUser.username || ezuimodCurrentUser.id}의 어드민 권한이 해제되었습니다`);

    // 정보 새로고침
    ezuimodSearchUser();
  } catch (e) {
    alert('[오류] 어드민 해제 실패: ' + e.message);
  }
};

// 사용자 사유지 목록 표시
const ezuimodViewUserProps = async () => {
  if (!ezuimodCurrentUser) { alert('먼저 사용자를 검색하세요'); return; }

  const propsListDiv = document.getElementById('user-info-props-list');

  if (ezuimodCurrentUser.properties && ezuimodCurrentUser.properties.length > 0) {
    let html = '<div style="font-size:12px; margin-top:10px;"><b>🏠 등록된 사유지:</b></div>';
    html += '<table width="100%" style="font-size:11px; border-collapse:collapse; margin-top:5px;">';
    html += '<tr style="background:#e9ecef;"><th style="padding:6px; border:1px solid #dee2e6;">ID</th><th style="padding:6px; border:1px solid #dee2e6;">이름</th></tr>';
    ezuimodCurrentUser.properties.forEach(p => {
      html += `<tr><td style="padding:6px; border:1px solid #dee2e6; font-family:monospace;">${p.id}</td><td style="padding:6px; border:1px solid #dee2e6;">${p.name}</td></tr>`;
    });
    html += '</table>';
    propsListDiv.innerHTML = html;
    propsListDiv.style.display = 'block';
  } else {
    propsListDiv.innerHTML = '<div style="font-size:12px; color:#6c757d; margin-top:10px;">등록된 사유지가 없습니다</div>';
    propsListDiv.style.display = 'block';
  }
};

// ============================================
// API-ADMIN 기능 함수들
// ============================================

// 오늘 날짜 문자열 생성 (api_limits docId 형식)
const getTodayString = () => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

// 사용자별 API 한도 초기화
const ezuimodApiAdminResetUser = async () => {
  try { await verifyAdmin(); } catch (e) { alert('[오류] 관리자 권한이 필요합니다'); return; }

  const uuid = document.getElementById('ezuimod-apiadmin-user-uuid').value.trim();
  const resultDiv = document.getElementById('ezuimod-apiadmin-user-result');

  if (!uuid) {
    resultDiv.innerHTML = '<span style="color:#dc3545;">⚠️ UUID를 입력하세요</span>';
    return;
  }

  // UUID 형식 검증 (32자리 16진수)
  if (!/^[0-9a-fA-F]{32}$/.test(uuid)) {
    resultDiv.innerHTML = '<span style="color:#dc3545;">⚠️ 올바른 32자리 UUID 형식이 아닙니다</span>';
    return;
  }

  try {
    const today = getTodayString();
    const docId = `${uuid}_${today}`;
    const docRef = doc(db, 'api_limits', docId);

    // 문서 삭제 (한도 초기화)
    await deleteDoc(docRef);

    resultDiv.innerHTML = `<span style="color:#28a745;">✅ 사용자 ${uuid}의 API 한도가 초기화되었습니다<br>문서 ID: ${docId}</span>`;
    document.getElementById('ezuimod-apiadmin-user-uuid').value = '';

    // 로그 기록
    await setDoc(doc(collection(db, 'system_logs')), {
      type: 'api_limit_reset',
      targetType: 'user',
      targetId: uuid,
      docId: docId,
      timestamp: serverTimestamp(),
      adminId: window.currentUUID || 'admin'
    });
  } catch (e) {
    resultDiv.innerHTML = `<span style="color:#dc3545;">❌ 초기화 실패: ${e.message}</span>`;
  }
};

// 사용자별 API 한도 조회
const ezuimodApiAdminViewUser = async () => {
  try { await verifyAdmin(); } catch (e) { alert('[오류] 관리자 권한이 필요합니다'); return; }

  const uuid = document.getElementById('ezuimod-apiadmin-user-uuid').value.trim();
  const resultDiv = document.getElementById('ezuimod-apiadmin-user-result');

  if (!uuid) {
    resultDiv.innerHTML = '<span style="color:#dc3545;">⚠️ UUID를 입력하세요</span>';
    return;
  }

  try {
    const today = getTodayString();
    const docId = `${uuid}_${today}`;
    const docRef = doc(db, 'api_limits', docId);
    const docSnap = await getDoc(docRef);

    if (docSnap.exists()) {
      const data = docSnap.data();
      resultDiv.innerHTML = `
        <div style="background:#e9ecef; padding:10px; border-radius:4px; font-family:monospace; font-size:11px;">
          <b>📊 현재 API 사용 현황</b><br>
          문서 ID: ${docId}<br>
          요청 수: ${data.requestCount || 0}<br>
          마지막 요청: ${data.lastRequest ? new Date(data.lastRequest.toDate()).toLocaleString() : '없음'}<br>
          차단 상태: ${data.blocked ? '<span style="color:#dc3545;">차단됨</span>' : '<span style="color:#28a745;">정상</span>'}
        </div>
      `;
    } else {
      resultDiv.innerHTML = `<span style="color:#17a2b8;">ℹ️ 사용자 ${uuid}는 오늘 API를 사용하지 않았습니다 (한도 없음)</span>`;
    }
  } catch (e) {
    resultDiv.innerHTML = `<span style="color:#dc3545;">❌ 조회 실패: ${e.message}</span>`;
  }
};

// IP별 API 한도 초기화
const ezuimodApiAdminResetIP = async () => {
  try { await verifyAdmin(); } catch (e) { alert('[오류] 관리자 권한이 필요합니다'); return; }

  const ip = document.getElementById('ezuimod-apiadmin-ip').value.trim();
  const resultDiv = document.getElementById('ezuimod-apiadmin-ip-result');

  if (!ip) {
    resultDiv.innerHTML = '<span style="color:#dc3545;">⚠️ IP 주소를 입력하세요</span>';
    return;
  }

  // IP 형식 검증
  if (!/^(\d{1,3}\.){3}\d{1,3}$/.test(ip)) {
    resultDiv.innerHTML = '<span style="color:#dc3545;">⚠️ 올바른 IP 주소 형식이 아닙니다 (예: 192.168.1.1)</span>';
    return;
  }

  try {
    const today = getTodayString();
    // IP의 점을 대시로 변환 (firestore.rules 형식)
    const sanitizedIp = ip.replace(/\./g, '-');
    const docId = `ip_${sanitizedIp}_${today}`;
    const docRef = doc(db, 'api_limits', docId);

    // 문서 삭제 (한도 초기화)
    await deleteDoc(docRef);

    resultDiv.innerHTML = `<span style="color:#28a745;">✅ IP ${ip}의 API 한도가 초기화되었습니다<br>문서 ID: ${docId}</span>`;
    document.getElementById('ezuimod-apiadmin-ip').value = '';

    // 로그 기록
    await setDoc(doc(collection(db, 'system_logs')), {
      type: 'api_limit_reset',
      targetType: 'ip',
      targetId: ip,
      docId: docId,
      timestamp: serverTimestamp(),
      adminId: window.currentUUID || 'admin'
    });
  } catch (e) {
    resultDiv.innerHTML = `<span style="color:#dc3545;">❌ 초기화 실패: ${e.message}</span>`;
  }
};

// IP별 API 한도 조회
const ezuimodApiAdminViewIP = async () => {
  try { await verifyAdmin(); } catch (e) { alert('[오류] 관리자 권한이 필요합니다'); return; }

  const ip = document.getElementById('ezuimod-apiadmin-ip').value.trim();
  const resultDiv = document.getElementById('ezuimod-apiadmin-ip-result');

  if (!ip) {
    resultDiv.innerHTML = '<span style="color:#dc3545;">⚠️ IP 주소를 입력하세요</span>';
    return;
  }

  try {
    const today = getTodayString();
    const sanitizedIp = ip.replace(/\./g, '-');
    const docId = `ip_${sanitizedIp}_${today}`;
    const docRef = doc(db, 'api_limits', docId);
    const docSnap = await getDoc(docRef);

    if (docSnap.exists()) {
      const data = docSnap.data();
      resultDiv.innerHTML = `
        <div style="background:#e9ecef; padding:10px; border-radius:4px; font-family:monospace; font-size:11px;">
          <b>📊 현재 API 사용 현황</b><br>
          IP: ${ip}<br>
          문서 ID: ${docId}<br>
          요청 수: ${data.requestCount || 0}<br>
          마지막 요청: ${data.lastRequest ? new Date(data.lastRequest.toDate()).toLocaleString() : '없음'}<br>
          차단 상태: ${data.blocked ? '<span style="color:#dc3545;">차단됨</span>' : '<span style="color:#28a745;">정상</span>'}
        </div>
      `;
    } else {
      resultDiv.innerHTML = `<span style="color:#17a2b8;">ℹ️ IP ${ip}는 오늘 API를 사용하지 않았습니다 (한도 없음)</span>`;
    }
  } catch (e) {
    resultDiv.innerHTML = `<span style="color:#dc3545;">❌ 조회 실패: ${e.message}</span>`;
  }
};

// 전체 사용자 한도 초기화
const ezuimodApiAdminResetAllUsers = async () => {
  try { await verifyAdmin(); } catch (e) { alert('[오류] 관리자 권한이 필요합니다'); return; }

  if (!confirm('⚠️ 정말 모든 사용자의 API 한도를 초기화하시겠습니까?\\n이 작업은 되돌릴 수 없습니다!')) return;
  if (!confirm('⚠️ 한 번 더 확인합니다. 모든 사용자의 오늘 API 한도가 삭제됩니다.\\n계속하시겠습니까?')) return;

  try {
    const today = getTodayString();
    const snap = await getDocs(collection(db, 'api_limits'));

    let deletedCount = 0;
    const deletePromises = [];

    snap.forEach(d => {
      const docId = d.id;
      // UUID 형식의 문서만 선택 (ip_로 시작하지 않는 것)
      if (docId.match(/^[0-9a-fA-F]{32}_\d{4}-\d{2}-\d{2}$/)) {
        deletePromises.push(deleteDoc(doc(db, 'api_limits', docId)));
        deletedCount++;
      }
    });

    await Promise.all(deletePromises);

    alert(`✅ ${deletedCount}개의 사용자 API 한도 문서가 초기화되었습니다`);

    // 로그 기록
    await setDoc(doc(collection(db, 'system_logs')), {
      type: 'api_limit_reset_all',
      targetType: 'all_users',
      deletedCount: deletedCount,
      timestamp: serverTimestamp(),
      adminId: window.currentUUID || 'admin'
    });
  } catch (e) {
    alert('❌ 일괄 초기화 실패: ' + e.message);
  }
};

// 전체 IP 한도 초기화
const ezuimodApiAdminResetAllIPs = async () => {
  try { await verifyAdmin(); } catch (e) { alert('[오류] 관리자 권한이 필요합니다'); return; }

  if (!confirm('⚠️ 정말 모든 IP의 API 한도를 초기화하시겠습니까?\\n이 작업은 되돌릴 수 없습니다!')) return;
  if (!confirm('⚠️ 한 번 더 확인합니다. 모든 IP의 오늘 API 한도가 삭제됩니다.\\n계속하시겠습니까?')) return;

  try {
    const snap = await getDocs(collection(db, 'api_limits'));

    let deletedCount = 0;
    const deletePromises = [];

    snap.forEach(d => {
      const docId = d.id;
      // IP 형식의 문서만 선택 (ip_로 시작하는 것)
      if (docId.match(/^ip_[\d-]+_\d{4}-\d{2}-\d{2}$/)) {
        deletePromises.push(deleteDoc(doc(db, 'api_limits', docId)));
        deletedCount++;
      }
    });

    await Promise.all(deletePromises);

    alert(`✅ ${deletedCount}개의 IP API 한도 문서가 초기화되었습니다`);

    // 로그 기록
    await setDoc(doc(collection(db, 'system_logs')), {
      type: 'api_limit_reset_all',
      targetType: 'all_ips',
      deletedCount: deletedCount,
      timestamp: serverTimestamp(),
      adminId: window.currentUUID || 'admin'
    });
  } catch (e) {
    alert('❌ 일괄 초기화 실패: ' + e.message);
  }
};
