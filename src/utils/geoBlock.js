// Client-side geo-blocking utility
export const checkGeoLocation = async () => {
  try {
    // Try multiple CORS-friendly geolocation APIs in order of reliability
    let data = null;
    
    // Try ip-api.com first (most reliable for Korean users)
    try {
      console.log('Trying ip-api.com...');
      const response = await fetch('http://ip-api.com/json/');
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }
      data = await response.json();
      console.log('ip-api.com response:', data);
      
      if (data.status !== 'success') {
        throw new Error(`API returned status: ${data.status}`);
      }
    } catch (e1) {
      console.warn('ip-api.com failed:', e1);
      
      // Fallback to geolocation-db.com (also reliable)
      try {
        console.log('Trying geolocation-db.com...');
        const response = await fetch('https://geolocation-db.com/json/');
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }
        data = await response.json();
        console.log('geolocation-db.com response:', data);
      } catch (e2) {
        console.warn('geolocation-db.com failed:', e2);
        
        // Final fallback to ipinfo.io (CSP-friendly)
        try {
          console.log('Trying ipinfo.io as last resort...');
          const response = await fetch('https://ipinfo.io/json');
          if (!response.ok) {
            throw new Error(`HTTP ${response.status}: ${response.statusText}`);
          }
          data = await response.json();
          console.log('ipinfo.io response:', data);
        } catch (e3) {
          console.warn('ipinfo.io failed:', e3);
          throw new Error('All geolocation APIs failed');
        }
      }
    }
    
    // Check if user is in Korea (country codes: KR, KP)
    // Support different API response formats
    const countryCode = data.countryCode || data.country_code;
    const countryName = data.country || data.country_name;
    
    console.log('Location data:', { countryCode, countryName, fullData: data });
    
    const isKorean = countryCode === 'KR' || countryCode === 'KP' || 
                     countryName === 'South Korea' || countryName === 'Korea' ||
                     countryName === 'KR' || countryName === 'KP';
    
    console.log('Is Korean user:', isKorean);
    
    if (!isKorean) {
      // Show Korean error message and block completely
      showGeoBlockingError();
      return false;
    }
    
    return true;
  } catch (error) {
    console.warn('Geo-location check failed:', error);
    // If geo-location fails (API errors), allow access (fail-open for Korean users)
    // Only block if we successfully detected a foreign IP
    return true;
  }
};

export const showGeoBlockingError = () => {
  const errorMessage = "[해외 IP입니다. 다음 방법을 사용해 보세요: VPN 해제, 프록시 사용 설정 변경]";
  
  // Create modal overlay
  const overlay = document.createElement('div');
  overlay.className = 'geo-block-overlay';
  overlay.style.cssText = `
    position: fixed;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    background: rgba(0, 0, 0, 0.8);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 999999;
    font-family: system-ui, -apple-system, sans-serif;
  `;
  
  // Create error modal
  const modal = document.createElement('div');
  modal.style.cssText = `
    background: white;
    padding: 40px;
    border-radius: 16px;
    max-width: 500px;
    text-align: center;
    box-shadow: 0 20px 60px rgba(0, 0, 0, 0.3);
  `;
  
  modal.innerHTML = `
    <div style="font-size: 48px; margin-bottom: 20px;">🌍</div>
    <h2 style="color: #e53e3e; margin-bottom: 16px; font-weight: 700;">접속 제한</h2>
    <p style="color: #4a5568; line-height: 1.6; margin-bottom: 24px; font-size: 16px;">
      ${errorMessage}
    </p>
    <div style="background: #f7fafc; padding: 20px; border-radius: 8px; margin-bottom: 24px; text-align: left;">
      <h3 style="color: #2d3748; margin-bottom: 12px; font-size: 14px; font-weight: 600;">해결 방법:</h3>
      <ul style="color: #4a5568; margin: 0; padding-left: 20px; font-size: 14px; line-height: 1.8;">
        <li>VPN을 해제하고 다시 접속해주세요</li>
        <li>프록시 서버 사용 설정을 변경해주세요</li>
        <li>한국 IP를 사용하는 네트워크에서 접속해주세요</li>
      </ul>
    </div>
    <div style="background: #fff3cd; padding: 15px; border-radius: 8px; margin-bottom: 20px; border-left: 4px solid #ffc107;">
      <p style="color: #856404; margin: 0; font-size: 14px; font-weight: 600;">
        🇰🇷 한국 IP만 접속 가능합니다.
      </p>
    </div>
    <div style="display: flex; gap: 10px; justify-content: center; flex-wrap: wrap;">
      <button onclick="window.location.reload()" style="
        background: #3182ce;
        color: white;
        border: none;
        padding: 12px 24px;
        border-radius: 8px;
        font-size: 16px;
        font-weight: 600;
        cursor: pointer;
        transition: background 0.2s;
      " onmouseover="this.style.background='#2c5282'" onmouseout="this.style.background='#3182ce'">
        새로고침
      </button>
    </div>
  `;
  
  overlay.appendChild(modal);
  document.body.appendChild(overlay);
  
  // Prevent closing modal
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) {
      e.preventDefault();
      e.stopPropagation();
    }
  });
  
  // Disable scrolling
  document.body.style.overflow = 'hidden';
};

export const initGeoBlocking = async () => {
  // Add timeout to prevent infinite loading
  const timeoutPromise = new Promise((_, reject) => {
    setTimeout(() => reject(new Error('Geo-location check timeout')), 5000); // 5 second timeout
  });
  
  // Check geo-location on page load with timeout
  const canAccess = await Promise.race([
    checkGeoLocation(),
    timeoutPromise
  ]).catch(error => {
    console.warn('Geo-location check failed or timed out:', error);
    // On timeout or error, allow access (fail-open)
    return true;
  });
  
  if (!canAccess) {
    // Block further execution
    return false;
  }
  
  // Set up periodic checks (every 5 minutes) with timeout
  setInterval(async () => {
    const timeoutPromise = new Promise((_, reject) => {
      setTimeout(() => reject(new Error('Periodic geo-check timeout')), 3000); // 3 second timeout for periodic checks
    });
    
    const stillCanAccess = await Promise.race([
      checkGeoLocation(),
      timeoutPromise
    ]).catch(error => {
      console.warn('Periodic geo-location check failed or timed out:', error);
      return true; // Allow access on failure
    });
    
    if (!stillCanAccess) {
      window.location.reload();
    }
  }, 5 * 60 * 1000);
  
  return true;
};

// Export for use in other modules
export default {
  checkGeoLocation,
  showGeoBlockingError,
  initGeoBlocking
};
