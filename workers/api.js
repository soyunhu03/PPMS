// Cloudflare Worker for PPMS API
// Firebase Admin SDK for Cloudflare Workers

export default {
  async fetch(request, env, ctx) {
    // CORS headers
    const corsHeaders = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    };

    // Handle OPTIONS
    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: corsHeaders });
    }

    // Only GET allowed
    if (request.method !== 'GET') {
      return new Response(JSON.stringify({ ERRORCODE: 'ppmsX001' }), {
        status: 405,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    try {
      const url = new URL(request.url);
      const params = new URLSearchParams(url.search);
      
      // Parse parameters
      const param = params.get('') || params.get('param') || '';
      let uuid, ip;

      if (param && param.includes('\\')) {
        [uuid, ip] = param.split('\\');
      } else {
        uuid = params.get('uuid') || '';
        ip = params.get('ip') || request.headers.get('x-forwarded-for') || request.headers.get('cf-connecting-ip') || '';
      }

      console.log('[Cloudflare Worker] UUID:', uuid, 'IP:', ip);

      // Validation
      if (!uuid || !ip) {
        return new Response(JSON.stringify({ ERRORCODE: 'ppmsX001' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }

      if (!/^[0-9a-fA-F]{32}$/.test(uuid)) {
        return new Response(JSON.stringify({ ERRORCODE: 'ppmsX001' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }

      // IP validation
      if (ip.includes(',')) {
        ip = ip.split(',')[0].trim();
      }

      const ipv4Pattern = /^(\d{1,3}\.){3}\d{1,3}$/;
      const ipv6Pattern = /^([0-9a-fA-F:]+)$/;
      if (!ipv4Pattern.test(ip) && !ipv6Pattern.test(ip)) {
        return new Response(JSON.stringify({ ERRORCODE: 'ppmsX001' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }

      // Firebase Admin SDK initialization
      // Note: Cloudflare Workers need special Firebase Admin setup
      // Using REST API for Firestore instead
      
      const firebaseConfig = {
        projectId: env.FIREBASE_PROJECT_ID || '',
        apiKey: env.FIREBASE_API_KEY
      };

      // Check if user exists and is not banned
      const userResponse = await fetch(
        `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/(default)/documents/users/${uuid}`,
        {
          headers: {
            'Authorization': `Bearer ${firebaseConfig.apiKey}`
          }
        }
      );

      if (!userResponse.ok) {
        return new Response(JSON.stringify({ ERRORCODE: 'ppmsX004' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }

      const userData = await userResponse.json();
      if (userData.fields && userData.fields.banned && userData.fields.banned.booleanValue) {
        return new Response(JSON.stringify({ ERRORCODE: 'ppmsX005' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }

      // Get all properties
      const propsResponse = await fetch(
        `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/(default)/documents/properties`,
        {
          headers: {
            'Authorization': `Bearer ${firebaseConfig.apiKey}`
          }
        }
      );

      if (!propsResponse.ok) {
        return new Response(JSON.stringify({ ERRORCODE: 'ppmsX007' }), {
          status: 404,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }

      const propsData = await propsResponse.json();
      const properties = (propsData.documents || []).map(doc => {
        const data = doc.fields || {};
        return {
          id: doc.name.split('/').pop(),
          name: data.name?.stringValue || '',
          ownerName: data.ownerName?.stringValue || '',
          ownerUuid: data.ownerUuid?.stringValue || '',
          coords: data.coords?.mapValue?.fields || {},
          type: data.type?.stringValue || '',
          world: data.world?.stringValue || 'overworld',
          desc: data.desc?.stringValue || '',
          currency: data.currency?.stringValue || 'none',
          coOwners: data.coOwners?.arrayValue?.values?.map(v => v.stringValue) || [],
          imageUrl: data.imageUrl?.stringValue || '',
          isReported: data.isReported?.booleanValue || false,
          createdAt: data.createdAt?.timestampValue || null,
          expireAt: data.expireAt?.timestampValue || null
        };
      });

      const today = new Date().toISOString().split('T')[0];

      return new Response(JSON.stringify({
        ERRORCODE: 'ppmsX000',
        data: properties,
        meta: {
          total: properties.length,
          requestDate: today,
          ipLimit: { current: 1, max: 10 },
          uuidLimit: { current: 1, max: 5 }
        }
      }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });

    } catch (error) {
      console.error('[Cloudflare Worker] Error:', error);
      return new Response(JSON.stringify({ ERRORCODE: 'ppmsX008' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }
  }
};
