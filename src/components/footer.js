import { versionInfo } from '../data/version.js';
import { getTermsContent, getLatestTermsVersion } from '../utils/termsManager.js';
import { escapeHtml } from '../utils/logger.js';
import { checkSystemStatus } from '../utils/statusMonitor.js';
import { db } from '../config/firebase.js';
import { collection, getDocs, query, orderBy } from 'firebase/firestore';

// Open source libraries data with licenses
const openSourceLibraries = [
  {
    name: 'Firebase',
    url: 'https://firebase.google.com/',
    license: 'Apache License 2.0',
    licenseUrl: 'https://www.apache.org/licenses/LICENSE-2.0',
    copyright: 'Copyright © Google LLC'
  },
  {
    name: 'Vite',
    url: 'https://vitejs.dev/',
    license: 'MIT License',
    licenseUrl: 'https://github.com/vitejs/vite/blob/main/LICENSE',
    copyright: 'Copyright © 2019-present, Yuxi (Evan) You and Vite contributors'
  },
  {
    name: 'Cropper.js',
    url: 'https://github.com/fengyuanchen/cropperjs',
    license: 'MIT License',
    licenseUrl: 'https://github.com/fengyuanchen/cropperjs/blob/main/LICENSE',
    copyright: 'Copyright © 2015-present Chen Fengyuan'
  },
  {
    name: 'Crypto-JS',
    url: 'https://github.com/brix/crypto-js',
    license: 'MIT License',
    licenseUrl: 'https://github.com/brix/crypto-js/blob/develop/LICENSE',
    copyright: 'Copyright © 2009-2012 Jeff Mott, 2012-2016 Evan Vosberg'
  },
  {
    name: 'ES-Hangul',
    url: 'https://github.com/toss/es-hangul',
    license: 'MIT License',
    licenseUrl: 'https://github.com/toss/es-hangul/blob/main/LICENSE',
    copyright: 'Copyright © 2024 Toss Inc.'
  },
  {
    name: 'pako',
    url: 'https://github.com/nodeca/pako',
    license: 'MIT License',
    licenseUrl: 'https://github.com/nodeca/pako/blob/master/LICENSE',
    copyright: 'Copyright © 2014-2017 Vitaly Puzrin, Andrei Tuputcyn'
  }
];

let buildVersion = versionInfo.fullVersion;
let responseTimeHistory = []; // Store last 20 response times for graph

