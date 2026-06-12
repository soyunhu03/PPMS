import { db } from '../config/firebase.js';
import { doc, getDoc } from 'firebase/firestore';

// 시스템 상태 레벨 정의
export const STATUS_LEVELS = {
  NORMAL: { level: 0, color: '#22c55e', text: '정상', bgColor: 'rgba(34, 197, 94, 0.1)', borderColor: '#22c55e' },
  INFO: { level: 1, color: '#3b82f6', text: '정보', bgColor: 'rgba(59, 130, 246, 0.1)', borderColor: '#3b82f6' },
  WARNING: { level: 2, color: '#eab308', text: '주의', bgColor: 'rgba(234, 179, 8, 0.1)', borderColor: '#eab308' },
  CAUTION: { level: 3, color: '#f97316', text: '경고', bgColor: 'rgba(249, 115, 22, 0.1)', borderColor: '#f97316' },
  ERROR: { level: 4, color: '#ef4444', text: '위험', bgColor: 'rgba(239, 68, 68, 0.1)', borderColor: '#ef4444' },
  CRITICAL: { level: 5, color: '#1f2937', text: '서비스 불가', bgColor: 'rgba(31, 41, 55, 0.9)', borderColor: '#1f2937', textColor: '#ffffff' }
};

// 모든 API 및 오픈소스 라이브러리 목록
export const API_AND_LIBRARIES = {
  // 사용 중인 API들
  apis: [
    { name: 'Firebase Auth', url: 'https://firebase.google.com/', desc: '사용자 인증' },
    { name: 'Firebase Firestore', url: 'https://firebase.google.com/', desc: '데이터베이스' },
    { name: 'Firebase Storage', url: 'https://firebase.google.com/', desc: '파일 스토리지' },
    { name: 'Google Gemini AI', url: 'https://ai.google.dev/', desc: 'AI 자동 분석' },
    { name: 'ImgBB', url: 'https://imgbb.com/', desc: '이미지 호스팅' },
    { name: 'Minotar', url: 'https://minotar.net/', desc: '마인크래프트 스킨/헤드' },
    { name: 'Mojang API', url: 'https://wiki.vg/Mojang_API', desc: 'UUID 조회' },
    { name: 'reCAPTCHA v2/v3', url: 'https://www.google.com/recaptcha', desc: '보안 인증' }
  ],
  // 오픈소스 라이브러리들
  libraries: [
    { name: 'Vite', url: 'https://vitejs.dev/', desc: '빌드 도구', version: '^7.3.1' },
    { name: 'Firebase SDK', url: 'https://firebase.google.com/', desc: 'Firebase 통합', version: '^12.9.0' },
    { name: 'Cropper.js', url: 'https://github.com/fengyuanchen/cropperjs', desc: '이미지 편집', version: '^2.1.0' },
    { name: 'Crypto-JS', url: 'https://github.com/brix/crypto-js', desc: '암호화', version: '^4.2.0' },
    { name: 'ES-Hangul', url: 'https://github.com/toss/es-hangul', desc: '한글 초성 검색', version: '^2.3.8' },
    { name: 'Pako', url: 'https://github.com/nodeca/pako', desc: '압축 라이브러리', version: '^2.1.0' },
    { name: 'ExcelJS', url: 'https://github.com/exceljs/exceljs', desc: '엑셀 파일 처리', version: '^4.4.0' },
    { name: 'Tailwind CSS', url: 'https://tailwindcss.com/', desc: 'CSS 프레임워크', version: '^4.2.1' }
  ]
};

