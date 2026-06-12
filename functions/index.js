const functions = require("firebase-functions");
const admin = require("firebase-admin");
const fetch = require("node-fetch");

// 기본 초기화 (다른 함수에서도 재사용 가능)
if (!admin.apps.length) {
  admin.initializeApp();
}

const db = admin.firestore();

// ============================================
// Rate Limit Helpers
// ============================================

// 오늘 날짜 문자열 (YYYY-MM-DD)
function getTodayString() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

// IP 기반 rate limit 체크 (최대 10개/일)
async function checkIpRateLimit(ip) {
  const today = getTodayString();
  const docRef = db.collection('api_rate_limits').doc(`ip_${ip}_${today}`);
  const doc = await docRef.get();
  
  const count = doc.exists ? doc.data().count : 0;
  
  if (count >= 10) {
    return { allowed: false, count, limit: 10 };
  }
  
  // 카운트 증가
  await docRef.set({ count: count + 1, date: today, ip }, { merge: true });
  return { allowed: true, count: count + 1, limit: 10 };
}

// UUID 기반 rate limit 체크 (최대 5개/일)
async function checkUuidRateLimit(uuid) {
  const today = getTodayString();
  const docRef = db.collection('api_rate_limits').doc(`uuid_${uuid}_${today}`);
  const doc = await docRef.get();
  
  const count = doc.exists ? doc.data().count : 0;
  
  if (count >= 5) {
    return { allowed: false, count, limit: 5 };
  }
  
  // 카운트 증가
  await docRef.set({ count: count + 1, date: today, uuid }, { merge: true });
  return { allowed: true, count: count + 1, limit: 5 };
}

// reCAPTCHA v3 토큰 서버 검증용 Cloud Function
exports.verifyRecaptcha = functions.https.onRequest(async (req, res) => {
  // 간단 CORS 처리
  res.set("Access-Control-Allow-Origin", process.env.FIREBASE_APP_URL || "*");
  res.set("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.set("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") {
    return res.status(204).send("");
  }

  try {
    const token = req.body && req.body.token;
    if (!token) {
      return res.status(400).json({ ok: false, reason: "NO_TOKEN" });
    }

    const secret = functions.config().recaptcha && functions.config().recaptcha.secret;
    if (!secret) {
      console.error("recaptcha.secret not configured in functions config");
      return res.status(500).json({ ok: false, reason: "NO_SECRET" });
    }

    const params = new URLSearchParams();
    params.append("secret", secret);
    params.append("response", token);

    const gRes = await fetch("https://www.google.com/recaptcha/api/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: params.toString(),
    });

    const data = await gRes.json();
    // data: { success, score, action, ... }

    const pass = data.success && (typeof data.score !== "number" || data.score >= 0.5);
    if (!pass) {
      return res.status(403).json({ ok: false, reason: "BOT", raw: data });
    }

    return res.json({ ok: true, score: data.score ?? null });
  } catch (err) {
    console.error("verifyRecaptcha error", err);
    return res.status(500).json({ ok: false, reason: "SERVER_ERROR" });
  }
});

// ============================================
// Public API: Get All Properties
// Endpoint: /api?={minecraft_uuid}\{ip}
// Rate Limits: IP=10/day, UUID=5/day
// ============================================
exports.getPropertiesApi = functions.https.onRequest(async (req, res) => {
  // CORS 처리
  res.set("Access-Control-Allow-Origin", "*");
  res.set("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.set("Access-Control-Allow-Headers", "Content-Type");
  
  if (req.method === "OPTIONS") {
    return res.status(204).send("");
  }
  
  if (req.method !== "GET") {
    return res.status(405).json({ "ERRORCODE": "ppmsX001" });
  }

  try {
    // URL 파라미터 파싱: api?={uuid}\{ip}
    const param = req.query[''] || req.query.param || '';
    let uuid, ip;
    
    if (param && param.includes('\\')) {
      [uuid, ip] = param.split('\\');
    } else {
      // fallback: 직접 query 파라미터에서 추출
      uuid = req.query.uuid || '';
      ip = req.query.ip || req.headers['x-forwarded-for'] || req.connection.remoteAddress || '';
    }
    
    // 입력 검증
    if (!uuid || !ip) {
      return res.status(400).json({ "ERRORCODE": "ppmsX001" });
    }
    
    // UUID 형식 검증 (Minecraft UUID: 32자리 hex)
    const uuidRegex = /^[0-9a-fA-F]{32}$/;
    if (!uuidRegex.test(uuid)) {
      return res.status(400).json({ "ERRORCODE": "ppmsX001" });
    }
    
    // IP 형식 검증 (기본적인 IP 확인)
    const ipRegex = /^(\d{1,3}\.){3}\d{1,3}$|^([0-9a-fA-F:]+)$/;
    if (!ipRegex.test(ip)) {
      return res.status(400).json({ "ERRORCODE": "ppmsX001" });
    }

    // 차단된 IP 체크
    const ipBlacklistDoc = await db.collection('security_blacklist').doc(`ip_${ip}`).get();
    if (ipBlacklistDoc.exists) {
      return res.status(403).json({ "ERRORCODE": "ppmsX006" });
    }

    // 차단된 UUID 체크
    const userDoc = await db.collection('users').doc(uuid).get();
    if (userDoc.exists && userDoc.data().banned) {
      return res.status(403).json({ "ERRORCODE": "ppmsX005" });
    }

    // 미가입 사용자 체크
    if (!userDoc.exists) {
      return res.status(403).json({ "ERRORCODE": "ppmsX004" });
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

    // Firestore에서 모든 사유지 데이터 조회
    let propertiesSnapshot;
    try {
      propertiesSnapshot = await db.collection('properties').get();
    } catch (dbErr) {
      if (dbErr.code === 'resource-exhausted' || dbErr.code === 'quota-exceeded') {
        return res.status(429).json({ "ERRORCODE": "ppmsX003" });
      }
      return res.status(500).json({ "ERRORCODE": "ppmsX-001" });
    }
    
    // 사유지가 없는 경우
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

    // 응답 (성공)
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
    console.error("getPropertiesApi error:", err);
    // Firebase 관련 오류
    if (err.code && err.code.startsWith('firebase')) {
      return res.status(500).json({ "ERRORCODE": "ppmsX-001" });
    }
    return res.status(500).json({ "ERRORCODE": "ppmsX008" });
  }
});
