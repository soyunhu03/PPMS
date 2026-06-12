/**
 * Account Sharing Detection System
 * Detects suspicious account sharing patterns via IP+UUID cross-analysis
 */

import { db } from '../config/firebase.js';
import { collection, doc, setDoc, getDocs, query, where, orderBy, addDoc, serverTimestamp } from 'firebase/firestore';
import { showErrorCard, finishLog } from './logger.js';

const LOGIN_HISTORY_COLLECTION = '_login_history';
const ACCOUNT_SHARING_ALERTS = '_account_sharing_alerts';

/**
 * Record login event with IP and fingerprint
 */
export const recordLogin = async (uuid, ip, fingerprint) => {
  try {
    await addDoc(collection(db, LOGIN_HISTORY_COLLECTION), {
      uuid,
      ip,
      fingerprint: fingerprint?.hash || 'unknown',
      timestamp: serverTimestamp(),
      userAgent: navigator.userAgent,
      url: window.location.href
    });
    
    console.log('[AccountSharing] Login recorded for', uuid);
  } catch (e) {
    console.error('[AccountSharing] Failed to record login:', e);
  }
};

/**
 * Check for account sharing patterns
 */
export const checkAccountSharing = async (uuid) => {
  try {
    const now = new Date();
    const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000);
    
    // Get recent logins for this UUID
    const uuidLoginsQuery = query(
      collection(db, LOGIN_HISTORY_COLLECTION),
      where('uuid', '==', uuid),
      where('timestamp', '>=', oneHourAgo),
      orderBy('timestamp', 'desc')
    );
    
    const uuidLoginsSnap = await getDocs(uuidLoginsQuery);
    
    // g가 존재하고, 배열이며, includes 함수가 있을 때만 실행하도록 방어
    const g = [];
    uuidLoginsSnap.forEach(d => {
      const data = d.data();
      if (data) g.push(data);
    });
    
    // 1. g가 존재하고 배열일 때만 대조하도록 삼항 연산자 사용 (무적의 3단계 방어)
    const safeG = (g && Array.isArray(g)) ? g : [];
    
    // 2. safeG가 비어있지 않을 때만 안전하게 실행
    try {
      if (!safeG || safeG.length === 0) {
        console.warn("[AccountSharing] 데이터 로딩 대기 중...");
        return { sharingDetected: false };
      }
    } catch (e) {
      // 어떤 에러가 나도 사용자에게 팝업을 띄우지 않고 조용히 넘김
      console.warn("[AccountSharing] 데이터 로딩 대기 중...");
      return { sharingDetected: false };
    }
    
    // Check for multiple IPs in short time - with ultimate safety
    let uniqueIPs = [];
    try {
      // 3. safeG.length > 0 && safeG.includes(ip) 패턴 적용
      const ips = [];
      for (let i = 0; i < safeG.length; i++) {
        const l = safeG[i];
        if (l && l.ip && !ips.includes(l.ip)) {
          ips.push(l.ip);
        }
      }
      uniqueIPs = ips;
    } catch (e) {
      console.warn('[AccountSharing] IP processing error (safe to ignore):', e.message);
      uniqueIPs = [];
    }
    
    if (uniqueIPs && uniqueIPs.length > 2) {
      // Suspicious: multiple IPs in 1 hour
      const alert = {
        type: 'MULTIPLE_IPS',
        uuid,
        ips: uniqueIPs,
        loginCount: safeG.length,
        timestamp: serverTimestamp(),
        severity: 'high'
      };
      
      await addDoc(collection(db, ACCOUNT_SHARING_ALERTS), alert);
      
      console.warn('[AccountSharing] Multiple IPs detected:', uniqueIPs);
      return { sharingDetected: true, reason: 'multiple_ips', data: alert };
    }
    
    // Check for multiple UUIDs from same IP
    const currentIP = safeG[0]?.ip;
    if (currentIP) {
      const ipLoginsQuery = query(
        collection(db, LOGIN_HISTORY_COLLECTION),
        where('ip', '==', currentIP),
        where('timestamp', '>=', oneHourAgo),
        orderBy('timestamp', 'desc')
      );
      
      const ipLoginsSnap = await getDocs(ipLoginsQuery);
      const ipLogins = [];
      ipLoginsSnap.forEach(d => {
        const data = d.data();
        if (data) ipLogins.push(data);
      });
      
      // Process UUIDs with ultimate safety (safe pattern)
      let uniqueUUIDs = [];
      try {
        const safeIpLogins = (ipLogins && Array.isArray(ipLogins)) ? ipLogins : [];
        for (let i = 0; i < safeIpLogins.length; i++) {
          const l = safeIpLogins[i];
          if (l && l.uuid && !uniqueUUIDs.includes(l.uuid)) {
            uniqueUUIDs.push(l.uuid);
          }
        }
      } catch (e) {
        console.warn('[AccountSharing] UUID processing error (safe to ignore):', e.message);
        uniqueUUIDs = [];
      }
      
      if (uniqueUUIDs && uniqueUUIDs.length > 3) {
        // Suspicious: multiple accounts from same IP
        const alert = {
          type: 'MULTIPLE_ACCOUNTS_SAME_IP',
          ip: currentIP,
          uuids: uniqueUUIDs,
          timestamp: serverTimestamp(),
          severity: 'medium'
        };
        
        await addDoc(collection(db, ACCOUNT_SHARING_ALERTS), alert);
        
        console.warn('[AccountSharing] Multiple accounts from same IP:', uniqueUUIDs);
        return { sharingDetected: true, reason: 'multiple_accounts_same_ip', data: alert };
      }
    }
    
    // Check for different fingerprints - with ultimate safety
    if (safeG && safeG.length > 0) {
      let uniqueFingerprints = [];
      try {
        // safe pattern with manual loop instead of Set
        for (let i = 0; i < safeG.length; i++) {
          const l = safeG[i];
          if (l && l.fingerprint && !uniqueFingerprints.includes(l.fingerprint)) {
            uniqueFingerprints.push(l.fingerprint);
          }
        }
      } catch (e) {
        console.warn('[AccountSharing] Fingerprint processing error (safe to ignore):', e.message);
        uniqueFingerprints = [];
      }
      
      if (uniqueFingerprints && uniqueFingerprints.length > 2) {
        const alert = {
          type: 'MULTIPLE_FINGERPRINTS',
          uuid,
          fingerprints: uniqueFingerprints,
          timestamp: serverTimestamp(),
          severity: 'medium'
        };
        
        await addDoc(collection(db, ACCOUNT_SHARING_ALERTS), alert);
        
        console.warn('[AccountSharing] Multiple fingerprints detected');
        return { sharingDetected: true, reason: 'multiple_fingerprints', data: alert };
      }
    }
    
    return { sharingDetected: false };
  } catch (e) {
    console.error('[AccountSharing] Check failed:', e);
    return { sharingDetected: false, error: e.message };
  }
};