// 시스템 상태 체크 함수
export const checkSystemStatus = async () => {
  const status = {
    firebase: { status: 'unknown', latency: null, error: null },
    npm: { status: 'unknown', error: null },
    apis: {},
    overall: STATUS_LEVELS.NORMAL,
    timestamp: new Date().toISOString()
  };

  // 1. Firebase 상태 체크
  try {
    const start = performance.now();
    const testDoc = doc(db, '_health', 'status');
    await getDoc(testDoc);
    status.firebase.latency = Math.round(performance.now() - start);
    status.firebase.status = status.firebase.latency < 1000 ? 'healthy' : 'slow';
  } catch (e) {
    status.firebase.status = 'error';
    status.firebase.error = e.message;
    status.overall = STATUS_LEVELS.ERROR;
  }

  // 2. 외부 API 상태 체크
  const apiChecks = [
    { name: 'Gemini AI', url: 'https://generativelanguage.googleapis.com/v1beta/models', type: 'gemini' },
    { name: 'ImgBB', url: 'https://api.imgbb.com/', type: 'imgbb', method: 'HEAD' },
    { name: 'Minotar', url: 'https://minotar.net/', type: 'minotar', method: 'HEAD' }
  ];

  for (const api of apiChecks) {
    try {
      const start = performance.now();
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      
      await fetch(api.url, { 
        method: api.method || 'GET',
        signal: controller.signal,
        mode: 'no-cors'
      });
      
      clearTimeout(timeout);
      status.apis[api.type] = {
        status: 'healthy',
        latency: Math.round(performance.now() - start)
      };
    } catch (e) {
      status.apis[api.type] = {
        status: 'error',
        error: e.name === 'AbortError' ? 'timeout' : e.message
      };
      // API 하나라도 문제 있으면 overall 레벨 상승
      if (status.overall.level < STATUS_LEVELS.WARNING.level) {
        status.overall = STATUS_LEVELS.WARNING;
      }
    }
  }

  // 3. 관리자 서비스 상태 체크 (Firestore에서 siteStatus 문서 확인)
  try {
    const siteStatusDoc = await getDoc(doc(db, '_system', 'siteStatus'));
    if (siteStatusDoc.exists()) {
      const siteData = siteStatusDoc.data();
      status.maintenance = siteData.maintenance || false;
      status.maintenanceMessage = siteData.message || '사이트가 정검 중 입니다';
      
      // 정검 중이면 critical 상태
      if (status.maintenance) {
        status.overall = STATUS_LEVELS.CRITICAL;
      }
    }
  } catch (e) {
    // _system 컬렉션이 없을 수 있음 - 무시
  }

  return status;
};

// 상태 UI 렌더링
export const renderStatusIndicator = (status) => {
  const level = status?.overall || STATUS_LEVELS.NORMAL;
  
  return `
    <div style="display:inline-flex; align-items:center; gap:6px; padding:4px 10px; border-radius:20px; background:${level.bgColor}; border:1px solid ${level.borderColor};">
      <span style="width:8px; height:8px; border-radius:50%; background:${level.color}; animation:pulse 2s infinite;"></span>
      <span style="font-size:11px; color:${level.textColor || level.color}; font-weight:600;">${level.text}</span>
    </div>
    <style>
      @keyframes pulse {
        0%, 100% { opacity: 1; }
        50% { opacity: 0.5; }
      }
    </style>
  `;
};

