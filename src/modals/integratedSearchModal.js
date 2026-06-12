// 통합 검색 모달 컴포넌트
import { closeModal } from '../utils/dom.js';

export const renderIntegratedSearchModal = () => `
  <div id="modal-integrated-search" class="modal-overlay" style="display:none; background:rgba(0,0,0,0.6); backdrop-filter:blur(5px);">
    <div class="modal" style="max-width:1200px; width:95%; max-height:90vh; background:var(--card); border-radius:20px; box-shadow:0 20px 50px rgba(0,0,0,0.3); display:flex; flex-direction:column;">
      <div class="modal-header">
        <h3><i class="fa-solid fa-magnifying-glass-plus"></i> 통합 검색</h3>
        <button class="btn-close" onclick="window.closeModal('modal-integrated-search')">&times;</button>
      </div>
      
      <div class="modal-body" style="padding:25px; overflow-y:auto; max-height:calc(90vh - 140px);">
        <div style="background:linear-gradient(135deg, #667eea 0%, #764ba2 100%); padding:15px 20px; border-radius:12px; margin-bottom:25px; color:white; display:flex; align-items:center; gap:12px;">
          <i class="fa-solid fa-circle-info" style="font-size:18px;"></i>
          <span style="font-size:14px; font-weight:500;">빈 칸은 해당 조건을 무시합니다. 여러 조건을 동시에 적용할 수 있습니다.</span>
        </div>
        
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:20px;">
          <!-- 이름으로 검색 -->
          <div style="background:#f8fafc; padding:20px; border-radius:12px; border:1px solid #e2e8f0; transition:all 0.2s;" onmouseover="this.style.boxShadow='0 4px 12px rgba(0,0,0,0.08)'; this.style.borderColor='#cbd5e1';" onmouseout="this.style.boxShadow='none'; this.style.borderColor='#e2e8f0';">
            <label style="display:flex; align-items:center; gap:8px; font-weight:700; font-size:14px; margin-bottom:12px; color:#1e293b;">
              <div style="width:32px; height:32px; background:linear-gradient(135deg, #3b82f6, #2563eb); border-radius:8px; display:flex; align-items:center; justify-content:center; color:white;">
                <i class="fa-solid fa-font" style="font-size:14px;"></i>
              </div>
              이름으로 검색
            </label>
            <input type="text" id="search-name" placeholder="사유지 이름을 입력하세요" 
              style="width:100%; padding:12px 16px; border:2px solid #e2e8f0; border-radius:10px; font-size:15px; background:white; transition:all 0.2s; outline:none;" 
              onfocus="this.style.borderColor='#3b82f6'; this.style.boxShadow='0 0 0 3px rgba(59,130,246,0.1)';" 
              onblur="this.style.borderColor='#e2e8f0'; this.style.boxShadow='none';">
          </div>
          
          <!-- 등록자명으로 검색 -->
          <div style="background:#f8fafc; padding:20px; border-radius:12px; border:1px solid #e2e8f0; transition:all 0.2s;" onmouseover="this.style.boxShadow='0 4px 12px rgba(0,0,0,0.08)'; this.style.borderColor='#cbd5e1';" onmouseout="this.style.boxShadow='none'; this.style.borderColor='#e2e8f0';">
            <label style="display:flex; align-items:center; gap:8px; font-weight:700; font-size:14px; margin-bottom:12px; color:#1e293b;">
              <div style="width:32px; height:32px; background:linear-gradient(135deg, #10b981, #059669); border-radius:8px; display:flex; align-items:center; justify-content:center; color:white;">
                <i class="fa-solid fa-user" style="font-size:14px;"></i>
              </div>
              등록자명으로 검색
            </label>
            <input type="text" id="search-owner" placeholder="등록자 닉네임을 입력하세요" 
              style="width:100%; padding:12px 16px; border:2px solid #e2e8f0; border-radius:10px; font-size:15px; background:white; transition:all 0.2s; outline:none;" 
              onfocus="this.style.borderColor='#10b981'; this.style.boxShadow='0 0 0 3px rgba(16,185,129,0.1)';" 
              onblur="this.style.borderColor='#e2e8f0'; this.style.boxShadow='none';">
          </div>
        </div>
        
        <!-- 유형으로 검색 -->
        <div style="margin-top:20px; background:#f8fafc; padding:20px; border-radius:12px; border:1px solid #e2e8f0; transition:all 0.2s;" onmouseover="this.style.boxShadow='0 4px 12px rgba(0,0,0,0.08)'; this.style.borderColor='#cbd5e1';" onmouseout="this.style.boxShadow='none'; this.style.borderColor='#e2e8f0';">
          <label style="display:flex; align-items:center; gap:8px; font-weight:700; font-size:14px; margin-bottom:12px; color:#1e293b;">
            <div style="width:32px; height:32px; background:linear-gradient(135deg, #f59e0b, #d97706); border-radius:8px; display:flex; align-items:center; justify-content:center; color:white;">
              <i class="fa-solid fa-layer-group" style="font-size:14px;"></i>
            </div>
            유형으로 검색
          </label>
          <select id="search-type" 
            style="width:100%; padding:12px 16px; border:2px solid #e2e8f0; border-radius:10px; font-size:15px; background:white; cursor:pointer; transition:all 0.2s; outline:none;"
            onfocus="this.style.borderColor='#f59e0b'; this.style.boxShadow='0 0 0 3px rgba(245,158,11,0.1)';" 
            onblur="this.style.borderColor='#e2e8f0'; this.style.boxShadow='none';">
            <option value="">-- 유형 선택 (전체) --</option>
            <option value="residential">🏠 주거지 (Residential)</option>
            <option value="commercial">🏪 상업지 (Commercial)</option>
            <option value="industrial">🏭 공업지 (Industrial)</option>
            <option value="agricultural">🌾 농업지 (Agricultural)</option>
            <option value="special">⭐ 특수지 (Special)</option>
            <option value="other">📦 기타 (Other)</option>
          </select>
        </div>
        
        <!-- 좌표로 검색 (한 곳만) -->
        <div style="margin-top:20px; background:linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%); padding:25px; border-radius:16px; border:2px solid #e2e8f0; position:relative; overflow:hidden;">
          <div style="position:absolute; top:0; left:0; right:0; height:4px; background:linear-gradient(90deg, #ef4444, #f97316, #eab308);"></div>
          <label style="display:flex; align-items:center; gap:10px; font-weight:700; font-size:15px; margin-bottom:20px; color:#1e293b;">
            <div style="width:36px; height:36px; background:linear-gradient(135deg, #ef4444, #dc2626); border-radius:10px; display:flex; align-items:center; justify-content:center; color:white; box-shadow:0 4px 12px rgba(239,68,68,0.3);">
              <i class="fa-solid fa-location-dot" style="font-size:16px;"></i>
            </div>
            <span>좌표로 검색 <span style="font-size:13px; color:#64748b; font-weight:500;">(반경 500m)</span></span>
          </label>
          <div style="display:grid; grid-template-columns:repeat(3, 1fr); gap:15px;">
            <div style="background:white; padding:15px; border-radius:12px; border:2px solid #e2e8f0; transition:all 0.2s;" onmouseover="this.style.borderColor='#ef4444'; this.style.transform='translateY(-2px)'; this.style.boxShadow='0 4px 12px rgba(0,0,0,0.08)';" onmouseout="this.style.borderColor='#e2e8f0'; this.style.transform='none'; this.style.boxShadow='none';">
              <label style="font-size:12px; color:#64748b; margin-bottom:8px; display:block; font-weight:600;">X 좌표</label>
              <input type="number" id="search-coord-x" placeholder="예: 100" 
                style="width:100%; padding:12px; border:2px solid #e2e8f0; border-radius:8px; font-size:16px; text-align:center; font-weight:600; color:#1e293b; background:#fafafa; transition:all 0.2s; outline:none;" 
                onfocus="this.style.borderColor='#ef4444'; this.style.background='white';" 
                onblur="this.style.borderColor='#e2e8f0'; this.style.background='#fafafa';">
            </div>
            <div style="background:white; padding:15px; border-radius:12px; border:2px solid #e2e8f0; transition:all 0.2s;" onmouseover="this.style.borderColor='#10b981'; this.style.transform='translateY(-2px)'; this.style.boxShadow='0 4px 12px rgba(0,0,0,0.08)';" onmouseout="this.style.borderColor='#e2e8f0'; this.style.transform='none'; this.style.boxShadow='none';">
              <label style="font-size:12px; color:#64748b; margin-bottom:8px; display:block; font-weight:600;">Y 좌표</label>
              <input type="number" id="search-coord-y" placeholder="예: 200" 
                style="width:100%; padding:12px; border:2px solid #e2e8f0; border-radius:8px; font-size:16px; text-align:center; font-weight:600; color:#1e293b; background:#fafafa; transition:all 0.2s; outline:none;" 
                onfocus="this.style.borderColor='#10b981'; this.style.background='white';" 
                onblur="this.style.borderColor='#e2e8f0'; this.style.background='#fafafa';">
            </div>
            <div style="background:white; padding:15px; border-radius:12px; border:2px solid #e2e8f0; transition:all 0.2s;" onmouseover="this.style.borderColor='#3b82f6'; this.style.transform='translateY(-2px)'; this.style.boxShadow='0 4px 12px rgba(0,0,0,0.08)';" onmouseout="this.style.borderColor='#e2e8f0'; this.style.transform='none'; this.style.boxShadow='none';">
              <label style="font-size:12px; color:#64748b; margin-bottom:8px; display:block; font-weight:600;">Z 좌표</label>
              <input type="number" id="search-coord-z" placeholder="예: 64" 
                style="width:100%; padding:12px; border:2px solid #e2e8f0; border-radius:8px; font-size:16px; text-align:center; font-weight:600; color:#1e293b; background:#fafafa; transition:all 0.2s; outline:none;" 
                onfocus="this.style.borderColor='#3b82f6'; this.style.background='white';" 
                onblur="this.style.borderColor='#e2e8f0'; this.style.background='#fafafa';">
            </div>
          </div>
          <p style="font-size:13px; color:#64748b; margin-top:15px; display:flex; align-items:center; gap:8px; background:white; padding:12px 15px; border-radius:8px; border:1px solid #e2e8f0;">
            <i class="fa-solid fa-circle-exclamation" style="color:#f59e0b;"></i> 
            좌표는 한 곳만 지정할 수 있습니다. 비어있으면 좌표 조건을 무시합니다.
          </p>
        </div>
        
        <!-- 검색 결과 미리보기 -->
        <div id="search-preview" style="margin-top:25px; padding:18px 22px; background:linear-gradient(135deg, #dbeafe 0%, #bfdbfe 100%); border-radius:12px; font-size:14px; color:#1e40af; border:2px solid #3b82f6; display:none; display:flex; align-items:center; gap:12px; font-weight:600;">
          <div style="width:36px; height:36px; background:#3b82f6; border-radius:50%; display:flex; align-items:center; justify-content:center; color:white; flex-shrink:0;">
            <i class="fa-solid fa-list-check" style="font-size:16px;"></i>
          </div>
          <span id="search-preview-text" style="flex:1;">검색 조건을 입력하세요</span>
          <span style="background:#3b82f6; color:white; padding:4px 12px; border-radius:20px; font-size:12px; font-weight:700;">PREVIEW</span>
        </div>
      </div>
      
      <div class="modal-footer" style="display:flex; gap:10px; justify-content:flex-end;">
        <button class="btn btn-text" onclick="window.resetIntegratedSearch()">
          <i class="fa-solid fa-rotate-left"></i> 초기화
        </button>
        <button class="btn" onclick="window.closeModal('modal-integrated-search')">취소</button>
        <button class="btn btn-primary" onclick="window.executeIntegratedSearch()">
          <i class="fa-solid fa-magnifying-glass"></i> 통합 검색하기
        </button>
      </div>
    </div>
  </div>
`;

