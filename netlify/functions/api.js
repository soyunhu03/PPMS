const admin = require('firebase-admin');

// Firebase Admin 초기화
if (!admin.apps.length) {
  try {
    // Validate required environment variables
    if (!process.env.FIREBASE_PROJECT_ID || !process.env.FIREBASE_CLIENT_EMAIL || !process.env.FIREBASE_PRIVATE_KEY) {
      console.error('Missing required Firebase environment variables');
    }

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

// 디버깅 로그 추가
console.log('[Netlify Function] Firebase initialized, DB:', !!db);

function getTodayString() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

async function checkIpRateLimit(ip) {
  if (!db) return { allowed: true, count: 0, limit: 10 };
  const today = getTodayString();
  const docRef = db.collection('api_rate_limits').doc(`ip_${ip}_${today}`);
  
  try {
    const result = await db.runTransaction(async (transaction) => {
      const doc = await transaction.get(docRef);
      const count = doc.exists ? doc.data().count : 0;
      if (count >= 10) return { allowed: false, count, limit: 10 };
      transaction.set(docRef, { count: count + 1, date: today, ip }, { merge: true });
      return { allowed: true, count: count + 1, limit: 10 };
    });
    return result;
  } catch (err) {
    console.error('Rate limit transaction failed:', err);
    return { allowed: true, count: 0, limit: 10 };
  }
}

async function checkUuidRateLimit(uuid) {
  if (!db) return { allowed: true, count: 0, limit: 5 };
  const today = getTodayString();
  const docRef = db.collection('api_rate_limits').doc(`uuid_${uuid}_${today}`);
  
  try {
    const result = await db.runTransaction(async (transaction) => {
      const doc = await transaction.get(docRef);
      const count = doc.exists ? doc.data().count : 0;
      if (count >= 5) return { allowed: false, count, limit: 5 };
      transaction.set(docRef, { count: count + 1, date: today, uuid }, { merge: true });
      return { allowed: true, count: count + 1, limit: 5 };
    });
    return result;
  } catch (err) {
    console.error('Rate limit transaction failed:', err);
    return { allowed: true, count: 0, limit: 5 };
  }
}

exports.handler = async (event, context) => {
  // 디버깅 로그
  console.log('[Netlify Function] Request received:', event.httpMethod, event.path);
  console.log('[Netlify Function] Query params:', event.rawQuery);
  console.log('[Netlify Function] Headers:', event.headers);

  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'GET, OPTIONS'
  };

  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers };
  }

  if (event.httpMethod !== 'GET') {
    return { statusCode: 405, headers, body: JSON.stringify({ "ERRORCODE": "ppmsX001" }) };
  }

  try {
    const params = new URLSearchParams(event.rawQuery);
    const param = params.get('') || params.get('param') || '';
    let uuid, ip;

    if (param && param.includes('\\')) {
      [uuid, ip] = param.split('\\');
    } else {
      uuid = params.get('uuid') || '';
      ip = params.get('ip') || event.headers['x-forwarded-for'] || event.headers['client-ip'] || '';
    }

    console.log('[Netlify Function] Parsed UUID:', uuid);
    console.log('[Netlify Function] Parsed IP:', ip);

    if (!uuid || !ip) {
      console.log('[Netlify Function] Missing parameters');
      return { statusCode: 400, headers, body: JSON.stringify({ "ERRORCODE": "ppmsX001" }) };
    }
    
    if (!/^[0-9a-fA-F]{32}$/.test(uuid)) {
      return { statusCode: 400, headers, body: JSON.stringify({ "ERRORCODE": "ppmsX001" }) };
    }
    
    if (!/^(\d{1,3}\.){3}\d{1,3}$|^([0-9a-fA-F:]+)$/.test(ip)) {
      return { statusCode: 400, headers, body: JSON.stringify({ "ERRORCODE": "ppmsX001" }) };
    }

    if (!db) {
      return { statusCode: 500, headers, body: JSON.stringify({ "ERRORCODE": "ppmsX-001" }) };
    }

    const ipBlacklistDoc = await db.collection('security_blacklist').doc(`ip_${ip}`).get();
    if (ipBlacklistDoc.exists) {
      return { statusCode: 403, headers, body: JSON.stringify({ "ERRORCODE": "ppmsX006" }) };
    }

    const userDoc = await db.collection('users').doc(uuid).get();
    if (userDoc.exists && userDoc.data().banned) {
      return { statusCode: 403, headers, body: JSON.stringify({ "ERRORCODE": "ppmsX005" }) };
    }
    if (!userDoc.exists) {
      return { statusCode: 403, headers, body: JSON.stringify({ "ERRORCODE": "ppmsX004" }) };
    }

    const ipCheck = await checkIpRateLimit(ip);
    if (!ipCheck.allowed) {
      return { statusCode: 429, headers, body: JSON.stringify({ "ERRORCODE": "ppmsX002" }) };
    }
    
    const uuidCheck = await checkUuidRateLimit(uuid);
    if (!uuidCheck.allowed) {
      return { statusCode: 429, headers, body: JSON.stringify({ "ERRORCODE": "ppmsX002" }) };
    }

    let propertiesSnapshot;
    try {
      // Add limit to prevent fetching all properties (performance optimization)
      const limit = parseInt(params.get('limit')) || 100;
      propertiesSnapshot = await db.collection('properties').limit(limit).get();
    } catch (dbErr) {
      if (dbErr.code === 'resource-exhausted' || dbErr.code === 'quota-exceeded') {
        return { statusCode: 429, headers, body: JSON.stringify({ "ERRORCODE": "ppmsX003" }) };
      }
      return { statusCode: 500, headers, body: JSON.stringify({ "ERRORCODE": "ppmsX-001" }) };
    }
    
    if (propertiesSnapshot.empty) {
      return { statusCode: 404, headers, body: JSON.stringify({ "ERRORCODE": "ppmsX007" }) };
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

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        "ERRORCODE": "ppmsX000",
        data: properties,
        meta: {
          total: properties.length,
          requestDate: getTodayString(),
          ipLimit: { current: ipCheck.count, max: ipCheck.limit },
          uuidLimit: { current: uuidCheck.count, max: uuidCheck.limit }
        }
      })
    };

  } catch (err) {
    console.error('API Error:', err);
    if (err.code && err.code.startsWith('firebase')) {
      return { statusCode: 500, headers, body: JSON.stringify({ "ERRORCODE": "ppmsX-001" }) };
    }
    return { statusCode: 500, headers, body: JSON.stringify({ "ERRORCODE": "ppmsX008" }) };
  }
};
