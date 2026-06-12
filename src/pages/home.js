import { db } from '../config/firebase.js';
import { collection, getDocs, query, orderBy, doc, updateDoc, addDoc, deleteDoc, Timestamp, getDoc, where } from 'firebase/firestore';
import { updateProgressLog, finishLog, showErrorCard, escapeHtml } from '../utils/logger.js';
import { buildCardHtml } from '../components/card.js';
import { customPrompt, customConfirm } from '../utils/dialog.js';
import { fetchUUID } from '../utils/api.js';
import { renderFooter, initFooter } from '../components/footer.js';
import { renderStatusModal, initStatusModal } from '../utils/statusMonitor.js';
import { renderIntegratedSearchModal } from '../modals/integratedSearchModal.js';
import { checkIntegratedSearchMatch } from '../modals/integratedSearchModal.js';

export const renderHome = () => `
  <div id="home-view">
    <!-- 고정 공지 (모바일 상단/데스크탑 하단) -->
    <div id="global-announcement" style="display:none;"></div>
    
    <!-- 상단 진행 상태 로그 -->
    <div id="progress-log" style="background:var(--card); border-bottom:1px solid var(--border); padding:12px 20px; display:none; align-items:center; gap:12px; position:sticky; top:0; z-index:100;">
      <div id="progress-icon" style="width:24px; height:24px; border-radius:50%; background:#3b82f6; display:flex; align-items:center; justify-content:center; color:white; font-size:12px;">
        <i class="fa-solid fa-spinner fa-spin"></i>
      </div>
      <div style="flex:1;">
        <div id="progress-title" style="font-weight:600; font-size:13px; color:var(--text);">처리 중...</div>
        <div id="progress-desc" style="font-size:11px; color:#64748b; margin-top:2px;">잠시만 기다려주세요</div>
      </div>
      <div id="progress-badge" style="background:#e0e7ff; color:#4338ca; padding:4px 10px; border-radius:20px; font-size:11px; font-weight:600;">SYSTEM</div>
    </div>
    
    
    <!-- 필터 탭 제거됨 -->
    
    <!-- 메인 그리드 -->
    <div id="main-grid" style="display:grid; grid-template-columns:repeat(auto-fill, minmax(300px, 1fr)); gap:20px; padding:0 20px 40px;">
      <!-- 카드들이 여기에 렌더링됩니다 -->
    </div>
    
    <!-- 푸터 -->
    ${renderFooter()}
    
    <!-- 통합 검색 모달 -->
    ${renderIntegratedSearchModal()}
  </div>
`;

