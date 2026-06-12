import { db } from '../config/firebase.js';
import { doc, getDoc } from 'firebase/firestore';

// 캐시 설정
let settingsCache = null;
let cacheTimestamp = 0;
const CACHE_TTL = 5 * 60 * 1000; // 5분 캐시

// 기본 설정값
export const defaultSettings = {
  dailyLimit: 3,
  daysWithPhoto: 60,
  daysWithoutPhoto: 30,
  maxVolume: 17576,
  includeYInVolume: true, // Y좌표 포함 여부
  maxFileSize: 127,
  limitMessage: '일일 등록 한도에 도달했습니다.',
  sizeMessage: '사유지는 최대 {max}칸만 등록 가능합니다. (현재: {current})',
  adminUuids: []
};

/**
 * 시스템 설정을 Firestore에서 가져옵니다.
 * @param {boolean} forceRefresh - 캐시 무시하고 강제 새로고침
 * @returns {Promise<Object>} 시스템 설정 객체
 */
export const getSystemSettings = async (forceRefresh = false) => {
  const now = Date.now();
  
  // 캐시가 유효하면 캐시된 값 반환
  if (!forceRefresh && settingsCache && (now - cacheTimestamp) < CACHE_TTL) {
    return settingsCache;
  }
  
  try {
    console.log('[DEBUG] systemSettings - Loading from _system/systemConfig');
    const settingsDoc = await getDoc(doc(db, '_system', 'systemConfig'));
    
    if (settingsDoc.exists()) {
      const data = settingsDoc.data();
      console.log('[DEBUG] systemSettings - Loaded:', data);
      settingsCache = { ...defaultSettings, ...data };
    } else {
      console.log('[DEBUG] systemSettings - Document not found, using defaults');
      settingsCache = { ...defaultSettings };
    }
    
    cacheTimestamp = now;
    return settingsCache;
  } catch (e) {
    console.error('[DEBUG] systemSettings - Load failed:', {
      code: e.code,
      message: e.message,
      stack: e.stack
    });
    return { ...defaultSettings };
  }
};

/**
 * 캐시를 무효화합니다.
 */
export const invalidateSettingsCache = () => {
  settingsCache = null;
  cacheTimestamp = 0;
};

/**
 * 값이 제한 없음(0, null, undefined)인지 확인합니다.
 * @param {*} value - 확인할 값
 * @returns {boolean} 제한 없음 여부
 */
const isUnlimited = (value) => {
  return value === 0 || value === null || value === undefined || value === '';
};

/**
 * 오늘 등록된 사유지 수를 확인합니다.
 * @param {string} uuid - 사용자 UUID
 * @returns {Promise<number>} 오늘 등록된 사유지 수
 */
export const getTodayPropertyCount = async (uuid) => {
  try {
    const { collection, query, where, getDocs, Timestamp } = await import('firebase/firestore');
    
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    
    const q = query(
      collection(db, 'properties'),
      where('ownerUuid', '==', uuid),
      where('createdAt', '>=', Timestamp.fromDate(today)),
      where('createdAt', '<', Timestamp.fromDate(tomorrow))
    );
    
    const snap = await getDocs(q);
    return snap.size;
  } catch (e) {
    console.error('오늘 등록 수 확인 실패:', e);
    return 0;
  }
};

/**
 * 일일 등록 한도를 확인합니다.
 * @param {string} uuid - 사용자 UUID
 * @returns {Promise<{allowed: boolean, current: number, limit: number, message: string}>}
 */
export const checkDailyLimit = async (uuid) => {
  const settings = await getSystemSettings();
  
  // 0, null, undefined = 무제한
  if (isUnlimited(settings.dailyLimit)) {
    return { allowed: true, current: 0, limit: 0, message: '' };
  }
  
  const todayCount = await getTodayPropertyCount(uuid);
  
  if (todayCount >= settings.dailyLimit) {
    return {
      allowed: false,
      current: todayCount,
      limit: settings.dailyLimit,
      message: settings.limitMessage
    };
  }
  
  return {
    allowed: true,
    current: todayCount,
    limit: settings.dailyLimit,
    message: ''
  };
};

/**
 * 리프레시 기간을 계산합니다.
 * @param {boolean} hasPhoto - 사진 여부
 * @returns {Promise<number>} 리프레시 기간 (일)
 */
export const getRefreshDays = async (hasPhoto) => {
  const settings = await getSystemSettings();
  return hasPhoto ? settings.daysWithPhoto : settings.daysWithoutPhoto;
};

/**
 * 최대 부피를 가져옵니다. (0, null = 무제한)
 * @returns {Promise<number|null>} 최대 부피 (블록 수) 또는 null (무제한)
 */
export const getMaxVolume = async () => {
  const settings = await getSystemSettings();
  return isUnlimited(settings.maxVolume) ? null : settings.maxVolume;
};

/**
 * 크기 초과 메시지를 포맷팅합니다.
 * @param {number} current - 현재 부피
 * @returns {Promise<string>} 포맷팅된 메시지
 */
export const getSizeLimitMessage = async (current) => {
  const settings = await getSystemSettings();
  const maxVol = isUnlimited(settings.maxVolume) ? '무제한' : settings.maxVolume.toLocaleString();
  return settings.sizeMessage
    .replace('{max}', maxVol)
    .replace('{current}', current.toLocaleString());
};

/**
 * 최대 파일 크기를 가져옵니다 (바이트). (0, null = 무제한)
 * @returns {Promise<number|null>} 최대 파일 크기 (바이트) 또는 null (무제한)
 */
export const getMaxFileSize = async () => {
  const settings = await getSystemSettings();
  return isUnlimited(settings.maxFileSize) ? null : settings.maxFileSize * 1024 * 1024;
};

/**
 * Y좌표를 부피 계산에 포함할지 여부를 가져옵니다.
 * @returns {Promise<boolean>} Y좌표 포함 여부
 */
export const getIncludeYInVolume = async () => {
  const settings = await getSystemSettings();
  return settings.includeYInVolume !== false; // 기본 true
};

/**
 * 관리자 UUID 목록을 가져옵니다.
 * @returns {Promise<string[]>} 관리자 UUID 배열
 */
export const getAdminUuids = async () => {
  const settings = await getSystemSettings();
  return settings.adminUuids || [];
};

/**
 * 특정 UUID가 관리자인지 확인합니다.
 * @param {string} uuid - 확인할 UUID
 * @returns {Promise<boolean>} 관리자 여부
 */
export const isAdmin = async (uuid) => {
  if (!uuid) return false;
  const adminUuids = await getAdminUuids();
  return adminUuids.includes(uuid);
};