// 상세 상태 모달 렌더링
export const renderStatusModal = () => `
  <div id="status-modal" style="display:none; position:fixed; inset:0; background:rgba(0,0,0,0.6); z-index:10001; justify-content:center; align-items:center; backdrop-filter:blur(4px);">
    <div style="background:var(--bg, white); padding:0; border-radius:16px; width:92%; max-width:600px; max-height:85vh; overflow-y:auto; box-shadow:0 25px 80px rgba(0,0,0,0.4);">
      <div style="background:linear-gradient(135deg, #667eea 0%, #764ba2 100%); padding:20px; color:white;">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <h3 style="margin:0; font-size:1.3rem; font-weight:800;"><i class="fa-solid fa-heart-pulse" style="margin-right:10px;"></i>시스템 상태</h3>
          <button onclick="document.getElementById('status-modal').style.display='none'" style="background:rgba(255,255,255,0.2); border:none; border-radius:50%; width:36px; height:36px; cursor:pointer; color:white; font-size:1.2rem;">×</button>
        </div>
        <p style="margin:10px 0 0 0; font-size:0.9rem; opacity:0.9;">실시간 서비스 상태 모니터링</p>
      </div>
      
      <div style="padding:20px;">
        <!-- 전체 상태 -->
        <div id="status-overall" style="padding:15px; border-radius:12px; margin-bottom:20px; text-align:center;">
          <div style="font-size:2rem; margin-bottom:8px;">●</div>
          <div style="font-weight:700; font-size:1.1rem;">상태 확인 중...</div>
        </div>
        
        <!-- Firebase 상태 -->
        <div style="background:var(--bg); border-radius:12px; border:1px solid var(--border); overflow:hidden; margin-bottom:15px;">
          <div style="padding:12px 15px; border-bottom:1px solid var(--border); background:rgba(102,126,234,0.05);">
            <h4 style="margin:0; font-size:0.95rem; font-weight:700; color:#667eea;">
              <i class="fa-solid fa-database" style="margin-right:8px;"></i>Firebase 상태
            </h4>
          </div>
          <div id="status-firebase" style="padding:15px;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
              <span>연결 상태</span>
              <span id="firebase-connection">확인 중...</span>
            </div>
            <div style="display:flex; justify-content:space-between; align-items:center;">
              <span>응답 시간</span>
              <span id="firebase-latency">-</span>
            </div>
          </div>
        </div>
        
        <!-- 응답 시간 꺾은선 그래프 -->
        <div style="background:var(--bg); border-radius:12px; border:1px solid var(--border); overflow:hidden; margin-bottom:15px;">
          <div style="padding:12px 15px; border-bottom:1px solid var(--border); background:rgba(34,197,94,0.05);">
            <h4 style="margin:0; font-size:0.95rem; font-weight:700; color:#22c55e;">
              <i class="fa-solid fa-chart-line" style="margin-right:8px;"></i>응답 시간 추이 (10초 단위)
            </h4>
          </div>
          <div style="padding:15px;">
            <div id="status-response-graph" style="width:100%; height:120px; background:linear-gradient(180deg, #f8fafc 0%, #f1f5f9 100%); border-radius:8px; border:1px solid #e2e8f0;">
              <div style="display:flex; align-items:center; justify-content:center; height:100%; color:#94a3b8; font-size:12px;">
                그래프 로딩 중...
              </div>
            </div>
          </div>
        </div>
        
        <!-- API 상태 -->
        <div style="background:var(--bg); border-radius:12px; border:1px solid var(--border); overflow:hidden; margin-bottom:15px;">
          <div style="padding:12px 15px; border-bottom:1px solid var(--border); background:rgba(106,27,154,0.05);">
            <h4 style="margin:0; font-size:0.95rem; font-weight:700; color:#6a1b9a;">
              <i class="fa-solid fa-plug" style="margin-right:8px;"></i>외부 API 상태
            </h4>
          </div>
          <div id="status-apis" style="padding:15px;">
            <!-- 동적으로 채워짐 -->
          </div>
        </div>
        
        <!-- 사용 중인 오픈소스 -->
        <div style="background:var(--bg); border-radius:12px; border:1px solid var(--border); overflow:hidden; margin-bottom:15px;">
          <div style="padding:12px 15px; border-bottom:1px solid var(--border); background:rgba(33,150,243,0.05);">
            <h4 style="margin:0; font-size:0.95rem; font-weight:700; color:#2196F3;">
              <i class="fa-solid fa-code" style="margin-right:8px;"></i>오픈소스 라이브러리
            </h4>
          </div>
          <div style="padding:15px; max-height:200px; overflow-y:auto;">
            ${API_AND_LIBRARIES.libraries.map(lib => `
              <div style="display:flex; justify-content:space-between; align-items:center; padding:6px 0; border-bottom:1px solid var(--border);">
                <a href="${lib.url}" target="_blank" style="color:var(--text); text-decoration:none; font-size:0.85rem; font-weight:600;">${lib.name}</a>
                <span style="font-size:0.75rem; color:#888;">${lib.desc}</span>
              </div>
            `).join('')}
          </div>
        </div>
        
        <div style="text-align:center; font-size:0.75rem; color:#888; margin-top:15px;">
          마지막 업데이트: <span id="status-timestamp">-</span>
        </div>
      </div>
    </div>
  </div>
`;

// 상태 모달 초기화 및 업데이트
let responseTimeHistory = []; // 응답 시간 기록
const MAX_HISTORY = 30; // 최대 30개 기록

