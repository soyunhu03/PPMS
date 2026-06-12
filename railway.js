const express = require('express');
const admin = require('firebase-admin');

const app = express();
const PORT = process.env.PORT || 3000;

// Firebase Admin 초기화
if (!admin.apps.length) {
  try {
    const serviceAccount = {
      projectId: process.env.FIREBASE_PROJECT_ID,
      clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
      privateKey: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n')
    };

    admin.initializeApp({
      credential: admin.credential.cert(serviceAccount)
    });
  } catch (e) {
    console.error('Firebase init failed:', e);
  }
}

const db = admin.firestore ? admin.firestore() : null;

function getTodayString() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

// CORS middleware
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }
  next();
});

// API endpoint
app.get('/api', async (req, res) => {
  console.log('[Railway API] Request received:', req.method, req.url);
  console.log('[Railway API] Query:', req.query);

  try {
    const param = req.query[''] || req.query.param || '';
    let uuid, ip;

    if (param && param.includes('\\')) {
      [uuid, ip] = param.split('\\');
    } else {
      uuid = req.query.uuid || '';
      ip = req.query.ip || req.headers['x-forwarded-for'] || req.connection.remoteAddress || '';
    }

    console.log('[Railway API] Parsed UUID:', uuid, 'IP:', ip);

    if (!uuid || !ip) {
      return res.status(400).json({ ERRORCODE: 'ppmsX001' });
    }

    if (!/^[0-9a-fA-F]{32}$/.test(uuid)) {
      return res.status(400).json({ ERRORCODE: 'ppmsX001' });
    }

    if (ip.includes(',')) {
      ip = ip.split(',')[0].trim();
    }

    const ipv4Pattern = /^(\d{1,3}\.){3}\d{1,3}$/;
    const ipv6Pattern = /^([0-9a-fA-F:]+)$/;
    if (!ipv4Pattern.test(ip) && !ipv6Pattern.test(ip)) {
      return res.status(400).json({ ERRORCODE: 'ppmsX001' });
    }

    if (!db) {
      return res.status(500).json({ ERRORCODE: 'ppmsX-001' });
    }

    const ipBlacklistDoc = await db.collection('security_blacklist').doc(`ip_${ip}`).get();
    if (ipBlacklistDoc.exists) {
      return res.status(403).json({ ERRORCODE: 'ppmsX006' });
    }

    const userDoc = await db.collection('users').doc(uuid).get();
    if (userDoc.exists && userDoc.data().banned) {
      return res.status(403).json({ ERRORCODE: 'ppmsX005' });
    }
    if (!userDoc.exists) {
      return res.status(403).json({ ERRORCODE: 'ppmsX004' });
    }

    const propertiesSnapshot = await db.collection('properties').get();
    if (propertiesSnapshot.empty) {
      return res.status(404).json({ ERRORCODE: 'ppmsX007' });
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

    res.json({
      ERRORCODE: 'ppmsX000',
      data: properties,
      meta: {
        total: properties.length,
        requestDate: getTodayString(),
        ipLimit: { current: 1, max: 10 },
        uuidLimit: { current: 1, max: 5 }
      }
    });

  } catch (err) {
    console.error('[Railway API] Error:', err);
    res.status(500).json({ ERRORCODE: 'ppmsX008' });
  }
});

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.listen(PORT, () => {
  console.log(`Railway API server running on port ${PORT}`);
});