// 통합 검색 모달 초기화
export const initIntegratedSearchModal = () => {
  // closeModal을 window 객체에 연결 (HTML onclick에서 사용)
  window.closeModal = closeModal;
  
  // 검색 조건 객체
  window.integratedSearchCriteria = {
    name: '',
    owner: '',
    type: '',
    coords: { x: null, y: null, z: null }
  };
  
  // 모달 열기
  window.openIntegratedSearchModal = () => {
    const modal = document.getElementById('modal-integrated-search');
    if (modal) {
      modal.classList.remove('hidden');
      modal.style.display = 'flex';
      updateSearchPreview();
    }
  };
  
  // 검색 조건 업데이트 및 미리보기
  const updateSearchPreview = () => {
    const name = document.getElementById('search-name')?.value?.trim() || '';
    const owner = document.getElementById('search-owner')?.value?.trim() || '';
    const type = document.getElementById('search-type')?.value || '';
    const coordX = document.getElementById('search-coord-x')?.value || '';
    const coordY = document.getElementById('search-coord-y')?.value || '';
    const coordZ = document.getElementById('search-coord-z')?.value || '';
    
    const conditions = [];
    if (name) conditions.push(`이름: "${name}"`);
    if (owner) conditions.push(`등록자: "${owner}"`);
    if (type) {
      const typeLabels = {
        'residential': '주거지',
        'commercial': '상업지',
        'industrial': '공업지',
        'agricultural': '농업지',
        'special': '특수지',
        'other': '기타'
      };
      conditions.push(`유형: ${typeLabels[type] || type}`);
    }
    if (coordX && coordY && coordZ) {
      conditions.push(`좌표: (${coordX}, ${coordY}, ${coordZ}) 반경 500m`);
    }
    
    const previewDiv = document.getElementById('search-preview');
    const previewText = document.getElementById('search-preview-text');
    
    if (conditions.length > 0) {
      previewDiv.style.display = 'block';
      previewText.textContent = conditions.join(' + ');
    } else {
      previewDiv.style.display = 'block';
      previewText.textContent = '모든 조건 (전체 검색)';
    }
  };
  
  // 입력 필드 변경 시 미리보기 업데이트
  ['search-name', 'search-owner', 'search-type', 'search-coord-x', 'search-coord-y', 'search-coord-z'].forEach(id => {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener('input', updateSearchPreview);
      el.addEventListener('change', updateSearchPreview);
    }
  });
  
  // 검색 초기화
  window.resetIntegratedSearch = () => {
    document.getElementById('search-name').value = '';
    document.getElementById('search-owner').value = '';
    document.getElementById('search-type').value = '';
    document.getElementById('search-coord-x').value = '';
    document.getElementById('search-coord-y').value = '';
    document.getElementById('search-coord-z').value = '';
    updateSearchPreview();
  };
  
  // 통합 검색 실행
  window.executeIntegratedSearch = () => {
    const name = document.getElementById('search-name')?.value?.trim() || '';
    const owner = document.getElementById('search-owner')?.value?.trim() || '';
    const type = document.getElementById('search-type')?.value || '';
    const coordX = parseFloat(document.getElementById('search-coord-x')?.value) || null;
    const coordY = parseFloat(document.getElementById('search-coord-y')?.value) || null;
    const coordZ = parseFloat(document.getElementById('search-coord-z')?.value) || null;
    
    // 검색 조건 저장 (빈 값은 무시됨)
    window.integratedSearchCriteria = {
      name: name || null,
      owner: owner || null,
      type: type || null,
      coords: (coordX !== null && coordY !== null && coordZ !== null) 
        ? { x: coordX, y: coordY, z: coordZ, radius: 500 }
        : null
    };
    
    // 활성화된 검색 조건 개수 확인
    const activeConditions = Object.entries(window.integratedSearchCriteria)
      .filter(([key, value]) => value !== null).length;
    
    // 모달 닫기
    window.closeModal('modal-integrated-search');
    
    // 검색 실행
    if (window.loadData) {
      window.loadData();
    }
    
    // 검색 결과 로그
    if (activeConditions > 0) {
      console.log(`[통합검색] ${activeConditions}개 조건으로 검색 실행:`, window.integratedSearchCriteria);
    } else {
      console.log('[통합검색] 모든 조건 초기화 (전체 검색)');
    }
  };
  
  // Enter 키로 검색 실행
  ['search-name', 'search-owner'].forEach(id => {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          window.executeIntegratedSearch();
        }
      });
    }
  });
};