export const initStatusModal = async () => {
  const updateStatus = async () => {
    const startTime = performance.now();
    const status = await checkSystemStatus();
    const responseTime = Math.round(performance.now() - startTime);
    
    // 응답 시간 기록 추가
    responseTimeHistory.push({
      time: new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      latency: responseTime,
      timestamp: Date.now()
    });
    if (responseTimeHistory.length > MAX_HISTORY) {
      responseTimeHistory.shift();
    }
    
    // 전체 상태 업데이트
    const overallEl = document.getElementById('status-overall');
    if (overallEl) {
      const level = status.overall;
      overallEl.style.background = level.bgColor;
      overallEl.style.border = `1px solid ${level.borderColor}`;
      overallEl.innerHTML = `
        <div style="font-size:2rem; margin-bottom:8px; color:${level.color};">●</div>
        <div style="font-weight:700; font-size:1.1rem; color:${level.textColor || level.color};">${level.text}</div>
        ${status.maintenance ? `<div style="font-size:0.85rem; color:${level.textColor || '#666'}; margin-top:8px;">${status.maintenanceMessage}</div>` : ''}
      `;
    }
    
    // Firebase 상태 업데이트
    const firebaseConn = document.getElementById('firebase-connection');
    const firebaseLatency = document.getElementById('firebase-latency');
    if (firebaseConn) {
      const isHealthy = status.firebase.status === 'healthy';
      firebaseConn.innerHTML = isHealthy 
        ? '<span style="color:#22c55e;">● 정상</span>' 
        : '<span style="color:#ef4444;">● 오류</span>';
    }
    if (firebaseLatency) {
      firebaseLatency.textContent = status.firebase.latency ? `${status.firebase.latency}ms` : '-';
    }
    
    // API 상태 업데이트
    const apisEl = document.getElementById('status-apis');
    if (apisEl) {
      apisEl.innerHTML = Object.entries(status.apis).map(([name, data]) => {
        const isHealthy = data.status === 'healthy';
        return `
          <div style="display:flex; justify-content:space-between; align-items:center; padding:6px 0; border-bottom:1px solid var(--border);">
            <span style="font-size:0.85rem; text-transform:capitalize;">${name}</span>
            <span style="font-size:0.8rem;">
              ${isHealthy 
                ? `<span style="color:#22c55e;">● ${data.latency}ms</span>` 
                : `<span style="color:#ef4444;">● 오류</span>`}
            </span>
          </div>
        `;
      }).join('');
    }
    
    // 응답 시간 꺾은선 그래프 업데이트
    const graphEl = document.getElementById('status-response-graph');
    if (graphEl && responseTimeHistory.length > 0) {
      const maxLatency = Math.max(...responseTimeHistory.map(h => h.latency), 100);
      const width = graphEl.clientWidth || 300;
      const height = 100;
      const padding = 20;
      
      const points = responseTimeHistory.map((h, i) => {
        const x = padding + (i / (responseTimeHistory.length - 1 || 1)) * (width - padding * 2);
        const y = height - padding - (h.latency / maxLatency) * (height - padding * 2);
        return `${x},${y}`;
      }).join(' ');
      
      const avgLatency = Math.round(responseTimeHistory.reduce((a, b) => a + b.latency, 0) / responseTimeHistory.length);
      
      graphEl.innerHTML = `
        <svg width="100%" height="${height}" style="overflow:visible;">
          <!-- Grid lines -->
          <line x1="${padding}" y1="${padding}" x2="${width-padding}" y2="${padding}" stroke="#eee" stroke-dasharray="4"/>
          <line x1="${padding}" y1="${height/2}" x2="${width-padding}" y2="${height/2}" stroke="#eee" stroke-dasharray="4"/>
          <line x1="${padding}" y1="${height-padding}" x2="${width-padding}" y2="${height-padding}" stroke="#eee"/>
          
          <!-- Area under the line -->
          <polygon fill="rgba(102,126,234,0.1)" points="${padding},${height-padding} ${points} ${width-padding},${height-padding}"/>
          
          <!-- Line -->
          <polyline fill="none" stroke="#667eea" stroke-width="2" points="${points}"/>
          
          <!-- Data points -->
          ${responseTimeHistory.map((h, i) => {
            const x = padding + (i / (responseTimeHistory.length - 1 || 1)) * (width - padding * 2);
            const y = height - padding - (h.latency / maxLatency) * (height - padding * 2);
            const color = h.latency < 100 ? '#22c55e' : h.latency < 300 ? '#eab308' : '#ef4444';
            return `<circle cx="${x}" cy="${y}" r="3" fill="${color}"/>`;
          }).join('')}
          
          <!-- Labels -->
          <text x="${padding}" y="${padding-5}" font-size="10" fill="#888">${maxLatency}ms</text>
          <text x="${padding}" y="${height-padding+15}" font-size="10" fill="#888">0ms</text>
          <text x="${width/2}" y="${height+20}" font-size="11" fill="#667eea" text-anchor="middle">평균: ${avgLatency}ms | 현재: ${responseTime}ms</text>
        </svg>
      `;
    }
    
    // 타임스탬프 업데이트
    const timestampEl = document.getElementById('status-timestamp');
    if (timestampEl) {
      timestampEl.textContent = new Date().toLocaleString('ko-KR');
    }
    
    return status;
  };
  
  // 초기 업데이트
  await updateStatus();
  
  // 10초마다 자동 업데이트 (더 빈번하게)
  setInterval(updateStatus, 10000);
  
  return { updateStatus };
};

