import { auth, db } from '../config/firebase.js';
import { signOut } from 'firebase/auth';
import { doc, getDoc, updateDoc } from 'firebase/firestore';
import { updateProgressLog, finishLog, showErrorCard, escapeHtml } from '../utils/logger.js';
import { initIntegratedSearchModal } from '../modals/integratedSearchModal.js';
import { customConfirm } from '../utils/dialog.js';

export const renderSidebar = () => {
  const logoUrl = import.meta.env.VITE_LOGO_URL || '';
  const logoHtml = logoUrl ? `<img src="${logoUrl}" alt="PPMS" style="height:42px; border-radius:6px; cursor:pointer;" id="admin-trigger-logo" title="Logo">` : `<h1 style="color:var(--primary); font-weight:900; margin:0; letter-spacing:-1px; cursor:pointer;" id="admin-trigger-logo" title="PPMS">PPMS</h1>`;
  const refreshBtnHtml = `<button id="btn-refresh" class="btn btn-secondary" title="새로고침" style="width:40px; height:40px; padding:0; display:flex; align-items:center; justify-content:center; margin-left:10px;"><i class="fa-solid fa-rotate-right"></i></button>`;
  return `
  <nav class="sidebar">
    <div class="sidebar-top">
      <div style="margin-bottom:30px; text-align:center; position:relative; display:flex; align-items:center; justify-content:center;">${logoHtml}${refreshBtnHtml}</div>
      
      <!-- 통합 검색 버튼 -->
      <div style="margin-bottom:12px;">
        <button id="integrated-search-btn" class="btn btn-primary" style="width:100%; height:44px; border-radius:10px; display:flex; align-items:center; justify-content:center; gap:8px; font-size:14px;">
          <i class="fa-solid fa-magnifying-glass-plus"></i> 통합 검색
        </button>
      </div>
      
      <div style="margin-bottom:12px; display:flex; gap:8px; align-items:center; flex-wrap:nowrap; display:none !important;">
        <input type="text" id="sidebar-search-input" placeholder="검색..." style="flex:1; min-width:0; max-width:100%; box-sizing:border-box;">
        <button id="search-btn" class="btn" style="padding:0 12px; height:38px; flex-shrink:0;"><i class="fa-solid fa-magnifying-glass"></i></button>
      </div>
      <button class="side-btn active" onclick="window.setFilter('all', this)"><i class="fa-solid fa-house"></i> 전체보기</button>
      <button class="side-btn" onclick="window.setFilter('my', this)"><i class="fa-solid fa-user"></i> 내 사유지</button>
      <button class="side-btn" onclick="window.setFilter('sale', this)"><i class="fa-solid fa-tag"></i> 판매중</button>
      <div style="height:1px; background:var(--border); margin:20px 0;"></div>
      <button class="btn btn-primary" onclick="window.openModal('modal-prop')" style="margin-bottom:10px;"><i class="fa-solid fa-plus"></i> 사유지 등록</button>
      
      <!-- 어드민 메뉴 영역 (숨겨진 상태) -->
      <div id="admin-nav-area" style="display:none;"></div>
      
      <!-- 어드민 활성화 힌트 (투명하게) -->
      <div id="admin-hint" style="font-size:10px; color:transparent; text-align:center; margin-top:5px; user-select:none;">Logo x3</div>
    </div>
    
    <div class="sidebar-bottom">
      <div class="profile-box">
        <img id="nav-head" class="head-img" src="https://via.placeholder.com/45">
        <div class="user-meta">
          <div id="nav-name" class="user-name">Loading...</div>
          <div id="nav-role" class="user-role">User</div>
        </div>
      </div>
      <div style="display:flex; justify-content:space-around; padding-top:10px; margin-top:10px; border-top:1px solid var(--border);">
        <i class="fa-solid fa-gear" onclick="window.openModal('modal-profile-settings')" style="cursor:pointer; font-size:1.2rem; color:#888;" title="설정"></i>
        <i class="fa-solid fa-bell" onclick="window.openModal('modal-notif')" style="cursor:pointer; font-size:1.2rem; color:#888;" title="알림"></i>
        <i class="fa-solid fa-right-from-bracket" onclick="window.doLogout()" style="cursor:pointer; color:var(--danger); font-size:1.2rem;" title="로그아웃"></i>
      </div>
    </div>
  </nav>

  <!-- 모바일 하단바 -->
  <nav class="mobile-nav">
    <button class="m-nav-btn active" onclick="window.setFilter('all', this); window.location.hash='#home'"><i class="fa-solid fa-globe"></i><span>전체</span></button>
    <button class="m-nav-btn" onclick="window.setFilter('my', this); window.location.hash='#home'"><i class="fa-solid fa-user"></i><span>내소유</span></button>
    <button class="m-nav-btn" style="color:var(--primary);" onclick="window.openModal('modal-prop')"><i class="fa-solid fa-circle-plus"></i><span>등록</span></button>
    <button class="m-nav-btn" onclick="window.openModal('modal-profile-settings')"><i class="fa-solid fa-gear"></i><span>설정</span></button>
    <button class="m-nav-btn" style="color:var(--danger);" onclick="window.doLogout()"><i class="fa-solid fa-power-off"></i><span>종료</span></button>
  </nav>
`};