export const initHome = async () => {
  // Check if user is banned and restrict functionality
  const checkBannedRestrictions = async () => {
    // ...
  };

  // Apply restrictions if user is banned
  const isBanned = await checkBannedRestrictions();

  // Initialize footer
  await initFooter();

  // Status modal handler (keep for compatibility)
  window.openStatusModal = () => {
    // ...
  };

  // 초기 상태 업데이트
  await initStatusModal();


  window.loadData = async () => {
    const grid = document.getElementById('main-grid');
    if(!grid) return;

    updateProgressLog("데이터", "동기화 중...", "info", 40);

    try {
      const snap = await getDocs(query(collection(db, "properties"), orderBy("createdAt", "desc")));
      grid.innerHTML = '';
      let count = 0;
      
      if(snap.empty) {
        grid.innerHTML = '<p style="grid-column:1/-1;text-align:center;padding:50px;color:#a0aec0;">데이터가 없습니다.</p>';
        finishLog("데이터", "로드 성공", "success");
        return;
      }

      snap.forEach(d => {
        const p = d.data();
        const id = d.id;
        
        // 통합 검색 조건 체크
        if (typeof checkIntegratedSearchMatch === 'function') {
          if (!checkIntegratedSearchMatch(p)) return;
        }
        
        // 필터링
        if(window.currentFilter === 'my' && p.ownerUuid !== window.currentUUID) {
          // 공동소유자 체크
          const isCoOwner = Array.isArray(p.coOwners) && p.coOwners.includes(window.currentUsername);
          if(!isCoOwner) return;
        }
        if(window.currentFilter === 'sale' && !p.forSale) return;
        
        // 검색어 필터링
        if(window.searchQuery) {
          const q = window.searchQuery.toLowerCase();
          const nameMatch = (p.name || '').toLowerCase().includes(q);
          const ownerMatch = (p.ownerName || '').toLowerCase().includes(q);
          const typeMatch = (p.type || '').toLowerCase().includes(q);
          if(!nameMatch && !ownerMatch && !typeMatch) return;
        }

        // 통합 검색 조건 초기화 여부 확인
        const hasIntegratedSearch = window.integratedSearchCriteria && 
          (window.integratedSearchCriteria.name || window.integratedSearchCriteria.owner || 
           window.integratedSearchCriteria.type || window.integratedSearchCriteria.coords);
        
        // 통합 검색 중이면 기존 필터 무시
        if(hasIntegratedSearch) {
          // 통합 검색에서는 필터링 없이 통합 검색 조건만 적용
        }

        grid.innerHTML += buildCardHtml(p, id, window.currentUUID);
        count++;
      });

      if(count === 0) {
        grid.innerHTML = '<p style="grid-column:1/-1;text-align:center;padding:50px;color:#a0aec0;">표시할 데이터가 없습니다.</p>';
      }
      
      finishLog("데이터", `${count}개 로드됨`, "success");
    } catch(e) {
      console.error('loadData error:', e);
      showErrorCard("데이터", "LOAD_ERR", escapeHtml(e.message));
    }
  };

  // 최신 공지를 페이지 스크롤 밖(고정)으로 표시: 모바일은 상단, 데스크탑은 하단
  const renderLatestAnnouncementFixed = async () => {
    // ...
  };

  // 초기 표시
  renderLatestAnnouncementFixed();
  // 화면 크기 바뀌면 재배치
  window.addEventListener('resize', () => { renderLatestAnnouncementFixed(); });

  // 메뉴 토글 및 문서 클릭시 메뉴 닫기
  window.toggleMenu = (id) => {
    const menu = document.getElementById(`menu-${id}`);
    if (!menu) return;
    
    // Close all other open menus first
    document.querySelectorAll('.card-menu-drop').forEach(m => {
      if (m.id !== `menu-${id}`) {
        m.style.display = 'none';
      }
    });
    
    // Toggle current menu
    const isVisible = menu.style.display === 'block';
    menu.style.display = isVisible ? 'none' : 'block';
  };
  
  // Close menus when clicking outside
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.card-menu-btn') && !e.target.closest('.card-menu-drop')) {
      document.querySelectorAll('.card-menu-drop').forEach(m => {
        m.style.display = 'none';
      });
    }
  });

  window.deleteProp = async (id) => {
    const ok = await customConfirm("정말 이 사유지를 삭제하시겠습니까? 복구 불가합니다.");
    if(ok) { 
      await deleteDoc(doc(db, "properties", id)); 
      finishLog("삭제", "완료", "success"); 
      window.loadData(); 
    }
  };

  window.requestTransfer = async (id) => {
    const name = await customPrompt("대표 사유자 위임", "위임할 대상의 닉네임을 입력하세요");
    if(!name) return;
    updateProgressLog("위임", "유저 검색 중...", "info", 50);
    const target = await fetchUUID(name);
    if(!target) return showErrorCard("위임", "USER_NOT_FOUND", "해당 닉네임을 찾을 수 없습니다.");

    await addDoc(collection(db, "notifications"), { targetUuid: target.uuid, title: "대표 사유자 위임 요청", message: "사유지를 양도받으시겠습니까?", propId: id, type: 'transfer' });
    finishLog("위임", "요청 전송 완료", "success");
  };

  // 연장 버튼 이벤트 리스너
  const extendBtn = document.getElementById('session-extend-btn');
  if (extendBtn) {
    extendBtn.onclick = async () => {
      window.sessionStartTime = Date.now();
      window.sessionTimeout = 60 * 60 * 1000; // 다시 60분으로 설정
      window.sessionWarningShown = false;
      // localStorage에도 저장
      localStorage.setItem('sessionStartTime', String(window.sessionStartTime));
      localStorage.setItem('sessionTimeout', String(window.sessionTimeout));
      localStorage.removeItem('sessionWarningShown');
      window.updateSessionDisplay(); // 즉시 표시 업데이트
      finishLog('세션', '연장 완료', 'success');
    };
  }
  // AI 자동분석 및 제재(예: 3일 밴)
  window.reportAI = async (id, ownerUuid) => {
    const key = '';
    const model = 'meta-llama/llama-4-scout-17b-16e-instruct';
    
    if (!key) {
      console.warn('Groq API key not configured');
      return showErrorCard('AI 신고', 'CONFIG_ERR', 'AI 신고 기능이 설정되지 않았습니다. 관리자에게 문의하세요.');
    }
    
    updateProgressLog("AI", "Groq API로 콘텐츠 검사 중...", "secure", 40);

    try {
      const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${key}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model: model,
          messages: [
            {
              role: 'system',
              content: '당신은 콘텐츠 검열 AI입니다. 주어진 내용이 욕설, 비방, 위험한 내용을 포함하고 있으면 정확히 "1"만 출력하고, 그렇지 않으면 정확히 "0"만 출력하세요.'
            },
            {
              role: 'user',
              content: '이 게시물에 욕설, 비방, 또는 위험한 내용이 있나요?'
            }
          ],
          temperature: 0.1,
          max_tokens: 10
        })
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        console.error('Groq API error:', response.status, errorData);
        if (response.status === 401 || response.status === 403) {
          return showErrorCard('AI 신고', 'API_ERR', 'Groq API 인증 실패. API 키를 확인하세요.');
        }
        throw new Error(`Groq API HTTP ${response.status}`);
      }

      const data = await response.json();
      const text = data?.choices?.[0]?.message?.content?.trim() || '';
      
      updateProgressLog('AI', `Groq 응답: ${text}`, 'secure', 70);

      if (text === '1' || text.includes('1')) {
        updateProgressLog('제재', '악성 콘텐츠 감지! 자동 밴 처리...', 'secure', 90);
        await deleteDoc(doc(db, 'properties', id));
        await updateDoc(doc(db, 'users', ownerUuid), { banned: true, banReason: 'AI 악성 콘텐츠 감지 (Groq)' });
        finishLog('신고', '게시물 삭제 및 자동 차단 처리됨', 'success');
        window.loadData();
      } else {
        finishLog('분석', '안전한 게시물 (Groq)', 'success');
      }
    } catch (err) {
      console.error('Groq Analysis error:', err);
      showErrorCard('AI', 'ERR', 'Groq 분석 실패: ' + err.message);
    }
  };

  window.loadData();
};