// 정검 중 화면 렌더링
export const renderMaintenancePage = (message = '사이트가 정검 중 입니다') => `
  <div style="position:fixed; inset:0; background:linear-gradient(135deg, #1a1a2e 0%, #16213e 100%); display:flex; flex-direction:column; align-items:center; justify-content:center; z-index:99999; color:white;">
    <div style="text-align:center; padding:40px;">
      <div style="font-size:4rem; margin-bottom:20px;">🔧</div>
      <h1 style="font-size:2rem; font-weight:800; margin-bottom:15px; text-shadow:0 4px 20px rgba(0,0,0,0.3);">${message}</h1>
      <p style="font-size:1rem; opacity:0.8; margin-bottom:30px;">서비스 개선을 위해 잠시 서비스를 중단합니다.</p>
      <div style="background:rgba(255,255,255,0.1); padding:20px 30px; border-radius:12px; backdrop-filter:blur(10px);">
        <p style="margin:0; font-size:0.9rem; opacity:0.9;">예상 복구 시간: <strong>잠시 후</strong></p>
      </div>
      <button onclick="location.reload()" style="margin-top:30px; padding:12px 30px; background:linear-gradient(135deg, #667eea 0%, #764ba2 100%); border:none; border-radius:8px; color:white; font-weight:700; cursor:pointer; font-size:1rem;">
        <i class="fa-solid fa-rotate" style="margin-right:8px;"></i>새로고침
      </button>
    </div>
  </div>
`;

// IP 국가 체크 (한국 IP 보장)
export const checkIPCountry = async () => {
  try {
    // 여러 IP 체크 서비스를 사용하여 정확도 향상
    const services = [
      'https://ipapi.co/json/',
      'https://ip-api.com/json/?fields=status,country,countryCode',
      'https://api.ipify.org?format=json'
    ];
    
    for (const service of services) {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 3000);
        
        const res = await fetch(service, { 
          signal: controller.signal,
          headers: { 'Accept': 'application/json' }
        });
        clearTimeout(timeout);
        
        if (res.ok) {
          const data = await res.json();
          // 다양한 응답 형식 처리
          const country = data.country || data.country_name || data.countryCode;
          const isKorea = country && (
            country === 'KR' || 
            country === 'Korea' || 
            country === 'South Korea' ||
            country === 'Republic of Korea' ||
            country === '한국' ||
            country === '대한민국'
          );
          
          return {
            country: country || 'Unknown',
            isKorea,
            ip: data.ip || data.query || 'Unknown',
            source: service
          };
        }
      } catch (e) {
        continue; // 다음 서비스 시도
      }
    }
    
    return { country: 'Unknown', isKorea: false, ip: 'Unknown', source: 'none' };
  } catch (e) {
    return { country: 'Error', isKorea: false, ip: 'Unknown', source: 'error', error: e.message };
  }
};

// 관리자 서비스 상태 관리 함수
export const setMaintenanceMode = async (enabled, message = '사이트가 정검 중 입니다') => {
  try {
    const { updateDoc, doc, setDoc } = await import('firebase/firestore');
    await setDoc(doc(db, '_system', 'siteStatus'), {
      maintenance: enabled,
      message: message,
      updatedAt: new Date().toISOString(),
      updatedBy: window.currentUUID || 'system'
    });
    return true;
  } catch (e) {
    console.error('Failed to set maintenance mode:', e);
    return false;
  }
};

export default {
  STATUS_LEVELS,
  API_AND_LIBRARIES,
  checkSystemStatus,
  renderStatusIndicator,
  renderStatusModal,
  initStatusModal,
  renderMaintenancePage,
  checkIPCountry,
  setMaintenanceMode
};