// Render footer HTML
export const renderFooter = () => `
  <!-- Announcement Banner -->
  <div id="global-announcement" style="display:none; position:fixed; left:0; right:0; z-index:9999; box-shadow:0 6px 30px rgba(0,0,0,0.12); background:linear-gradient(135deg, #667eea 0%, #764ba2 100%); color:white;">
    <div style="max-width:1200px; margin:0 auto; padding:12px 20px; display:flex; align-items:center; justify-content:space-between; gap:15px;">
      <div style="display:flex; align-items:center; gap:15px; flex:1;">
        <i class="fa-solid fa-bullhorn" style="font-size:18px;"></i>
        <div style="flex:1;">
          <span id="ann-title" style="font-weight:800; margin-right:10px;"></span>
          <span id="ann-message" style="opacity:0.95; font-size:13px;"></span>
          <span id="ann-date" style="opacity:0.7; font-size:11px; margin-left:10px;"></span>
        </div>
      </div>
      <button id="global-ann-close" style="background:rgba(255,255,255,0.2); border:none; color:white; padding:6px 12px; border-radius:6px; cursor:pointer; font-size:12px; transition:background 0.2s;" onmouseover="this.style.background='rgba(255,255,255,0.3)'" onmouseout="this.style.background='rgba(255,255,255,0.2)'">
        <i class="fa-solid fa-xmark"></i>
      </button>
    </div>
  </div>

  <!-- Copyright footer -->
  <div id="ppms-footer" style="position:fixed; bottom:0; left:0; right:0; z-index:100; padding:12px 20px; border-top:1px solid rgba(0,0,0,0.1); background:linear-gradient(135deg, #f8f9fa 0%, #e9ecef 100%); box-shadow:0 -4px 20px rgba(0,0,0,0.05);">
    <div style="max-width:1200px; margin:0 auto; display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:12px;">
      
      <!-- Left: Logo, Copyright, Status Graph -->
      <div style="display:flex; align-items:center; gap:15px; flex:1; min-width:280px;">
        <div style="display:flex; align-items:center; gap:8px;">
          <img src="${import.meta.env.VITE_DARK_LOGO_URL || import.meta.env.VITE_LOGO_URL || 'https://i.imgur.com/UZRe1HF.png'}" alt="PPMS" style="height:28px; filter:grayscale(100%) brightness(0.7); opacity:0.7; transition:opacity 0.3s;" onmouseover="this.style.opacity='1'" onmouseout="this.style.opacity='0.7'" onerror="this.style.display='none'">
          <div style="color:#666; font-size:10px; line-height:1.3;">
            <div style="font-weight:600; color:#444;">© ${new Date().getFullYear() === 2026 ? '2026' : `2026-${new Date().getFullYear()}`} 소윤후</div>
            <div style="font-size:9px; color:#888;">v${buildVersion}</div>
          </div>
        </div>
        
        <!-- Response Time Mini Graph -->
        <div id="response-time-container" style="display:flex; align-items:center; gap:6px; padding:5px 10px; background:white; border-radius:15px; box-shadow:0 1px 4px rgba(0,0,0,0.05); border:1px solid #e0e0e0;" title="응답시간 (10초마다 업데이트)">
          <span style="font-size:9px; color:#888; font-weight:600;">응답</span>
          <svg id="response-time-graph" width="50" height="18" style="overflow:visible;">
            <polyline id="response-line" fill="none" stroke="#667eea" stroke-width="1.5" points=""/>
            <circle id="response-dot" cx="45" cy="9" r="2" fill="#667eea"/>
          </svg>
          <span id="response-time-value" style="font-size:9px; color:#667eea; font-weight:700; min-width:25px;">-ms</span>
        </div>
      </div>
      
      <!-- Right: Links -->
      <div style="display:flex; flex-wrap:wrap; align-items:center; gap:8px; font-size:10px;">
        
        <!-- 공지 탭 -->
        <span onclick="window.openAnnouncementModal()" style="color:#666; cursor:pointer; display:flex; align-items:center; gap:3px; padding:4px 8px; background:white; border-radius:12px; transition:all 0.2s; border:1px solid #e0e0e0;" onmouseover="this.style.background='#f0f0f0';this.style.transform='translateY(-1px)'" onmouseout="this.style.background='white';this.style.transform='translateY(0)'" title="공지사항">
          <i class="fa-solid fa-bullhorn" style="font-size:9px; color:#f59e0b;"></i>
          <span style="font-weight:600;">공지</span>
        </span>
        
        <!-- Compact Status -->
        <span onclick="window.openStatusModal()" style="color:#666; cursor:pointer; display:flex; align-items:center; gap:3px; padding:4px 8px; background:white; border-radius:12px; transition:all 0.2s; border:1px solid #e0e0e0;" onmouseover="this.style.background='#f0f0f0';this.style.transform='translateY(-1px)'" onmouseout="this.style.background='white';this.style.transform='translateY(0)'" title="시스템 상태">
          <span id="footer-status-dot" style="font-size:8px; color:#22c55e;">●</span>
          <span style="font-weight:600;">정상</span>
        </span>
        
        <!-- Terms -->
        <a href="#terms" onclick="window.openFooterTermsModal(); return false;" style="color:#666; text-decoration:none; display:flex; align-items:center; gap:3px; padding:4px 8px; background:white; border-radius:12px; transition:all 0.2s; border:1px solid #e0e0e0;" onmouseover="this.style.background='#f0f0f0';this.style.transform='translateY(-1px)'" onmouseout="this.style.background='white';this.style.transform='translateY(0)'">
          <i class="fa-solid fa-file-contract" style="font-size:9px;"></i>
          <span style="font-weight:600;">약관</span>
        </a>

        <!-- Notion -->
        <a href="https://www.notion.so/PPMS-34e36bc36890803b8036eaa6f680282d" target="_blank" rel="noopener noreferrer" style="color:#666; text-decoration:none; display:flex; align-items:center; gap:3px; padding:4px 8px; background:white; border-radius:12px; transition:all 0.2s; border:1px solid #e0e0e0;" onmouseover="this.style.background='#f0f0f0';this.style.transform='translateY(-1px)'" onmouseout="this.style.background='white';this.style.transform='translateY(0)'" title="Notion 문서">
          <i class="fa-solid fa-book" style="font-size:9px; color:#000;"></i>
          <span style="font-weight:600;">Notion</span>
        </a>

        <!-- Open Source -->
        <div style="position:relative;">
          <span onclick="window.toggleOssMenu()" style="color:#666; cursor:pointer; display:flex; align-items:center; gap:3px; padding:4px 8px; background:white; border-radius:12px; transition:all 0.2s; border:1px solid #e0e0e0;" onmouseover="this.style.background='#f0f0f0';this.style.transform='translateY(-1px)'" onmouseout="this.style.background='white';this.style.transform='translateY(0)'">
            <i class="fa-solid fa-code" style="font-size:9px;"></i>
            <span style="font-weight:600;">오픈소스</span>
            <i class="fa-solid fa-chevron-down" style="font-size:7px; transition:transform 0.2s;" id="oss-chevron"></i>
          </span>
          <div id="oss-menu" style="display:none; position:absolute; bottom:100%; right:0; margin-bottom:6px; background:white; border-radius:8px; box-shadow:0 4px 15px rgba(0,0,0,0.15); padding:6px 0; min-width:140px; z-index:1001; border:1px solid #e0e0e0;">
            ${openSourceLibraries.map(lib => `
              <div onclick="window.showLicenseModal('${lib.name}')" style="padding:6px 12px; cursor:pointer; font-size:10px; color:#555; transition:all 0.2s; white-space:nowrap;" onmouseover="this.style.background='#f5f5f5';this.style.color='#667eea'" onmouseout="this.style.background='transparent';this.style.color='#555'">
                ${lib.name}
              </div>
            `).join('')}
          </div>
        </div>
        
      </div>
    </div>
    
    <!-- Session Timer (if logged in) -->
    <div id="session-timer-bar" style="position:absolute; top:0; left:0; height:2px; background:linear-gradient(90deg, #667eea, #764ba2); transition:width 1s linear; width:100%;"></div>
  </div>
  
  <!-- License Modal -->
  <div id="license-modal" style="display:none; position:fixed; inset:0; background:rgba(0,0,0,0.5); z-index:10002; justify-content:center; align-items:center; backdrop-filter:blur(4px);">
    <div style="background:white; padding:25px; border-radius:16px; width:90%; max-width:450px; max-height:70vh; overflow-y:auto; box-shadow:0 25px 80px rgba(0,0,0,0.3); animation:modalSlideUp 0.3s ease;">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:15px; border-bottom:2px solid #eee; padding-bottom:12px;">
        <h3 id="license-modal-title" style="margin:0; font-size:1.1rem; font-weight:800; color:#2c3e50;">라이선스</h3>
        <button onclick="window.closeLicenseModal()" style="background:none; border:none; font-size:1.3rem; cursor:pointer; color:#95a5a6; transition:color 0.2s;" onmouseover="this.style.color='#e74c3c'" onmouseout="this.style.color='#95a5a6'">×</button>
      </div>
      <div id="license-modal-content" style="font-size:12px; line-height:1.7; color:#34495e;">
        <p style="text-align:center; color:#888;">로딩 중...</p>
      </div>
      <div style="margin-top:15px; padding-top:15px; border-top:2px solid #eee; display:flex; gap:8px;">
        <a id="license-modal-url" href="#" target="_blank" style="flex:1; padding:10px; background:#667eea; color:white; text-align:center; border-radius:8px; text-decoration:none; font-weight:600; font-size:12px; transition:background 0.2s;" onmouseover="this.style.background='#5a6fd6'" onmouseout="this.style.background='#667eea'">라이브러리 페이지</a>
        <button onclick="window.closeLicenseModal()" style="flex:1; padding:10px; background:#ecf0f1; color:#555; border:none; border-radius:8px; font-weight:600; font-size:12px; cursor:pointer; transition:background 0.2s;" onmouseover="this.style.background='#d5dbdb'" onmouseout="this.style.background='#ecf0f1'">닫기</button>
      </div>
    </div>
  </div>
  
  <!-- Terms Modal -->
  <div id="footer-terms-modal" style="display:none; position:fixed; inset:0; background:rgba(0,0,0,0.5); z-index:10002; justify-content:center; align-items:center; backdrop-filter:blur(4px);">
    <div style="background:white; padding:25px; border-radius:16px; width:90%; max-width:500px; max-height:70vh; overflow-y:auto; box-shadow:0 25px 80px rgba(0,0,0,0.3); animation:modalSlideUp 0.3s ease;">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:15px; border-bottom:2px solid #eee; padding-bottom:12px;">
        <h3 id="footer-terms-title" style="margin:0; font-size:1.2rem; font-weight:800; color:#2c3e50;"> 이용 약관</h3>
        <button onclick="window.closeFooterTermsModal()" style="background:none; border:none; font-size:1.3rem; cursor:pointer; color:#95a5a6; transition:color 0.2s;" onmouseover="this.style.color='#e74c3c'" onmouseout="this.style.color='#95a5a6'">×</button>
      </div>
      <div id="footer-terms-content" style="font-size:13px; line-height:1.8; color:#34495e; text-align:left;">
        <p style="text-align:center; color:#888;">약관을 불러오는 중...</p>
      </div>
      <div style="margin-top:15px; padding-top:15px; border-top:2px solid #eee; text-align:center;">
        <button onclick="window.closeFooterTermsModal()" style="width:100%; height:45px; font-size:14px; background:#667eea; color:white; border:none; border-radius:8px; cursor:pointer; font-weight:700; transition:background 0.2s;" onmouseover="this.style.background='#5a6fd6'" onmouseout="this.style.background='#667eea'">닫기</button>
      </div>
    </div>
  </div>
  
  <!-- Announcement Modal -->
  <div id="announcement-modal" style="display:none; position:fixed; inset:0; background:rgba(0,0,0,0.5); z-index:10002; justify-content:center; align-items:center; backdrop-filter:blur(4px);">
    <div style="background:white; padding:0; border-radius:16px; width:90%; max-width:500px; max-height:70vh; overflow-y:auto; box-shadow:0 25px 80px rgba(0,0,0,0.3); animation:modalSlideUp 0.3s ease;">
      <div style="background:linear-gradient(135deg, #f59e0b 0%, #d97706 100%); padding:20px; color:white;">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <h3 style="margin:0; font-size:1.2rem; font-weight:800;"><i class="fa-solid fa-bullhorn" style="margin-right:10px;"></i>공지사항</h3>
          <button onclick="window.closeAnnouncementModal()" style="background:rgba(255,255,255,0.2); border:none; border-radius:50%; width:36px; height:36px; cursor:pointer; color:white; font-size:1.2rem;">×</button>
        </div>
      </div>
      <div style="padding:20px;">
        <div id="announcement-list" style="max-height:50vh; overflow-y:auto;">
          <p style="text-align:center; color:#888; padding:20px;"><i class="fa-solid fa-spinner fa-spin" style="margin-right:8px;"></i>공지사항을 불러오는 중...</p>
        </div>
      </div>
    </div>
  </div>
  
  <style>
    @keyframes modalSlideUp {
      from { opacity:0; transform:translateY(30px); }
      to { opacity:1; transform:translateY(0); }
    }
  </style>
`;