export const initSidebar = async () => {
  window.setFilter = (f, btn) => {
      if(window.location.hash !== '#home') window.location.hash = '#home';
      window.currentFilter = f;
      document.querySelectorAll('.side-btn, .m-nav-btn').forEach(b => b.classList.remove('active'));
      if(btn) btn.classList.add('active');
      // 전체보기 클릭 시 검색 초기화
      if(f === 'all'){
        window.searchQuery = '';
        const si = document.getElementById('sidebar-search-input'); if(si) si.value = '';
      }
      if(window.loadData) window.loadData();
  };

  // 새로고침 버튼 이벤트 설정
  const btnRefresh = document.getElementById('btn-refresh');
  if (btnRefresh) {
    btnRefresh.onclick = () => {
      window.location.reload();
    };
  }

  let isLoggingOut = false;
  const logoutBtn = document.getElementById('logout-btn');
  if(logoutBtn) {
    logoutBtn.onclick = async () => {
      if(isLoggingOut) return; // 이미 로그아웃 진행 중이면 무시
      isLoggingOut = true;
      logoutBtn.disabled = true;
      logoutBtn.style.opacity = '0.5';
      
      const ok = await customConfirm("정말 로그아웃 하시겠습니까?");
      if(!ok) { 
        isLoggingOut = false;
        logoutBtn.disabled = false;
        logoutBtn.style.opacity = '1';
        return;
      }
      
      try {
        updateProgressLog("시스템", "Sign Out & Clear Session...", "info", 50); 
        await signOut(auth); 
        finishLog("시스템", "로그아웃 성공", "success");
        setTimeout(() => window.location.reload(), 500);
      } catch(e) {
        isLoggingOut = false;
        logoutBtn.disabled = false;
        logoutBtn.style.opacity = '1';
        // snyk:ignore:javascript:DOMXSS (Reason: Error message is escaped via escapeHtml())
        showErrorCard('로그아웃', 'ERR', escapeHtml(e.message));
      }
    };
  }

  // ★ 로그아웃 시 멈춤 현상 완벽 해결 - 전역 접근용
  window.doLogout = async () => {
    if(isLoggingOut) return;
    isLoggingOut = true;
    
    const ok = await customConfirm("정말 로그아웃 하시겠습니까?");
    if(!ok) { 
      isLoggingOut = false;
      return;
    }
    
    try {
      // 세션 타이머 정리
      if (window.sessionTimer) {
        clearInterval(window.sessionTimer);
        window.sessionTimer = null;
      }
      
      // 표시 타이머 정리
      if (window.sessionDisplayTimer) {
        clearInterval(window.sessionDisplayTimer);
        window.sessionDisplayTimer = null;
      }
      
      // localStorage 정리
      localStorage.removeItem('sessionStartTime');
      localStorage.removeItem('sessionTimeout');
      localStorage.removeItem('sessionWarningShown');
      
      updateProgressLog("시스템", "Sign Out & Clear Session...", "info", 50); 
      await signOut(auth); 
      finishLog("시스템", "로그아웃 성공", "success");
      setTimeout(() => window.location.reload(), 500);
    } catch(e) {
      isLoggingOut = false;
      showErrorCard('로그아웃', 'ERR', escapeHtml(e.message));
    }
  };

  const user = auth.currentUser;
  if(user) {
    const uuid = user.email.split('@')[0];
    
    // Single Firestore read for all user data (optimization)
    try {
      const snap = await getDoc(doc(db, "users", uuid));
      if(snap.exists()) {
        const userData = snap.data();
        
        // Load profile image with fallback
        if (userData.profileImage) {
          document.getElementById('nav-head').src = userData.profileImage;
        } else {
          document.getElementById('nav-head').src = `https://minotar.net/helm/${uuid}/45.png`;
        }
        
        let username = userData.username;
        
        // UUID 기반 닉네임 실시간 동기화 - Mojang API에서 최신 닉네임 조회
        try {
          const { fetchUUID } = await import('../utils/api.js');
          const freshData = await fetchUUID(uuid);
          if (freshData && freshData.name && freshData.name !== username) {
            // Mojang API에서 새로운 닉네임을 받아옴 - DB 업데이트
            username = freshData.name;
            await updateDoc(doc(db, "users", uuid), { username: freshData.name });
            console.log('[Nickname Sync] Updated from', userData.username, 'to', freshData.name);
          }
        } catch (syncErr) {
          console.warn('[Nickname Sync] Failed to sync with Mojang API:', syncErr);
        }
        
        document.getElementById('nav-name').innerText = username;
        
        // Admin role is determined by server-side Firestore role field only
        
        // 외국 IP 체크
        let isForeignIP = false;
        try {
          const geoRes = await fetch('https://ipinfo.io/json');
          if(geoRes.ok) {
            const geoJson = await geoRes.json();
            isForeignIP = geoJson.country !== 'KR';
          }
        } catch(e) {
          console.warn('GeoIP check failed', e);
        }
        
        // 어드민 체크 및 상태 저장 (server-side role only)
        const isAdmin = (userData.role === 'admin' || userData.role === 'superadmin') && !isForeignIP;
        const isAdminButForeign = (userData.role === 'admin' || userData.role === 'superadmin') && isForeignIP;
        
        if(isAdmin) {
            document.getElementById('nav-role').innerText = 'Admin';
            document.getElementById('nav-role').style.color = 'var(--danger)';
            // 어드민 메뉴는 숨겨진 상태로 유지, 로고 클릭으로 표시
            window.adminMenuEnabled = true;
        } else if (isAdminButForeign) {
            document.getElementById('nav-role').innerText = 'Admin';
            document.getElementById('nav-role').style.color = 'var(--danger)';
            document.getElementById('admin-nav-area').innerHTML = `<div style="color:#ef4444; font-size:12px; margin-top:10px; padding:8px; background:#fef2f2; border-radius:6px; border:1px solid #fecaca;">외국 IP 접속: 어드민 메뉴 접속 제한</div>`;
            document.getElementById('admin-nav-area').style.display = 'block';
        }
      } else {
        // Fallback if user doc doesn't exist
        document.getElementById('nav-head').src = `https://minotar.net/helm/${uuid}/45.png`;
        document.getElementById('nav-name').innerText = "Unknown";
      }
    } catch(e) {
      // Fallback on error
      document.getElementById('nav-head').src = `https://minotar.net/helm/${uuid}/45.png`;
      document.getElementById('nav-name').innerText = "Error";
    }
  }
  
  // 로고 트리플 클릭으로 어드민 메뉴 표시
  let logoClickCount = 0;
  let logoClickTimer = null;
  const logo = document.getElementById('admin-trigger-logo');
  if(logo && window.adminMenuEnabled) {
    logo.onclick = () => {
      logoClickCount++;
      if(logoClickCount === 3) {
        const adminArea = document.getElementById('admin-nav-area');
        if(adminArea) {
          adminArea.style.display = 'block';
          adminArea.innerHTML = `<button class="side-btn" style="color:var(--danger); font-weight:800; margin-top:10px; animation:fadeIn 0.3s;" onclick="window.location.hash='#admin'"><i class="fa-solid fa-lock"></i> 어드민 메뉴</button>`;
          finishLog('시스템', '어드민 메뉴 활성화됨', 'success');
        }
        logoClickCount = 0;
      }
      clearTimeout(logoClickTimer);
      logoClickTimer = setTimeout(() => { logoClickCount = 0; }, 1000);
    };
  }
  
  // 검색 입력 처리: 전역 변수에 저장하고 로드 트리거
  const searchInput = document.getElementById('sidebar-search-input');
  const searchBtn = document.getElementById('search-btn');
  if(searchInput) {
    let tmr = null;
    searchInput.oninput = (ev) => {
      const v = ev.target.value.trim();
      if(tmr) clearTimeout(tmr);
      tmr = setTimeout(() => {
        window.searchQuery = v;
        if(window.loadData) window.loadData();
      }, 200);
    };
    // Enter 키로 검색
    searchInput.onkeydown = (ev) => {
      if(ev.key === 'Enter'){
        window.searchQuery = ev.target.value.trim();
        if(window.loadData) window.loadData();
      }
    };
    // 검색 버튼 클릭
    if(searchBtn) searchBtn.onclick = () => { window.searchQuery = searchInput.value.trim(); if(window.loadData) window.loadData(); };
  }
  
  // 통합 검색 버튼 이벤트
  const integratedSearchBtn = document.getElementById('integrated-search-btn');
  if(integratedSearchBtn) {
    integratedSearchBtn.onclick = () => {
      window.openIntegratedSearchModal();
    };
  }
  
  // 통합 검색 모달 초기화
  initIntegratedSearchModal();
}