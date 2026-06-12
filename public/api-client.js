// PPMS API Client - Firestore 직접 접근 버전
// 이 파일은 이미 로드된 Firebase 앱을 재사용합니다

// 오늘 날짜 문자열
function getTodayString() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

// UUID 형식 검증
function isValidUUID(uuid) {
  return /^[0-9a-fA-F]{32}$/.test(uuid);
}

// 전역 db 객체 사용 (메인 앱에서 초기화된 Firebase)
async function getDb() {
  // 메인 앱의 Firebase db 객체 기다리기
  let attempts = 0;
  while (attempts < 50) {
    if (window.ppmsDb) return window.ppmsDb;
    if (window.db) return window.db;
    await new Promise(r => setTimeout(r, 100));
    attempts++;
  }
  throw new Error('Firebase DB not initialized');
}

// 메인 API 함수
export async function getProperties(uuid, ip) {
  try {
    // 입력 검증
    if (!uuid || !ip) {
      return { ERRORCODE: "ppmsX001" };
    }

    if (!isValidUUID(uuid)) {
      return { ERRORCODE: "ppmsX001" };
    }

    const today = getTodayString();
    const db = await getDb();
    const { doc, getDoc, getDocs, collection, setDoc, serverTimestamp } = window.firebaseFirestore;

    // 1. 사용자 존재 여부 및 차단 확인
    const userDoc = await getDoc(doc(db, 'users', uuid));
    if (!userDoc.exists()) {
      return { ERRORCODE: "ppmsX004" };
    }
    if (userDoc.data().banned) {
      return { ERRORCODE: "ppmsX005" };
    }

    // 2. IP 차단 확인
    const ipBlacklistDoc = await getDoc(doc(db, 'security_blacklist', `ip_${ip}`));
    if (ipBlacklistDoc.exists()) {
      return { ERRORCODE: "ppmsX006" };
    }

    // 3. UUID별 Rate Limit 확인 (하루 5회)
    const uuidLimitRef = doc(db, 'api_limits', `${uuid}_${today}`);
    const uuidLimitDoc = await getDoc(uuidLimitRef);
    const uuidCount = uuidLimitDoc.exists() ? uuidLimitDoc.data().count : 0;
    
    if (uuidCount >= 5) {
      return { ERRORCODE: "ppmsX002" };
    }

    // 4. IP별 Rate Limit 확인 (하루 10회)
    const ipLimitRef = doc(db, 'api_limits', `ip_${ip}_${today}`);
    const ipLimitDoc = await getDoc(ipLimitRef);
    const ipCount = ipLimitDoc.exists() ? ipLimitDoc.data().count : 0;
    
    if (ipCount >= 10) {
      return { ERRORCODE: "ppmsX002" };
    }

    // 5. 사유지 데이터 조회
    const propertiesSnapshot = await getDocs(collection(db, 'properties'));
    
    if (propertiesSnapshot.empty) {
      return { ERRORCODE: "ppmsX007" };
    }

    const properties = propertiesSnapshot.docs.map(doc => {
      const data = doc.data();
      return {
        id: doc.id,
        name: data.name || '',
        ownerName: data.ownerName || '',
        ownerUuid: data.ownerUuid || '',
        coords: data.coords || {},
        type: data.type || '',
        world: data.world || 'overworld',
        desc: data.desc || '',
        currency: data.currency || 'none',
        coOwners: data.coOwners || [],
        imageUrl: data.imageUrl || '',
        isReported: data.isReported || false,
        createdAt: data.createdAt ? data.createdAt.toDate().toISOString() : null,
        expireAt: data.expireAt ? data.expireAt.toDate().toISOString() : null
      };
    });

    // 6. Rate Limit 카운트 증가
    try {
      await setDoc(uuidLimitRef, { 
        count: uuidCount + 1, 
        date: today, 
        uuid,
        lastAccess: serverTimestamp() 
      }, { merge: true });

      await setDoc(ipLimitRef, { 
        count: ipCount + 1, 
        date: today, 
        ip,
        lastAccess: serverTimestamp() 
      }, { merge: true });
    } catch (e) {
      console.error('Rate limit update failed:', e);
    }

    return {
      ERRORCODE: "ppmsX000",
      data: properties,
      meta: {
        total: properties.length,
        requestDate: today,
        uuidLimit: { current: uuidCount + 1, max: 5 },
        ipLimit: { current: ipCount + 1, max: 10 }
      }
    };

  } catch (error) {
    console.error('API Error:', error);
    if (error.code?.includes('firestore') || error.code?.includes('permission')) {
      return { ERRORCODE: "ppmsX-001" };
    }
    return { ERRORCODE: "ppmsX008" };
  }
}

// 남은 횟수 조회
export async function getApiLimitStatus(uuid, ip) {
  try {
    const today = getTodayString();
    const db = await getDb();
    const { doc, getDoc } = window.firebaseFirestore;
    
    const [uuidDoc, ipDoc] = await Promise.all([
      getDoc(doc(db, 'api_limits', `${uuid}_${today}`)),
      getDoc(doc(db, 'api_limits', `ip_${ip}_${today}`))
    ]);

    return {
      uuid: { current: uuidDoc.exists() ? uuidDoc.data().count : 0, max: 5 },
      ip: { current: ipDoc.exists() ? ipDoc.data().count : 0, max: 10 },
      date: today
    };
  } catch (e) {
    return null;
  }
}

// 전역으로 노출
window.ppmsApi = { getProperties, getApiLimitStatus };
