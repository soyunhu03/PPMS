import { VERSION } from '../config/version.js';

export const renderAuthFooter = () => `
  <div style="margin-top:40px; padding:20px; border-top:1px solid var(--border); display:flex; align-items:center; gap:20px; flex-wrap:wrap; justify-content:center;">
    <div style="display:flex; align-items:center; gap:15px; margin-right:auto;">
      <img src="${import.meta.env.VITE_DARK_LOGO_URL || 'https://i.imgur.com/UZRe1HF.png'}" alt="PPMS Logo" style="height:24px; width:auto; filter:grayscale(100%) brightness(0.8);">
      <div style="color:#888; font-size:12px; text-align:left;">
        ${new Date().getFullYear() === 2026 ? '2026' : `2026-${new Date().getFullYear()}`} 소윤후. All rights reserved.
        <div style="margin-top:4px; font-size:11px; color:#666;">
          사용자 저작권: <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/" target="_blank" style="color:#666; text-decoration:none;">CC BY-NC-SA 4.0</a>
        </div>
        <div style="margin-top:4px; font-size:11px; color:#555;">
          빌드 버전: <span id="auth-build-version">unknown</span>
        </div>
        <div style="margin-top:4px; display:flex; align-items:center; gap:15px;">
          <a href="#terms" onclick="window.openTermsModal(); return false;" style="color:#666; text-decoration:none;">약관확인</a>
          <span style="color:#ddd;">|</span>
          <a href="#overview" onclick="window.openOverviewModal(); return false;" style="color:#666; text-decoration:none;">사이트 개요</a>
        </div>
      </div>
    </div>
  </div>
`;

export const initAuthFooter = async () => {
  // Update build version display
  const versionElement = document.getElementById('auth-build-version');
  if (versionElement) {
    versionElement.textContent = VERSION;
  }
};