// Mobile landscape detection and UI adaptation
const setupMobileLandscapeDetection = () => {
  const checkOrientation = () => {
    const isMobile = window.innerWidth <= 768;
    const isLandscape = window.innerWidth > window.innerHeight && isMobile;
    
    // Get main elements that need to be adapted
    const mainGrid = document.getElementById('main-grid');
    const announcement = document.getElementById('global-announcement');
    
    if (isMobile && isLandscape) {
      // Mobile landscape mode: apply special styling
      if (mainGrid) {
        mainGrid.style.gridTemplateColumns = 'repeat(auto-fill, minmax(200px, 1fr))';
        mainGrid.style.gap = '10px';
        mainGrid.style.padding = '10px';
      }
      
      if (announcement) {
        announcement.style.position = 'fixed';
        announcement.style.top = '10px';
        announcement.style.left = '10px';
        announcement.style.right = '10px';
        announcement.style.bottom = 'auto';
        announcement.style.maxWidth = 'calc(100vw - 20px)';
        announcement.style.fontSize = '12px';
      }
      
      // Add landscape class to body for CSS targeting
      document.body.classList.add('mobile-landscape');
    } else {
      // Normal mode: remove special styling
      if (mainGrid) {
        mainGrid.style.gridTemplateColumns = '';
        mainGrid.style.gap = '';
        mainGrid.style.padding = '';
      }
      
      if (announcement) {
        announcement.style.position = '';
        announcement.style.top = '';
        announcement.style.left = '';
        announcement.style.right = '';
        announcement.style.bottom = '';
        announcement.style.maxWidth = '';
        announcement.style.fontSize = '';
      }
      
      // Remove landscape class from body
      document.body.classList.remove('mobile-landscape');
    }
  };
  
  // Check immediately and on orientation change
  checkOrientation();
  
  // Listen for orientation changes
  window.addEventListener('resize', checkOrientation);
  window.addEventListener('orientationchange', checkOrientation);
};

// Initialize mobile landscape detection
setupMobileLandscapeDetection();
