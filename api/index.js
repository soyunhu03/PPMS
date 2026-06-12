const admin = require('firebase-admin');

// Firebase Admin 초기화 (서비스 계정 필요)
if (!admin.apps.length) {
  try {
    admin.initializeApp({
      credential: admin.credential.cert({
        projectId: process.env.FIREBASE_PROJECT_ID,
        clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
        privateKey: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n')
      })
    });
  } catch (e) {
    console.error('Firebase init failed:', e);
  }
}

const db = admin.firestore ? admin.firestore() : null;

// 오늘 날짜 문자열
function getTodayString() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

// Rate Limit 체크 함수들
async function checkIpRateLimit(ip) {
  if (!db) return { allowed: true, count: 0, limit: 10 };
  const today = getTodayString();
  const docRef = db.collection('api_rate_limits').doc(`ip_${ip}_${today}`);
  const doc = await docRef.get();
  const count = doc.exists ? doc.data().count : 0;
  if (count >= 10) return { allowed: false, count, limit: 10 };
  await docRef.set({ count: count + 1, date: today, ip }, { merge: true });
  return { allowed: true, count: count + 1, limit: 10 };
}

async function checkUuidRateLimit(uuid) {
  if (!db) return { allowed: true, count: 0, limit: 5 };
  const today = getTodayString();
  const docRef = db.collection('api_rate_limits').doc(`uuid_${uuid}_${today}`);
  const doc = await docRef.get();
  const count = doc.exists ? doc.data().count : 0;
  if (count >= 5) return { allowed: false, count, limit: 5 };
  await docRef.set({ count: count + 1, date: today, uuid }, { merge: true });
  return { allowed: true, count: count + 1, limit: 5 };
}

// CORS 헤더 설정
function setCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

// 메인 핸들러
module.exports = async (req, res) => {
  setCorsHeaders(res);
  
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  
  if (req.method !== 'GET') {
    return res.status(405).json({ "ERRORCODE": "ppmsX001" });
  }

  try {
    // 디버깅: 요청 정보 로깅
    console.log('[API Debug] Request query:', req.query);
    console.log('[API Debug] Request headers:', req.headers);
    console.log('[API Debug] Request method:', req.method);
    console.log('[API Debug] Request URL:', req.url);

    // 파라미터 파싱
    const param = req.query[''] || req.query.param || '';
    let uuid, ip;

    if (param && param.includes('\\')) {
      [uuid, ip] = param.split('\\');
    } else {
      uuid = req.query.uuid || '';
      ip = req.query.ip || req.headers['x-forwarded-for'] || req.connection.remoteAddress || '';
    }

    console.log('[API Debug] Parsed UUID:', uuid);
    console.log('[API Debug] Parsed IP:', ip);

    // 입력 검증
    if (!uuid || !ip) {
      console.log('[API Debug] Missing parameters - UUID:', uuid, 'IP:', ip);
      return res.status(400).json({ "ERRORCODE": "ppmsX001" });
    }
    
    // UUID 형식 검증
    if (!/^[0-9a-fA-F]{32}$/.test(uuid)) {
      return res.status(400).json({ "ERRORCODE": "ppmsX001" });
    }
    
    // IP 형식 검증 (IPv4 및 IPv6)
    // x-forwarded-for 헤더는 여러 IP를 포함할 수 있으므로 첫 번째 IP만 사용
    if (ip.includes(',')) {
      ip = ip.split(',')[0].trim();
      console.log('[API Debug] Extracted first IP from x-forwarded-for:', ip);
    }

    // IPv4 또는 IPv6 형식 검증
    const ipv4Pattern = /^(\d{1,3}\.){3}\d{1,3}$/;
    const ipv6Pattern = /^([0-9a-fA-F:]+)$/;
    if (!ipv4Pattern.test(ip) && !ipv6Pattern.test(ip)) {
      console.log('[API Debug] Invalid IP format:', ip);
      return res.status(400).json({ "ERRORCODE": "ppmsX001" });
    }

    if (!db) {
      return res.status(500).json({ "ERRORCODE": "ppmsX-001" });
    }

    // 차단 체크
    const ipBlacklistDoc = await db.collection('security_blacklist').doc(`ip_${ip}`).get();
    if (ipBlacklistDoc.exists) {
      return res.status(403).json({ "ERRORCODE": "ppmsX006" });
    }

    const userDoc = await db.collection('users').doc(uuid).get();
    console.log('[API Debug] UUID:', uuid, 'exists:', userDoc.exists, 'data:', userDoc.data());
    
    if (userDoc.exists && userDoc.data().banned) {
      return res.status(403).json({ "ERRORCODE": "ppmsX005" });
    }
    if (!userDoc.exists) {
      // 디버깅: 실제로 users 컬렉션에 문서가 있는지 확인
      const allUsersSnap = await db.collection('users').limit(5).get();
      console.log('[API Debug] All users count:', allUsersSnap.size);
      allUsersSnap.forEach(d => console.log('[API Debug] User doc ID:', d.id));
      
      return res.status(403).json({ 
        "ERRORCODE": "ppmsX004",
        "debug": { 
          "requestedUuid": uuid,
          "docExists": false 
        }
      });
    }

    // Rate Limit 체크
    const ipCheck = await checkIpRateLimit(ip);
    if (!ipCheck.allowed) {
      return res.status(429).json({ "ERRORCODE": "ppmsX002" });
    }
    
    const uuidCheck = await checkUuidRateLimit(uuid);
    if (!uuidCheck.allowed) {
      return res.status(429).json({ "ERRORCODE": "ppmsX002" });
    }

    // 사유지 데이터 조회
    let propertiesSnapshot;
    try {
      propertiesSnapshot = await db.collection('properties').get();
    } catch (dbErr) {
      if (dbErr.code === 'resource-exhausted' || dbErr.code === 'quota-exceeded') {
        return res.status(429).json({ "ERRORCODE": "ppmsX003" });
      }
      return res.status(500).json({ "ERRORCODE": "ppmsX-001" });
    }
    
    if (propertiesSnapshot.empty) {
      return res.status(404).json({ "ERRORCODE": "ppmsX007" });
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

    return res.json({
      "ERRORCODE": "ppmsX000",
      data: properties,
      meta: {
        total: properties.length,
        requestDate: getTodayString(),
        ipLimit: { current: ipCheck.count, max: ipCheck.limit },
        uuidLimit: { current: uuidCheck.count, max: uuidCheck.limit }
      }
    });

  } catch (err) {
    console.error('API Error:', err);
    if (err.code && err.code.startsWith('firebase')) {
      return res.status(500).json({ "ERRORCODE": "ppmsX-001" });
    }
    return res.status(500).json({ "ERRORCODE": "ppmsX008" });
  }
};