// Update response time graph
const updateResponseTimeGraph = (responseTime) => {
  // Add to history (keep last 20)
  responseTimeHistory.push(responseTime);
  if (responseTimeHistory.length > 20) {
    responseTimeHistory.shift();
  }
  
  // Calculate points for SVG
  const max = Math.max(...responseTimeHistory, 100);
  const min = Math.min(...responseTimeHistory, 0);
  const range = max - min || 1;
  const width = 60;
  const height = 20;
  
  const points = responseTimeHistory.map((val, i) => {
    const x = (i / (responseTimeHistory.length - 1 || 1)) * width;
    const y = height - ((val - min) / range) * height * 0.8 - 2; // Leave some padding
    return `${x},${y}`;
  }).join(' ');
  
  const line = document.getElementById('response-line');
  const dot = document.getElementById('response-dot');
  const value = document.getElementById('response-time-value');
  
  if (line) line.setAttribute('points', points);
  if (dot) dot.setAttribute('cy', height - ((responseTime - min) / range) * height * 0.8 - 2);
  if (value) {
    value.textContent = `${responseTime}ms`;
    // Color based on response time
    if (responseTime < 100) value.style.color = '#22c55e';
    else if (responseTime < 300) value.style.color = '#f59e0b';
    else value.style.color = '#ef4444';
  }
};