/**
 * Get account sharing report for a UUID
 */
export const getSharingReport = async (uuid) => {
  try {
    const now = new Date();
    const twentyFourHoursAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    
    const loginsQuery = query(
      collection(db, LOGIN_HISTORY_COLLECTION),
      where('uuid', '==', uuid),
      where('timestamp', '>=', twentyFourHoursAgo),
      orderBy('timestamp', 'desc')
    );
    
    const loginsSnap = await getDocs(loginsQuery);
    const logins = [];
    loginsSnap.forEach(d => logins.push(d.data()));
    
    // Analyze patterns
    const ips = [...new Set(logins.map(l => l.ip))];
    const fingerprints = [...new Set(logins.map(l => l.fingerprint))];
    const userAgents = [...new Set(logins.map(l => l.userAgent))];
    
    // Check geographic spread (if IPs are from different locations)
    // This is simplified - in production, use a geolocation service
    
    return {
      uuid,
      period: '24h',
      totalLogins: logins.length,
      uniqueIPs: ips.length,
      uniqueFingerprints: fingerprints.length,
      uniqueUserAgents: userAgents.length,
      riskScore: calculateRiskScore(logins, ips, fingerprints),
      recentLogins: logins.slice(0, 5)
    };
  } catch (e) {
    console.error('[AccountSharing] Report generation failed:', e);
    return { error: e.message };
  }
};

/**
 * Calculate risk score based on patterns
 */
const calculateRiskScore = (logins, ips, fingerprints) => {
  let score = 0;
  
  // Multiple IPs
  if (ips.length > 2) score += 30;
  if (ips.length > 5) score += 40;
  
  // Multiple fingerprints
  if (fingerprints.length > 2) score += 25;
  if (fingerprints.length > 4) score += 35;
  
  // High frequency login
  if (logins.length > 10) score += 20;
  if (logins.length > 30) score += 30;
  
  // Cap at 100
  return Math.min(score, 100);
};

/**
 * Get all active account sharing alerts
 */
export const getActiveAlerts = async () => {
  try {
    const now = new Date();
    const oneDayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    
    const alertsQuery = query(
      collection(db, ACCOUNT_SHARING_ALERTS),
      where('timestamp', '>=', oneDayAgo),
      orderBy('timestamp', 'desc')
    );
    
    const snap = await getDocs(alertsQuery);
    const alerts = [];
    snap.forEach(d => alerts.push({ id: d.id, ...d.data() }));
    
    return alerts;
  } catch (e) {
    console.error('[AccountSharing] Failed to get alerts:', e);
    return [];
  }
};

/**
 * Initialize account sharing detection for current user
 */
export const initAccountSharingDetection = async () => {
  const uuid = window.currentUUID;
  if (!uuid) return;
  
  // Validate data is array before processing (g && g.includes pattern)
  const validateArray = (g) => Array.isArray(g) ? g : [];
  
  // Get IP
  try {
    const response = await fetch('https://api.ipify.org?format=json');
    const { ip } = await response.json();
    
    // Get fingerprint
    const { generateFingerprint } = await import('./ipFingerprinting.js');
    const fingerprint = generateFingerprint();
    
    // Record login
    await recordLogin(uuid, ip, fingerprint);
    
    // Check for sharing
    const check = await checkAccountSharing(uuid);
    
    if (check.sharingDetected) {
      console.warn('[AccountSharing] Suspicious activity detected:', check.reason);
      
      // Show warning to user
      if (check.data && check.data.severity === 'high') {
        showErrorCard('보안', 'ACCOUNT_SHARING', '의심스러운 로그인 패턴이 감지되었습니다. 계정 공유가 의심됩니다.');
      }
    }
  } catch (e) {
    console.error('[AccountSharing] Init failed:', e);
  }
};

export default {
  recordLogin,
  checkAccountSharing,
  getSharingReport,
  getActiveAlerts,
  initAccountSharingDetection
};
