/**
 * Vercel Serverless Function: Cloud Database Sync Proxy (Hardened v3.0)
 * - Bảo vệ URL Google Apps Script bí mật phía server.
 * - Vá triệt để lỗ hổng giả mạo google_user trong LOGIN_GOOGLE.
 * - Xác thực audience (aud) & email_verified của Google ID Token.
 * - Giới hạn kích thước payload và siết CORS theo danh sách domain hợp lệ.
 */

const DEFAULT_ALLOWED_ORIGINS = [
  'https://project-xeno-online.vercel.app',
  'http://localhost:3000',
  'http://localhost:4000',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:5500'
];

const EXPECTED_GOOGLE_CLIENT_ID =
  process.env.XENO_GOOGLE_CLIENT_ID ||
  '1044781625624-q7oeqqv1u0pe53426atqkhhr5k6e0jm3.apps.googleusercontent.com';

const PROXY_SECRET =
  process.env.XENO_PROXY_SECRET || 'xeno_v3_proxy_sig_9f2a8c4e';

function resolveAllowedOrigin(originHeader) {
  if (!originHeader) return 'https://project-xeno-online.vercel.app';
  const envExtra = (process.env.XENO_ALLOWED_ORIGINS || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
  const allowList = [...DEFAULT_ALLOWED_ORIGINS, ...envExtra];
  if (allowList.includes(originHeader)) return originHeader;
  // Cho phép các preview deploy hợp lệ trên Vercel của dự án project-xeno-online
  if (/^https:\/\/project-xeno-online[a-z0-9-]*\.vercel\.app$/i.test(originHeader)) {
    return originHeader;
  }
  return '';
}

export default async function handler(req, res) {
  const origin = req.headers.origin || '';
  const allowedOrigin = resolveAllowedOrigin(origin);
  if (allowedOrigin) {
    res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'Method not allowed. Use POST.' });
  }

  // Từ chối origin lạ nếu có gửi Origin header (chống CSRF/abuse từ site khác)
  if (origin && !allowedOrigin) {
    return res.status(403).json({ success: false, error: 'Origin không được phép truy cập.' });
  }

  const GOOGLE_SCRIPT_URL =
    process.env.XENO_CLOUD_API_URL ||
    'https://script.google.com/macros/s/AKfycbw_7LwmAK4kH8JLY-KLEFXksnAn7EV6HgUfoHfBPFZa-xnoa5ylFXlMYHOWVAKkXzzp5A/exec';

  try {
    let rawIncoming = '';
    let bodyObj = {};
    if (typeof req.body === 'string') {
      rawIncoming = req.body;
      if (rawIncoming.length > 65536) {
        return res.status(413).json({ success: false, error: 'Payload quá lớn (tối đa 64KB).' });
      }
      try { bodyObj = JSON.parse(rawIncoming); } catch (e) { bodyObj = {}; }
    } else if (req.body && typeof req.body === 'object') {
      bodyObj = { ...req.body };
      if (JSON.stringify(bodyObj).length > 65536) {
        return res.status(413).json({ success: false, error: 'Payload quá lớn (tối đa 64KB).' });
      }
    }

    // BẢO MẬT P0: Luôn xóa mọi trường nội bộ do client tự chèn để chống giả mạo OAuth!
    delete bodyObj.google_user;
    delete bodyObj._proxy_secret;

    const action = String(bodyObj.action || '').toUpperCase().trim();

    // Xác thực chặt chẽ Google ID Token tại máy chủ Vercel cho action LOGIN_GOOGLE
    if (action === 'LOGIN_GOOGLE') {
      const credential = String(bodyObj.credential || '').trim();
      if (!credential) {
        return res.status(400).json({
          success: false,
          message: 'Thiếu mã xác thực Google (ID Token)!'
        });
      }

      const verifyRes = await fetch(
        'https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(credential)
      );
      if (!verifyRes.ok) {
        return res.status(401).json({
          success: false,
          message: 'Token Google không hợp lệ hoặc đã hết hạn!'
        });
      }

      const tokenInfo = await verifyRes.json();
      if (
        !tokenInfo ||
        !tokenInfo.email ||
        String(tokenInfo.email_verified) !== 'true' ||
        (EXPECTED_GOOGLE_CLIENT_ID && tokenInfo.aud !== EXPECTED_GOOGLE_CLIENT_ID)
      ) {
        return res.status(401).json({
          success: false,
          message: 'Xác thực danh tính Google không khớp ứng dụng (Invalid audience/email)!'
        });
      }

      bodyObj.google_user = {
        email: String(tokenInfo.email).trim().toLowerCase(),
        name: String(tokenInfo.name || tokenInfo.given_name || tokenInfo.email.split('@')[0]).trim(),
        picture: String(tokenInfo.picture || '').trim(),
        sub: String(tokenInfo.sub || '').trim(),
        verified: true
      };
      bodyObj._proxy_secret = PROXY_SECRET;
    }

    const rawBody = JSON.stringify(bodyObj);

    // Proxy ngầm từ máy chủ Vercel sang Google Apps Script
    const response = await fetch(GOOGLE_SCRIPT_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8'
      },
      body: rawBody,
      redirect: 'follow'
    });

    const data = await response.json();
    return res.status(200).json(data);
  } catch (error) {
    console.error('[API SYNC ERROR]:', error);
    return res.status(500).json({
      success: false,
      error: 'Lỗi đồng bộ Cloud Database: ' + error.message
    });
  }
}