// 검색 조건 체크 함수 (home.js에서 사용)
export const checkIntegratedSearchMatch = (property) => {
  const criteria = window.integratedSearchCriteria;
  
  // 통합 검색이 활성화되지 않았으면 (모두 null이면) true 반환
  if (!criteria || 
      (!criteria.name && !criteria.owner && !criteria.type && !criteria.coords)) {
    return true;
  }
  
  // 이름 검색
  if (criteria.name) {
    const propertyName = (property.name || '').toLowerCase();
    const searchName = criteria.name.toLowerCase();
    if (!propertyName.includes(searchName)) {
      return false;
    }
  }
  
  // 등록자명 검색
  if (criteria.owner) {
    const ownerName = (property.ownerName || '').toLowerCase();
    const searchOwner = criteria.owner.toLowerCase();
    if (!ownerName.includes(searchOwner)) {
      return false;
    }
  }
  
  // 유형 검색
  if (criteria.type) {
    if (property.type !== criteria.type) {
      return false;
    }
  }
  
  // 좌표 검색 (반경 내)
  if (criteria.coords && criteria.coords.x !== null) {
    const propCoords = property.coords;
    // coords는 {sx, sy, sz, ex, ey, ez} 형태로 저장됨
    if (!propCoords || typeof propCoords.sx !== 'number' || typeof propCoords.ex !== 'number') {
      return false;
    }
    
    // 검색 좌표가 사유지 영역 내에 있는지 확인
    const searchX = criteria.coords.x;
    const searchY = criteria.coords.y;
    const searchZ = criteria.coords.z;
    
    // 영역 범위 계산 (시작/종료 좌표의 min/max)
    const minX = Math.min(propCoords.sx, propCoords.ex);
    const maxX = Math.max(propCoords.sx, propCoords.ex);
    const minY = Math.min(propCoords.sy, propCoords.ey);
    const maxY = Math.max(propCoords.sy, propCoords.ey);
    const minZ = Math.min(propCoords.sz, propCoords.ez);
    const maxZ = Math.max(propCoords.sz, propCoords.ez);
    
    // 검색 좌표가 영역 내에 있는지 확인 (반경 500m 내)
    const radius = criteria.coords.radius || 500;
    
    // XZ 평면에서의 거리 계산 (2D 거리)
    let dx = 0;
    if (searchX < minX) dx = minX - searchX;
    else if (searchX > maxX) dx = searchX - maxX;
    
    let dz = 0;
    if (searchZ < minZ) dz = minZ - searchZ;
    else if (searchZ > maxZ) dz = searchZ - maxZ;
    
    const distance2D = Math.sqrt(dx * dx + dz * dz);
    
    // Y 높이 차이 계산
    let dy = 0;
    if (searchY < minY) dy = minY - searchY;
    else if (searchY > maxY) dy = searchY - maxY;
    
    // 반경 500m 내, 높이 차이 100m 이내
    if (distance2D > radius || dy > 100) {
      return false;
    }
  }
  
  return true;
};

// 검색 조건 초기화
export const resetIntegratedSearchCriteria = () => {
  window.integratedSearchCriteria = {
    name: null,
    owner: null,
    type: null,
    coords: null
  };
};

export default {
  renderIntegratedSearchModal,
  initIntegratedSearchModal,
  checkIntegratedSearchMatch,
  resetIntegratedSearchCriteria
};