// Initialize footer functionality
export const initFooter = async () => {
  // Setup announcement
  const setupAnnouncement = async () => {
    try {
      const q = query(collection(db, 'announcements'), orderBy('createdAt', 'desc'));
      const snap = await getDocs(q);
      const items = [];
      snap.forEach(d => items.push({ id: d.id, ...d.data() }));
      
      const latest = items[0];
      if (!latest) return;
      
      const cont = document.getElementById('global-announcement');
      const titleEl = document.getElementById('ann-title');
      const msgEl = document.getElementById('ann-message');
      const dateEl = document.getElementById('ann-date');
      
      if (cont && titleEl && msgEl && dateEl) {
        titleEl.textContent = latest.title || '(공지)';
        msgEl.textContent = latest.message || '';
        dateEl.textContent = latest.createdAt ? new Date(latest.createdAt.toDate()).toLocaleDateString() : '';
        
        // Position based on mobile/desktop
        const isMobile = window.innerWidth <= 640 || /Mobi|Android/i.test(navigator.userAgent || '');
        cont.style.display = 'block';
        if (isMobile) {
          cont.style.top = '0';
          cont.style.bottom = 'auto';
        } else {
          cont.style.bottom = '0';
          cont.style.top = 'auto';
        }
        
        // Close handler
        const closeBtn = document.getElementById('global-ann-close');
        if (closeBtn) {
          closeBtn.onclick = () => {
            cont.style.display = 'none';
            sessionStorage.setItem('announcement-closed', latest.id);
          };
        }
        
        // Check if user already closed this announcement
        if (sessionStorage.getItem('announcement-closed') === latest.id) {
          cont.style.display = 'none';
        }
      }
    } catch (e) {
      console.error('Announcement load error:', e);
    }
  };
  
  setupAnnouncement();
  
  // Re-position on resize
  window.addEventListener('resize', () => {
    const cont = document.getElementById('global-announcement');
    if (cont && cont.style.display === 'block') {
      const isMobile = window.innerWidth <= 640 || /Mobi|Android/i.test(navigator.userAgent || '');
      if (isMobile) {
        cont.style.top = '0';
        cont.style.bottom = 'auto';
      } else {
        cont.style.bottom = '0';
        cont.style.top = 'auto';
      }
    }
  });
  
  // Update status indicator and response time (every 10 seconds)
  const updateStatusAndResponseTime = async () => {
    const startTime = performance.now();
    try {
      const status = await checkSystemStatus();
      const endTime = performance.now();
      const responseTime = Math.round(endTime - startTime);
      
      // Update status dot
      const dot = document.getElementById('footer-status-dot');
      if (dot) {
        const level = status.overall;
        dot.style.color = level.color;
      }
      
      // Update response time graph
      updateResponseTimeGraph(responseTime);
    } catch (e) {
      console.warn('Status check failed:', e);
      updateResponseTimeGraph(999); // Show high latency on error
    }
  };
  
  // Initial check
  updateStatusAndResponseTime();
  
  // Check every 10 seconds
  setInterval(updateStatusAndResponseTime, 10000);
  
  // Session timer bar update
  const updateSessionTimerBar = async () => {
    const bar = document.getElementById('session-timer-bar');
    if (!bar) return;
    
    // Check if user is logged in (has session data)
    const sessionStart = localStorage.getItem('sessionStartTime');
    const sessionTimeout = localStorage.getItem('sessionTimeout');
    
    if (!sessionStart || !sessionTimeout) {
      bar.style.width = '0%';
      return;
    }
    
    const elapsed = Date.now() - parseInt(sessionStart);
    const total = parseInt(sessionTimeout);
    const remaining = Math.max(0, total - elapsed);
    const percentage = (remaining / total) * 100;
    
    bar.style.width = `${percentage}%`;
    
    // Force logout when timer reaches 0
    if (remaining <= 0) {
      bar.style.width = '0%';
      // Import auth and sign out
      try {
        const { signOut } = await import('firebase/auth');
        const { auth } = await import('../config/firebase.js');
        await signOut(auth);
        // Clear session data
        localStorage.removeItem('sessionStartTime');
        localStorage.removeItem('sessionTimeout');
        localStorage.removeItem('sessionWarningShown');
        // Show message and redirect
        alert('세션이 만료되어 자동 로그아웃되었습니다.');
        window.location.hash = '#login';
        window.location.reload();
      } catch (e) {
        console.error('Session logout error:', e);
        window.location.reload();
      }
      return;
    }
    
    // Change color based on remaining time
    if (percentage > 50) {
      bar.style.background = 'linear-gradient(90deg, #22c55e, #16a34a)';
    } else if (percentage > 20) {
      bar.style.background = 'linear-gradient(90deg, #f59e0b, #d97706)';
    } else {
      bar.style.background = 'linear-gradient(90deg, #ef4444, #dc2626)';
    }
  };
  
  // Update every second
  updateSessionTimerBar();
  setInterval(updateSessionTimerBar, 1000);
  
  // Open Source menu toggle
  window.toggleOssMenu = () => {
    const menu = document.getElementById('oss-menu');
    const chevron = document.getElementById('oss-chevron');
    if (menu) {
      const isVisible = menu.style.display === 'block';
      menu.style.display = isVisible ? 'none' : 'block';
      if (chevron) {
        chevron.style.transform = isVisible ? 'rotate(0deg)' : 'rotate(180deg)';
      }
    }
  };
  
  // Close OSS menu when clicking outside
  document.addEventListener('click', (e) => {
    const ossMenu = document.getElementById('oss-menu');
    const ossChevron = document.getElementById('oss-chevron');
    const ossTrigger = e.target.closest('[onclick="window.toggleOssMenu()"]');
    if (ossMenu && !ossMenu.contains(e.target) && !ossTrigger) {
      ossMenu.style.display = 'none';
      if (ossChevron) ossChevron.style.transform = 'rotate(0deg)';
    }
  });
  
  // Show license modal
  window.showLicenseModal = (libName) => {
    const lib = openSourceLibraries.find(l => l.name === libName);
    if (!lib) return;
    
    const modal = document.getElementById('license-modal');
    const title = document.getElementById('license-modal-title');
    const content = document.getElementById('license-modal-content');
    const urlLink = document.getElementById('license-modal-url');
    
    if (modal) {
      title.textContent = `${lib.name} 라이선스`;
      content.innerHTML = `
        <div style="margin-bottom:12px; padding:10px; background:#f8f9fa; border-radius:6px; border-left:3px solid #667eea;">
          <strong>라이선스:</strong> ${lib.license}
        </div>
        <div style="margin-bottom:12px; font-size:11px; color:#666;">
          <strong>저작권:</strong> ${lib.copyright}
        </div>
        <div style="background:#f8f9fa; padding:12px; border-radius:8px; font-family:monospace; font-size:10px; line-height:1.5; max-height:180px; overflow-y:auto; color:#555;">
          ${lib.license === 'MIT License' ? `
            MIT License<br><br>
            ${lib.copyright}<br><br>
            Permission is hereby granted, free of charge, to any person obtaining a copy
            of this software and associated documentation files (the "Software"), to deal
            in the Software without restriction...<br><br>
            THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND...
          ` : lib.license === 'Apache License 2.0' ? `
            Apache License 2.0<br><br>
            ${lib.copyright}<br><br>
            Licensed under the Apache License, Version 2.0...
          ` : '라이선스 전문은 해당 라이브러리 페이지에서 확인하세요.'}
        </div>
      `;
      urlLink.href = lib.url;
      modal.style.display = 'flex';
    }
    
    // Close OSS menu
    const ossMenu = document.getElementById('oss-menu');
    const ossChevron = document.getElementById('oss-chevron');
    if (ossMenu) ossMenu.style.display = 'none';
    if (ossChevron) ossChevron.style.transform = 'rotate(0deg)';
  };
  
  // Close license modal
  window.closeLicenseModal = () => {
    const modal = document.getElementById('license-modal');
    if (modal) modal.style.display = 'none';
  };
  
  // Close on outside click
  document.getElementById('license-modal')?.addEventListener('click', (e) => {
    if (e.target.id === 'license-modal') window.closeLicenseModal();
  });
  
  // Footer Terms Modal
  window.openFooterTermsModal = async () => {
    const modal = document.getElementById('footer-terms-modal');
    const content = document.getElementById('footer-terms-content');
    const title = document.getElementById('footer-terms-title');
    
    if (!modal) return;
    modal.style.display = 'flex';
    
    if (content) {
      content.innerHTML = '<p style="text-align:center; color:#888; padding:20px;"><i class="fa-solid fa-spinner fa-spin" style="margin-right:8px;"></i>약관을 불러오는 중...</p>';
    }
    
    try {
      const termsData = await getTermsContent();
      const latestVersion = await getLatestTermsVersion();
      
      if (termsData && termsData.content) {
        if (title) title.innerText = termsData.title || `📋 이용 약관 v${latestVersion}`;
        if (content) content.innerHTML = termsData.content;
      } else if (termsData && termsData.items && Array.isArray(termsData.items)) {
        if (title) title.innerText = termsData.title || `📋 이용 약관 v${latestVersion}`;
        let html = '<div style="background:#f8f9fa; padding:15px; border-radius:8px; margin-bottom:15px;"><i class="fa-solid fa-circle-info" style="color:#667eea; margin-right:8px;"></i>아래 약관을 반드시 읽고 동의해주세요.</div>';
        html += '<ol style="padding-left:20px; margin:0;">';
        termsData.items.forEach(item => {
          html += `<li style="margin-bottom:10px; line-height:1.6;"><strong style="color:#444;">${escapeHtml(item.title)}:</strong> <span style="color:#666;">${escapeHtml(item.content)}</span></li>`;
        });
        html += '</ol>';
        if (content) content.innerHTML = html;
      } else {
        // 기본 약관 표시 (DB에 없을 경우)
        if (title) title.innerText = `📋 PPMS 이용 약관 v${latestVersion}`;
        if (content) {
          content.innerHTML = `
            <div style="background:#f8f9fa;padding:15px;border-radius:8px;margin-bottom:15px;">
              <h4 style="margin:0 0 10px 0;color:#2c3e50;">📋 PPMS 이용 약관</h4>
              <ol style="padding-left:20px;margin:0;line-height:1.8;">
                <li><strong>서비스 이용:</strong> 본 시스템은 마인크래프트 사유지 관리를 위한 도구입니다. 정해진 규칙에 따라 사용해야 합니다.</li>
                <li><strong>계정 보안:</strong> 계정 정보는 안전하게 관리되어야 하며, 타인에게 공유해서는 안 됩니다.</li>
                <li><strong>사유지 등록:</strong> 실제 존재하는 영역만 등록 가능하며, 타인의 영역을 무단으로 등록할 수 없습니다.</li>
                <li><strong>데이터 보관:</strong> 사유지 정보는 시스템에 안전하게 저장되며, 서버 관리자가 확인할 수 있습니다.</li>
                <li><strong>이용 제한:</strong> 시스템을 악용하거나 부정 사용 시 이용이 제한될 수 있습니다.</li>
                <li><strong>약관 변경:</strong> 약관은 필요에 따라 변경될 수 있으며, 변경 시 사전 공지됩니다.</li>
              </ol>
            </div>
          `;
        }
      }
    } catch (error) {
      console.error('약관 로드 실패:', error);
      if (content) {
        content.innerHTML = '<p style="text-align:center; color:#e74c3c; padding:20px;"><i class="fa-solid fa-triangle-exclamation" style="margin-right:8px;"></i>약관을 불러오는 중 오류가 발생했습니다.</p>';
      }
    }
  };
  
  window.closeFooterTermsModal = () => {
    const modal = document.getElementById('footer-terms-modal');
    if (modal) modal.style.display = 'none';
  };
  
  // Close on outside click
  document.getElementById('footer-terms-modal')?.addEventListener('click', (e) => {
    if (e.target.id === 'footer-terms-modal') window.closeFooterTermsModal();
  });
  
  // Announcement Modal Functions
  window.openAnnouncementModal = async () => {
    const modal = document.getElementById('announcement-modal');
    const listEl = document.getElementById('announcement-list');
    
    if (!modal) return;
    modal.style.display = 'flex';
    
    if (listEl) {
      listEl.innerHTML = '<p style="text-align:center; color:#888; padding:20px;"><i class="fa-solid fa-spinner fa-spin" style="margin-right:8px;"></i>공지사항을 불러오는 중...</p>';
    }
    
    try {
      const q = query(collection(db, 'announcements'), orderBy('createdAt', 'desc'));
      const snap = await getDocs(q);
      const items = [];
      snap.forEach(d => items.push({ id: d.id, ...d.data() }));
      
      if (listEl) {
        if (items.length === 0) {
          listEl.innerHTML = `
            <div style="text-align:center; padding:40px 20px; color:#94a3b8;">
              <i class="fa-solid fa-inbox" style="font-size:48px; margin-bottom:15px; display:block; color:#cbd5e1;"></i>
              <p style="margin:0; font-size:14px; font-weight:600;">등록된 공지사항이 없습니다</p>
              <p style="margin:8px 0 0 0; font-size:12px; opacity:0.7;">새로운 공지가 등록되면 여기에 표시됩니다</p>
            </div>
          `;
        } else {
          listEl.innerHTML = items.map(item => `
            <div style="padding:15px; border-bottom:1px solid #eee; background:${item.priority === 'high' ? '#fef3c7' : 'white'}; border-radius:8px; margin-bottom:10px;">
              <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                <h4 style="margin:0; font-size:14px; font-weight:700; color:${item.priority === 'high' ? '#d97706' : '#333'};">
                  ${item.priority === 'high' ? '🔔 ' : ''}${item.title || '(제목 없음)'}
                </h4>
                <span style="font-size:11px; color:#888;">
                  ${item.createdAt ? new Date(item.createdAt.toDate()).toLocaleDateString('ko-KR') : '-'}
                </span>
              </div>
              <p style="margin:0; font-size:13px; color:#555; line-height:1.5;">${item.message || ''}</p>
            </div>
          `).join('');
        }
      }
    } catch (error) {
      console.error('공지사항 로드 실패:', error);
      if (listEl) {
        listEl.innerHTML = '<p style="text-align:center; color:#e74c3c; padding:20px;"><i class="fa-solid fa-triangle-exclamation" style="margin-right:8px;"></i>공지사항을 불러오는 중 오류가 발생했습니다.</p>';
      }
    }
  };
  
  window.closeAnnouncementModal = () => {
    const modal = document.getElementById('announcement-modal');
    if (modal) modal.style.display = 'none';
  };
  
  // Close on outside click
  document.getElementById('announcement-modal')?.addEventListener('click', (e) => {
    if (e.target.id === 'announcement-modal') window.closeAnnouncementModal();
  });
};
