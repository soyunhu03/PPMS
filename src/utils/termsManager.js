import { db } from '../config/firebase.js';
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';

// 약관 내용 가져오기
export const getTermsContent = async () => {
  try {
    const termsDoc = await getDoc(doc(db, 'settings', 'terms'));
    if (termsDoc.exists()) {
      const data = termsDoc.data();
      return {
        version: data.version || '1.0',
        title: data.title || '📋 이용 약관',
        content: data.content || null,
        items: data.items || null
      };
    }
    return null;
  } catch (error) {
    console.error('약관 내용 조회 실패:', error);
    return null;
  }
};

// 약관 버전 관리
export const getLatestTermsVersion = async () => {
  try {
    const termsDoc = await getDoc(doc(db, 'settings', 'terms'));
    if (termsDoc.exists()) {
      return termsDoc.data().version || '1.0';
    }
    return '1.0';
  } catch (error) {
    console.error('약관 버전 조회 실패:', error);
    return '1.0';
  }
};

export const getUserAcceptedTermsVersion = async (uuid) => {
  try {
    const userDoc = await getDoc(doc(db, 'users', uuid));
    if (userDoc.exists()) {
      return userDoc.data().acceptedTermsVersion || null;
    }
    return null;
  } catch (error) {
    console.error('사용자 약관 버전 조회 실패:', error);
    return null;
  }
};

export const updateUserAcceptedTermsVersion = async (uuid, version) => {
  try {
    console.log('[termsManager] Updating terms version for user:', uuid, 'to version:', version);
    
    const userRef = doc(db, 'users', uuid);
    await setDoc(userRef, {
      acceptedTermsVersion: version,
      acceptedTermsAt: serverTimestamp(),
      termsUpdatedAt: serverTimestamp()
    }, { merge: true });
    
    console.log('[termsManager] Terms version updated successfully');
    return true;
  } catch (error) {
    console.error('[termsManager] 약관 동의 버전 업데이트 실패:', error);
    console.error('[termsManager] Error details:', error.code, error.message);
    return false;
  }
};

export const checkTermsUpdate = async (uuid) => {
  const latestVersion = await getLatestTermsVersion();
  const userVersion = await getUserAcceptedTermsVersion(uuid);
  
  if (!userVersion || userVersion !== latestVersion) {
    return {
      needsUpdate: true,
      latestVersion,
      userVersion
    };
  }
  
  return {
    needsUpdate: false,
    latestVersion,
    userVersion
  };
};
