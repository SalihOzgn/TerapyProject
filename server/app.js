console.log("Sunucu Başlatılıyor...");
require("dotenv").config();
process.env.TZ = "Europe/Istanbul";
const db = require("./db");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const multer = require("multer");
const fs = require("fs");
const crypto = require("crypto");
const dns = require("dns");

// DNS çözümleme sırasını IPv4 öncelikli yap (Render ENETUNREACH hatası için kritik)
if (dns.setDefaultResultOrder) {
  dns.setDefaultResultOrder('ipv4first');
}

const JWT_SECRET = process.env.JWT_SECRET || "my_super_secret_key_123";

// Resend yapılandırması (SMTP Port engellemelerini aşmak için HTTP API)
// Lazy require: resend modülü require sırasında takılabiliyor
let resend = null;
const getResend = () => {
  if (resend !== null) return resend;
  if (!process.env.RESEND_API_KEY) {
    console.warn("UYARI: RESEND_API_KEY bulunamadı. E-posta gönderimi çalışmayacaktır.");
    return null;
  }
  try {
    const { Resend } = require("resend");
    resend = new Resend(process.env.RESEND_API_KEY);
  } catch (err) {
    console.warn("UYARI: resend modülü yüklenemedi. E-posta gönderimi çalışmayacaktır. Hata:", err.message);
    resend = false;
  }
  return resend || null;
};
// İlk kullanım anında yüklensin diye boot sırasında çağırmıyoruz
void getResend;

const express = require("express");
const path = require("path");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const cors = require("cors");
const { initWhatsAppBot, getStatus } = require("./whatsapp-bot");

const app = express();
const PORT = process.env.PORT || 3000;

app.use((req, res, next) => {
  console.log(`[REQUEST] ${req.method} ${req.url} - Host: ${req.headers.host}`);
  next();
});

// Render/Proxy güvenliği için trust proxy ayarı (Rate limit uyarısını çözer)
app.set("trust proxy", 1);

// Güvenlik: CORS (Cross-Origin Resource Sharing) - Sadece kendi domaininize izin verin
// Canlıya aldığınızda origin kısmına kendi web sitenizin URL'sini ekleyebilirsiniz. (Örn: 'https://psikolog-projesi.onrender.com')
app.use(cors({
  origin: "*", // Geliştirme aşamasında herkese açık, canlıda sadece kendi alan adınızı yazın.
  methods: ["GET", "POST", "PUT", "DELETE"],
  credentials: true
}));

// Güvenlik: HTTP Başlıklarını Korumak İçin Helmet
app.use(helmet({
  contentSecurityPolicy: false, // Frontend'de inline script veya harici resimler kullanıldığı için CSP'yi şimdilik esnek bırakıyoruz
}));

// Güvenlik: DDoS ve Brute Force Koruması (Rate Limiting)
const generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 dakika
  max: 1500, // Test aşamasında 429 hatasını önlemek için 150'den 1500'e çıkarıldı
  message: { error: "Çok fazla istek gönderdiniz. Lütfen daha sonra tekrar deneyin." },
  validate: { trustProxy: false, ip: false }
});

// Subdomain çıkarma fonksiyonu
const extractSubdomain = (req) => {
  const host = req.hostname;
  if (!host) return null;
  if (req.query && req.query.test_subdomain) {
    return req.query.test_subdomain;
  }
  if (host.includes('.localhost')) {
    const parts = host.split('.localhost');
    if (parts[0] !== 'localhost' && parts[0] !== '') return parts[0];
  } else if (host.includes('.loca.lt')) {
    const parts = host.split('.loca.lt');
    if (parts[0] !== 'fastterapi' && parts[0] !== '') return parts[0];
  } else if (host.includes('.serveo.net') || host.includes('.serveousercontent.com')) {
    const domainSuffix = host.includes('.serveo.net') ? '.serveo.net' : '.serveousercontent.com';
    const parts = host.split(domainSuffix);
    if (parts[0] !== 'fastterapi' && parts[0] !== '') return parts[0];
  } else {
    const parts = host.split('.');
    if (parts.length >= 3 && parts[0] !== 'www') {
      return parts[0];
    }
  }
  return null;
};

// Ana domainde Blog & Videolar ve Randevu sayfalarına; alt domainlerde Doktorlar sayfasına yönlendir
app.use((req, res, next) => {
  const subdomain = extractSubdomain(req);
  const cleanPath = req.path.toLowerCase();
  if (!subdomain) {
    if (cleanPath === '/blog.html' || cleanPath === '/blog') {
      return res.redirect(302, '/');
    }
    if (cleanPath === '/appointment.html' || cleanPath === '/appointment') {
      return res.redirect(302, '/doctors.html');
    }
  } else {
    // Alt domainlerde (klinik/uzman sitelerinde) Doktorlar sayfası kaldırıldı, ana sayfaya yönlendir
    if (cleanPath === '/doctors.html' || cleanPath === '/doctors') {
      return res.redirect(302, '/');
    }
  }
  next();
});

// JSON okumak için
app.use(express.static("public"));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Güvenlik: Girdi Temizleme (Sanitization) - XSS Koruması
// Kullanıcıdan gelen JSON verilerinin içindeki tehlikeli HTML etiketlerini (script vb.) temizler.
const sanitizeInput = (obj) => {
  for (let key in obj) {
    if (typeof obj[key] === 'string') {
      // Tehlikeli karakterleri zararsız HTML kodlarına dönüştür
      obj[key] = obj[key].replace(/</g, "&lt;").replace(/>/g, "&gt;");
    } else if (typeof obj[key] === 'object' && obj[key] !== null) {
      sanitizeInput(obj[key]);
    }
  }
};

app.use((req, res, next) => {
  if (req.body) sanitizeInput(req.body);
  if (req.query) sanitizeInput(req.query);
  if (req.params) sanitizeInput(req.params);
  next();
});

// Tüm API isteklerine genel sınır koy
app.use("/api/", generalLimiter);

// --- SAAS (MULTI-TENANT) MIDDLEWARE ---
app.use("/api/", async (req, res, next) => {
  const host = req.hostname;
  let subdomain = null;

  // EĞER SADECE TEST EDİLMEK İSTENİYORSA (Örn: ngrok/localtunnel ile ?test_subdomain=ahmet)
  if (req.query.test_subdomain) {
    subdomain = req.query.test_subdomain;
  } else if (host.includes('.localhost')) {
    const parts = host.split('.localhost');
    if (parts[0] !== 'localhost' && parts[0] !== '') subdomain = parts[0];
  } else if (host.includes('.loca.lt')) {
    // LocalTunnel Test Ortamı İçin (Ana domain fastterapi.loca.lt)
    const parts = host.split('.loca.lt');
    if (parts[0] !== 'fastterapi' && parts[0] !== '') subdomain = parts[0];
  } else if (host.includes('.serveo.net') || host.includes('.serveousercontent.com')) {
    // Serveo Test Ortamı İçin
    const domainSuffix = host.includes('.serveo.net') ? '.serveo.net' : '.serveousercontent.com';
    const parts = host.split(domainSuffix);
    if (parts[0] !== 'fastterapi' && parts[0] !== '') subdomain = parts[0];
  } else {
    // Canlı ortam (örn: mavi.fastterapi.com)
    const parts = host.split('.');
    if (parts.length >= 3 && parts[0] !== 'www') {
      subdomain = parts[0];
    }
  }

  // EĞER ALT DOMAİN YOKSA (Ana sitedeyiz demektir)
  if (!subdomain) {
    req.isMainDomain = true;
    req.clinic_id = 1; // Ana domain (Merkez Klinik) ID'si 1'dir
    return next();
  }

  // EĞER ALT DOMAİN VARSA (Klinik sitesindeyiz)
  try {
    const clinicRes = await db.query("SELECT id, name, is_active FROM clinics WHERE subdomain = $1", [subdomain]);
    
    if (clinicRes.rowCount > 0) {
      const clinic = clinicRes.rows[0];
      if (!clinic.is_active) {
        return res.status(403).json({ error: "Bu klinik hesabı dondurulmuştur." });
      }
      req.clinic_id = clinic.id;
      req.clinic_name = clinic.name;
      req.isMainDomain = false;
    } else {
      // Geçersiz subdomain yazıldıysa ana siteye yönlendirebiliriz veya hata verebiliriz
      return res.status(404).json({ error: "Böyle bir klinik bulunamadı." });
    }
  } catch (err) {
    console.error("SaaS Middleware Hatası:", err);
    return res.status(500).json({ error: "Sistem hatası" });
  }
  
  next();
});

// Süper Admin Yetki Kontrolü Middleware
async function authenticateSuperAdmin(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  
  if (!token) {
    console.error("Super Admin Auth Error: No token provided");
    return res.status(401).json({ error: "Erişim reddedildi. Token bulunamadı." });
  }

  jwt.verify(token, JWT_SECRET, async (err, decoded) => {
    if (err) {
      console.error("Super Admin Auth Error (JWT Verify):", err.message);
      return res.status(403).json({ error: "Oturum geçersiz veya süresi dolmuş. Lütfen tekrar giriş yapın." });
    }
    
    try {
      // Veritabanından GÜNCEL rolü kontrol et
      const userResult = await db.query("SELECT id, role, token_version FROM users WHERE id = $1", [decoded.id]);
      
      if (userResult.rows.length === 0) {
        console.error(`Super Admin Auth Error: User ID ${decoded.id} not found`);
        return res.status(403).json({ error: "Kullanıcı bulunamadı." });
      }

      const user = userResult.rows[0];

      if (user.role !== 'superadmin') {
        console.error(`Super Admin Auth Error: User ID ${decoded.id} is not a superadmin (Role: ${user.role})`);
        return res.status(403).json({ error: "Bu işlem için Süper Admin yetkisi gerekiyor." });
      }

      // Opsiyonel: token_version kontrolü (şifre değiştiyse eski tokenlar geçersiz olur)
      if (decoded.token_version !== undefined && user.token_version !== decoded.token_version) {
        console.error(`Super Admin Auth Error: Token version mismatch for user ${decoded.id}`);
        return res.status(403).json({ error: "Oturumunuz güncel değil. Lütfen tekrar giriş yapın." });
      }
      
      req.user = user;
      next();
    } catch (dbErr) {
      console.error("Super Admin Auth DB Error:", dbErr);
      return res.status(500).json({ error: "Yetki kontrolü sırasında hata oluştu." });
    }
  });
}

const QRCode = require('qrcode'); // Kütüphaneyi ekliyoruz

// WhatsApp QR Sayfası
app.get("/qr", async (req, res) => {
  const status = getStatus();
  let qrImage = '';
  
  if (status.qr) {
    try {
      qrImage = await QRCode.toDataURL(status.qr);
    } catch (err) {
      console.error("QR Image Error:", err);
    }
  }

  res.send(`
    <!DOCTYPE html>
    <html>
    <head>
      <title>WhatsApp Bot Bağlantısı</title>
      <meta http-equiv="refresh" content="5"> <!-- Sayfayı her 5 saniyede bir otomatik yenile -->
      <style>
        body { font-family: sans-serif; text-align: center; padding: 50px; background: #f0f2f5; }
        .card { background: white; padding: 30px; border-radius: 10px; display: inline-block; box-shadow: 0 2px 10px rgba(0,0,0,0.1); }
        .qr-img { margin: 20px auto; border: 10px solid white; border-radius: 5px; box-shadow: 0 0 5px rgba(0,0,0,0.1); }
        .status { margin-top: 20px; font-weight: bold; }
        .connected { color: #25d366; }
        .waiting { color: #ff9800; }
        .btn-refresh { margin-top: 20px; padding: 10px 20px; cursor: pointer; background: #25d366; color: white; border: none; border-radius: 5px; }
      </style>
    </head>
    <body>
      <div class="card">
        <h2>WhatsApp Bot Bağlantısı</h2>
        ${status.connected 
          ? '<h3 class="status connected">✅ BAĞLANTI BAŞARILI!</h3>' 
          : status.qr 
            ? '<p>Lütfen bu QR kodu telefonunuzdan taratın.</p><img class="qr-img" src="' + qrImage + '" width="300" /><div class="status waiting">QR kod okutulmayı bekliyor...</div>'
            : '<div class="status waiting">QR kod bekleniyor, lütfen sayfayı yenileyin...</div>'
        }
        <br/>
        <button class="btn-refresh" onclick="location.reload()">Sayfayı Yenile</button>
      </div>
    </body>
    </html>
  `);
});

// API Durum
app.get("/api/whatsapp/status", (req, res) => {
  res.json(getStatus());
});

db.query("SELECT current_database()", (err, res) => {
  if (err) console.error("DB Hata:", err);
  else {
    console.log("Bağli DB:", res.rows[0].current_database);
    // OTOMATIK SÜTUN KONTROLÜ (RENDER FIX)
    ensureColumnsExist();
  }
});

async function ensureColumnsExist() {
  try {
    console.log("Veritabanı sütun kontrolü yapılıyor...");

    // 0. Clinics Tablosu
    await db.query(`
      CREATE TABLE IF NOT EXISTS clinics (
        id SERIAL PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        subdomain VARCHAR(100) UNIQUE NOT NULL,
        is_active BOOLEAN DEFAULT true,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
    const clinicRes = await db.query("SELECT id FROM clinics WHERE id = 1");
    if (clinicRes.rowCount === 0) {
      await db.query(`INSERT INTO clinics (id, name, subdomain) VALUES (1, 'Merkez Klinik', 'merkez')`);
    }

    // Users tablosu kontrolü
    await db.query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        clinic_id INTEGER DEFAULT 1 REFERENCES clinics(id),
        name VARCHAR(100),
        surname VARCHAR(100),
        phone VARCHAR(20),
        email VARCHAR(100) NOT NULL,
        password VARCHAR(255) NOT NULL,
        role VARCHAR(20) DEFAULT 'user',
        token_version INTEGER DEFAULT 1,
        reset_token VARCHAR(255),
        reset_token_expiry TIMESTAMP,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(clinic_id, email)
      )
    `);
    
    // Users tablosu için eksik sütunlar (Render/Existing Table fix)
    await db.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS surname VARCHAR(100)`);
    await db.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS phone VARCHAR(20)`);
    await db.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_token VARCHAR(255)`);
    await db.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_token_expiry TIMESTAMP`);
    await db.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS token_version INTEGER DEFAULT 1`);
    await db.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS clinic_id INTEGER DEFAULT 1 REFERENCES clinics(id)`);
    
    try {
      await db.query(`ALTER TABLE users DROP CONSTRAINT IF EXISTS users_email_key;`);
      await db.query(`ALTER TABLE users ADD CONSTRAINT users_clinic_email_key UNIQUE(clinic_id, email);`);
    } catch(e){}

    // Diğer tablolar için clinic_id sütunları
    await db.query(`ALTER TABLE appointments ADD COLUMN IF NOT EXISTS clinic_id INTEGER DEFAULT 1 REFERENCES clinics(id)`);
    await db.query(`ALTER TABLE services ADD COLUMN IF NOT EXISTS clinic_id INTEGER DEFAULT 1 REFERENCES clinics(id)`);
    await db.query(`ALTER TABLE doctors ADD COLUMN IF NOT EXISTS clinic_id INTEGER DEFAULT 1 REFERENCES clinics(id)`);
    await db.query(`ALTER TABLE site_content ADD COLUMN IF NOT EXISTS clinic_id INTEGER DEFAULT 1 REFERENCES clinics(id)`);

    // Appointments tablosu için eksik sütunlar
    await db.query(`ALTER TABLE appointments ADD COLUMN IF NOT EXISTS user_id INTEGER`);

    // Site Content - site_title ve site_logo_url
    await db.query(`ALTER TABLE site_content ADD COLUMN IF NOT EXISTS whatsapp_number VARCHAR(20)`);
    await db.query(`ALTER TABLE site_content ADD COLUMN IF NOT EXISTS about_image TEXT`);
    await db.query(`ALTER TABLE site_content ADD COLUMN IF NOT EXISTS site_title TEXT`);
    await db.query(`ALTER TABLE site_content ADD COLUMN IF NOT EXISTS site_logo_url TEXT`);
    await db.query(`ALTER TABLE site_content ADD COLUMN IF NOT EXISTS contact_address TEXT`);
    await db.query(`ALTER TABLE site_content ADD COLUMN IF NOT EXISTS contact_phone VARCHAR(20)`);
    await db.query(`ALTER TABLE site_content ADD COLUMN IF NOT EXISTS contact_email VARCHAR(100)`);
    await db.query(`ALTER TABLE site_content ADD COLUMN IF NOT EXISTS working_hours TEXT`);
    // Doctors - bio
    await db.query(`ALTER TABLE doctors ADD COLUMN IF NOT EXISTS bio TEXT`);
    // Ensure ID=1 exists in site_content
    const res = await db.query("SELECT id FROM site_content WHERE id = 1 AND clinic_id = 1");
    if (res.rowCount === 0) {
      await db.query("INSERT INTO site_content (id, clinic_id, about_title) VALUES (1, 1, 'Hakkımızda') ON CONFLICT DO NOTHING");
    }

    // 7. clinic_requests (Bekleyen Doktor Başvuruları)
    await db.query(`
      CREATE TABLE IF NOT EXISTS clinic_requests (
        id SERIAL PRIMARY KEY,
        doctor_name VARCHAR(255) NOT NULL,
        doctor_title VARCHAR(255),
        email VARCHAR(100) NOT NULL,
        password VARCHAR(255) NOT NULL,
        subdomain VARCHAR(100) NOT NULL,
        phone VARCHAR(20),
        status VARCHAR(20) DEFAULT 'pending',
        tc_no VARCHAR(11),
        diploma_no VARCHAR(50),
        document_path TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);
    try { await db.query(`ALTER TABLE clinic_requests ADD COLUMN IF NOT EXISTS tc_no VARCHAR(11);`); } catch(e){}
    try { await db.query(`ALTER TABLE clinic_requests ADD COLUMN IF NOT EXISTS diploma_no VARCHAR(50);`); } catch(e){}
    try { await db.query(`ALTER TABLE clinic_requests ADD COLUMN IF NOT EXISTS document_path TEXT;`); } catch(e){}
    try { await db.query(`ALTER TABLE clinic_requests ADD COLUMN IF NOT EXISTS specialist_type VARCHAR(50) DEFAULT 'psychologist';`); } catch(e){}
    try { await db.query(`ALTER TABLE clinic_requests ADD COLUMN IF NOT EXISTS specialties TEXT;`); } catch(e){}
    try { await db.query(`ALTER TABLE clinics ADD COLUMN IF NOT EXISTS specialist_type VARCHAR(50) DEFAULT 'psychologist';`); } catch(e){}
    try { await db.query(`ALTER TABLE doctors ADD COLUMN IF NOT EXISTS specialist_type VARCHAR(50) DEFAULT 'psychologist';`); } catch(e){}
    try { await db.query(`ALTER TABLE doctors ADD COLUMN IF NOT EXISTS specialties TEXT;`); } catch(e){}
    try { await db.query(`ALTER TABLE site_content ADD COLUMN IF NOT EXISTS specialist_type VARCHAR(50) DEFAULT 'psychologist';`); } catch(e){}

    await db.query(`
      CREATE TABLE IF NOT EXISTS diet_measurements (
        id SERIAL PRIMARY KEY,
        clinic_id INTEGER REFERENCES clinics(id) ON DELETE CASCADE,
        patient_name VARCHAR(255) NOT NULL,
        patient_email VARCHAR(255),
        patient_phone VARCHAR(50),
        measurement_date DATE DEFAULT CURRENT_DATE,
        weight DECIMAL(5, 2),
        height DECIMAL(5, 2),
        bmi DECIMAL(4, 1),
        body_fat DECIMAL(4, 1),
        waist DECIMAL(5, 2),
        hip DECIMAL(5, 2),
        chest DECIMAL(5, 2),
        target_calories INTEGER,
        diet_notes TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);
    try { await db.query(`ALTER TABLE diet_measurements ADD COLUMN IF NOT EXISTS user_id INTEGER REFERENCES users(id) ON DELETE SET NULL;`); } catch(e){}
    try { await db.query(`ALTER TABLE diet_measurements ADD COLUMN IF NOT EXISTS title VARCHAR(255);`); } catch(e){}
    try { await db.query(`ALTER TABLE diet_measurements ADD COLUMN IF NOT EXISTS water_target VARCHAR(100);`); } catch(e){}
    try { await db.query(`ALTER TABLE diet_measurements ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT TRUE;`); } catch(e){}

    // --- FINANSAL TABLOLAR VE KOLONLAR ---
    try { await db.query(`ALTER TABLE clinics ADD COLUMN IF NOT EXISTS balance DECIMAL(12, 2) DEFAULT 0.00;`); } catch(e){}
    try { await db.query(`ALTER TABLE clinics ADD COLUMN IF NOT EXISTS commission_balance DECIMAL(12, 2) DEFAULT 0.00;`); } catch(e){}
    try { await db.query(`ALTER TABLE clinics ADD COLUMN IF NOT EXISTS commission_rate DECIMAL(5, 2) DEFAULT 5.00;`); } catch(e){}

    await db.query(`
      CREATE TABLE IF NOT EXISTS transactions (
        id SERIAL PRIMARY KEY,
        clinic_id INTEGER REFERENCES clinics(id) ON DELETE CASCADE,
        appointment_id INTEGER REFERENCES appointments(id) ON DELETE CASCADE,
        amount DECIMAL(12, 2) NOT NULL,
        commission DECIMAL(12, 2) NOT NULL,
        doctor_share DECIMAL(12, 2) NOT NULL,
        type VARCHAR(50) DEFAULT 'earning',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await db.query(`
      CREATE TABLE IF NOT EXISTS withdrawals (
        id SERIAL PRIMARY KEY,
        clinic_id INTEGER REFERENCES clinics(id) ON DELETE CASCADE,
        amount DECIMAL(12, 2) NOT NULL,
        bank_name VARCHAR(100) NOT NULL,
        iban VARCHAR(34) NOT NULL,
        account_holder VARCHAR(100) NOT NULL,
        status VARCHAR(20) DEFAULT 'pending',
        requested_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        processed_at TIMESTAMP
      );
    `);
    await db.query(`
      CREATE TABLE IF NOT EXISTS reviews (
        id SERIAL PRIMARY KEY,
        clinic_id INTEGER REFERENCES clinics(id) ON DELETE CASCADE,
        appointment_id INTEGER UNIQUE REFERENCES appointments(id) ON DELETE CASCADE,
        rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
        comment TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // --- SÜPER ADMİN TANIMLAMA ---
    // slh.ozgen@gmail.com adresini sistem genelinde Süper Admin yapar.
    await db.query(`
      UPDATE users 
      SET role = 'superadmin' 
      WHERE email = 'slh.ozgen@gmail.com'
    `);
    
    console.log("Veritabanı sütunları doğrulandı ve Süper Admin kontrolü yapıldı.");
  } catch (err) {
    console.error("Sütun doğrulama hatası:", err.message);
  }
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, "public/uploads/");
  },

  filename: (req, file, cb) => {
    cb(null, Date.now() + path.extname(file.originalname));
  },
});

// Güvenlik: Yalnızca Resim Dosyalarına İzin Veren Filtre
const imageFilter = (req, file, cb) => {
  console.log("Gelen Dosya Tipi:", file.mimetype, "Uzantı:", path.extname(file.originalname));
  const allowedTypes = /jpeg|jpg|png|webp|gif|avif/;
  const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
  const mimetype = allowedTypes.test(file.mimetype.toLowerCase());

  if (mimetype && extname) {
    return cb(null, true);
  }
  cb(new Error(`Güvenlik İhlali: Gelen dosya tipi (${file.mimetype}) desteklenmiyor. Sadece .png, .jpg, .jpeg, .webp, .avif yüklenebilir!`));
};

const upload = multer({ 
  storage: storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // Güvenlik: Maksimum 5MB limit
  fileFilter: imageFilter
});

const mediaFilter = (req, file, cb) => {
  console.log("Gelen Medya Tipi:", file.mimetype, "Uzantı:", path.extname(file.originalname));
  const allowedTypes = /jpeg|jpg|png|webp|gif|avif|mp4|webm|ogg|mov|avi|mkv/;
  const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
  const mimetype = allowedTypes.test(file.mimetype.toLowerCase()) || file.mimetype.startsWith('video/') || file.mimetype.startsWith('image/');

  if (mimetype && extname) {
    return cb(null, true);
  }
  cb(new Error(`Gelen dosya tipi (${file.mimetype}) desteklenmiyor. Lütfen geçerli bir resim veya video (.mp4, .webm, .mov) yükleyin!`));
};

const uploadMedia = multer({ 
  storage: storage,
  limits: { 
    fileSize: 300 * 1024 * 1024, // 300MB limit for videos & images
    fieldSize: 50 * 1024 * 1024
  },
  fileFilter: mediaFilter
});

const handleBlogUpload = (req, res, next) => {
  console.log("Gelen istek boyutu (Content-Length):", req.headers['content-length']);
  uploadMedia.any()(req, res, (err) => {
    if (err) {
      console.error("Multer yükleme uyarısı/hatası:", err.message);

      if (err.message && err.message.includes("Unexpected end of form")) {
        console.log("Mevcut req.body:", req.body);
        console.log("Mevcut req.files:", req.files ? req.files.length : 0, "dosya");
        if (req.body && (req.body.title || (req.files && req.files.length > 0))) {
          console.log("Form ve dosyalar başarıyla alındı, beklenmeyen akış sonu uyarısı yoksayıldı.");
          return next();
        }
        const cl = req.headers['content-length'];
        if (cl === '0' || cl === 0) {
          return res.status(400).json({ error: "Tarayıcınız boş bir istek gönderdi (0 bayt). Lütfen seçtiğiniz videonun bozuk olmadığından, başka bir programda açık olmadığından emin olun veya farklı bir tarayıcı kullanın." });
        }
        return res.status(400).json({ error: "Video yükleme akışı yarıda kesildi. Lütfen dosyayı tekrar seçip gönderin." });
      }

      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ error: "Yüklediğiniz video veya resim dosyasının boyutu çok büyük (Maksimum 300MB)." });
      }
      return res.status(400).json({ error: "Dosya yükleme hatası: " + (err.message || "Dosya aktarımı tamamlanamadı.") });
    }
    next();
  });
};

// JSON okumak için
app.use(express.static("public"));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Public klasörünü aç
app.use(express.static(path.join(__dirname, "../public")));

// JWT Admin Authentication Middleware
async function authenticateAdmin(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  
  if (!token) return res.status(401).json({ error: "Erişim reddedildi. Lütfen giriş yapın." });

  jwt.verify(token, JWT_SECRET, async (err, decoded) => {
    if (err) return res.status(403).json({ error: "Geçersiz veya süresi dolmuş oturum." });
    
    try {
      // Veritabanından kullanıcıyı ve token_version bilgisini kontrol et
      const userResult = await db.query("SELECT id, role, clinic_id, token_version FROM users WHERE id = $1", [decoded.id]);
      
      if (userResult.rows.length === 0) {
        return res.status(403).json({ error: "Kullanıcı bulunamadı." });
      }

      const user = userResult.rows[0];

      // KRİTİK GÜVENLİK: Kullanıcı bu kliniğe mi ait? (SÜPER ADMİN DEĞİLSE)
      if (user.role !== 'superadmin' && user.clinic_id !== req.clinic_id) {
        return res.status(403).json({ error: "Bu kliniğin admin paneline erişim yetkiniz yok." });
      }

      // Eğer JWT içindeki token_version veritabanındakinden farklıysa (şifre değişmişse) girişi reddet
      if (user.token_version !== decoded.token_version) {
        return res.status(403).json({ error: "Şifreniz değiştirildiği için oturumunuz sonlandırıldı. Lütfen tekrar giriş yapın." });
      }

      if (user.role !== 'admin' && user.role !== 'superadmin') {
        return res.status(403).json({ error: "Bu işlem için admin yetkisi gerekiyor." });
      }
      
      req.user = user;
      next();
    } catch (dbErr) {
      console.error("Middleware DB Hatası:", dbErr);
      return res.status(500).json({ error: "Kimlik doğrulaması sırasında bir hata oluştu." });
    }
  });
}

// JWT User Authentication Middleware (Regular Users)
async function authenticateUser(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  
  if (!token) return res.status(401).json({ error: "Erişim reddedildi. Lütfen giriş yapın." });

  jwt.verify(token, JWT_SECRET, async (err, decoded) => {
    if (err) return res.status(403).json({ error: "Geçersiz veya süresi dolmuş oturum." });
    
    try {
      const userResult = await db.query("SELECT id, name, surname, email, phone, role, clinic_id, token_version FROM users WHERE id = $1", [decoded.id]);
      
      if (userResult.rows.length === 0) {
        return res.status(403).json({ error: "Kullanıcı bulunamadı." });
      }

      const user = userResult.rows[0];

      // Kullanıcı bu kliniğe mi ait?
      if (user.clinic_id !== req.clinic_id) {
        return res.status(403).json({ error: "Bu kliniğe erişim yetkiniz yok." });
      }

      if (user.token_version !== decoded.token_version) {
        return res.status(403).json({ error: "Şifreniz değiştirildiği için oturumunuz sonlandırıldı. Lütfen tekrar giriş yapın." });
      }
      
      req.user = user;
      next();
    } catch (dbErr) {
      console.error("Middleware DB Hatası:", dbErr);
      return res.status(500).json({ error: "Kimlik doğrulaması sırasında bir hata oluştu." });
    }
  });
}

// Ana sayfa
app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "../public/index.html"));
});

// Server başlat
// ==========================================
// APPOINTMENTS API
// ==========================================

// Danışanın ilk sefere özel ön görüşme hakkını kontrol et (Yalnızca Diyetisyen alt domainleri için)
app.get("/api/appointments/check-eligibility", async (req, res) => {
  try {
    const { phone, email, userId } = req.query;

    // 1. Klinik tipini doğrula (yalnızca diyetisyen klinikleri)
    const clinicRes = await db.query(
      "SELECT id, specialist_type FROM clinics WHERE id = $1",
      [req.clinic_id]
    );
    const specialistType = clinicRes.rows[0]?.specialist_type || "psychologist";
    const isDietitian = specialistType === "dietitian";

    if (!isDietitian) {
      return res.json({
        eligible: false,
        is_dietitian: false,
        reason: "Ön görüşme yalnızca diyetisyen klinikleri için geçerlidir."
      });
    }

    // Telefon veya e-posta girilmediyse henüz kontrol edilemez ama diyetisyen olduğunu bildir
    const cleanPhone = (phone || "").replace(/\D/g, "");
    const cleanEmail = (email || "").trim().toLowerCase();
    const uId = userId ? parseInt(userId) : null;

    if (!cleanPhone && !cleanEmail && !uId) {
      return res.json({
        eligible: true,
        is_dietitian: true,
        is_first_time: true,
        max_duration: 20
      });
    }

    // 2. Bu klinikte daha önce iptal edilmemiş randevu var mı kontrol et
    const checkRes = await db.query(`
      SELECT id, appointment_date, status FROM appointments
      WHERE clinic_id = $1 
        AND (status IS NULL OR status != 'İptal Edildi')
        AND (
          ($2 != '' AND REGEXP_REPLACE(patient_phone, '\\D', '', 'g') LIKE '%' || $2 || '%')
          OR ($3 != '' AND LOWER(TRIM(patient_email)) = $3)
          OR ($4::integer IS NOT NULL AND user_id = $4)
        )
      LIMIT 1
    `, [req.clinic_id, cleanPhone ? cleanPhone.slice(-10) : '', cleanEmail, uId]);

    const isFirstTime = checkRes.rowCount === 0;

    res.json({
      eligible: isFirstTime,
      is_first_time: isFirstTime,
      is_dietitian: true,
      max_duration: 20,
      reason: isFirstTime 
        ? "İlk randevunuza özel 20 dakikalık ücretsiz ön görüşmeden faydalanabilirsiniz."
        : "Bu klinikten daha önce randevu aldığınız tespit edildi. İlk sefere özel ön görüşme yalnızca yeni danışanlar için geçerlidir."
    });
  } catch (err) {
    console.error("Check eligibility error:", err);
    res.status(500).json({ error: "Uygunluk kontrolü yapılamadı." });
  }
});

// Randevu Al (POST) - Ödeme sonrası gerçek kayıt
app.post("/api/appointments", async (req, res) => {
  // ANA SİTEDEN RANDEVU ALINMAYACAK (req.isMainDomain veya req.clinic_id === 1 kontrolü)
  if (req.clinic_id === 1) {
    return res.status(403).json({ error: "Ana siteden randevu alınamamaktadır. Lütfen ilgili doktorun sayfasını ziyaret edin." });
  }

  const { 
    patientName, 
    patientPhone, 
    patientEmail, 
    service, 
    therapist, 
    selectedDateTime, 
    userId, 
    service_price,
    is_preliminary,
    duration 
  } = req.body;

  if (!patientName || !patientPhone || !service || !therapist || !selectedDateTime) {
    return res.status(400).json({ error: "Lütfen gerekli tüm alanları doldurun." });
  }

  try {
    // Seçilen hizmetin ön görüşme olup olmadığını veritabanından da teyit et
    const serviceRes = await db.query(
      "SELECT id, title, price, is_preliminary, duration FROM services WHERE id = $1 AND clinic_id = $2", 
      [service, req.clinic_id]
    );
    const serviceData = serviceRes.rows[0] || {};
    
    const isPreliminaryBooking = Boolean(is_preliminary || serviceData.is_preliminary);

    // Eğer Ön Görüşme ise:
    let finalDuration = 60;
    let finalPrice = service_price !== undefined && service_price !== null ? service_price : (serviceData.price || 0);

    if (isPreliminaryBooking) {
      // 1. Klinik tipini doğrula (yalnızca diyetisyen)
      const clinicRes = await db.query("SELECT specialist_type FROM clinics WHERE id = $1", [req.clinic_id]);
      const specType = clinicRes.rows[0]?.specialist_type || 'psychologist';
      if (specType !== 'dietitian') {
        return res.status(400).json({ error: "Ön görüşme randevusu yalnızca diyetisyen klinikleri için geçerlidir." });
      }

      // 2. Süre kontrolü: En fazla 20 dakika olmalı!
      const requestedDuration = parseInt(duration) || serviceData.duration || 20;
      if (requestedDuration > 20) {
        return res.status(400).json({ error: "Diyetisyen ön görüşme süresi 20 dakikadan fazla olamaz." });
      }
      finalDuration = Math.min(requestedDuration, 20); // Maksimum 20 dakika

      // 3. İlk defa randevu alıp almadığını KESİN kontrol et
      const cleanPhone = (patientPhone || "").replace(/\D/g, "");
      const cleanEmail = (patientEmail || "").trim().toLowerCase();
      const uId = userId ? parseInt(userId) : null;

      const previousAppRes = await db.query(`
        SELECT id FROM appointments
        WHERE clinic_id = $1 
          AND (status IS NULL OR status != 'İptal Edildi')
          AND (
            ($2 != '' AND REGEXP_REPLACE(patient_phone, '\\D', '', 'g') LIKE '%' || $2 || '%')
            OR ($3 != '' AND LOWER(TRIM(patient_email)) = $3)
            OR ($4::integer IS NOT NULL AND user_id = $4)
          )
        LIMIT 1
      `, [req.clinic_id, cleanPhone ? cleanPhone.slice(-10) : '', cleanEmail, uId]);

      if (previousAppRes.rowCount > 0) {
        return res.status(400).json({ 
          error: "İlk sefere özel 20 dakikalık ön görüşme randevusu yalnızca bu klinikten ilk defa randevu alan danışanlar için geçerlidir. Daha önce randevunuz bulunduğu için lütfen standart hizmetlerimizden birini seçiniz." 
        });
      }

      finalPrice = 0.00; // Ön görüşme ilk sefer ücretsizdir
    } else {
      finalDuration = parseInt(duration) || serviceData.duration || 60;
    }

    const result = await db.query(
      `INSERT INTO appointments (clinic_id, patient_name, patient_phone, patient_email, service_id, doctor_id, appointment_date, user_id, price, is_preliminary, duration)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING *`,
      [req.clinic_id, patientName, patientPhone, patientEmail, service, therapist, selectedDateTime, userId || null, finalPrice, isPreliminaryBooking, finalDuration]
    );
    res.json({ message: "Randevunuz başarıyla oluşturuldu.", appointment: result.rows[0] });
  } catch (err) {
    console.error("Randevu oluşturma hatası (DB):", err);
    res.status(500).json({ error: "Randevu oluşturulamadı." });
  }
});

// Takvim İçin Dolu Saatleri Getir (GET - Müşteriler İçin)
app.get("/api/appointments/booked", async (req, res) => {
  try {
    const result = await db.query(
      `SELECT appointment_date, duration, is_preliminary FROM appointments WHERE clinic_id = $1 AND (status IS NULL OR status != 'İptal Edildi')`, 
      [req.clinic_id]
    );
    const bookedEvents = result.rows.map(row => {
      const start = new Date(row.appointment_date);
      const durationMinutes = row.duration || (row.is_preliminary ? 20 : 60);
      const end = new Date(start.getTime() + durationMinutes * 60 * 1000);
      return {
        title: row.is_preliminary ? "Dolu (Ön Görüşme - 20 Dk)" : "Dolu",
        start: start.toISOString(),
        end: end.toISOString(),
        color: "#ff0000", // Kırmızı renk
        textColor: "#ffffff",
        overlap: false // Diğer seçimlerin bunun üzerine binmesini engeller
      };
    });
    res.json(bookedEvents);
  } catch (err) {
    console.error("Dolu saatleri getirme hatası:", err);
    res.status(500).json({ error: "Dolu saatler getirilemedi." });
  }
});

// Tüm Randevuları Getir (GET - Admin İçin)
app.get("/api/appointments", authenticateAdmin, async (req, res) => {
  try {
    const result = await db.query(`
      SELECT 
        a.id, a.patient_name, a.patient_phone, a.patient_email, a.appointment_date,
        a.status, a.created_at, a.price, a.is_preliminary, a.duration,
        s.title as service_name,
        d.full_name as doctor_name
      FROM appointments a
      LEFT JOIN services s ON a.service_id = s.id
      LEFT JOIN doctors d ON a.doctor_id = d.id
      WHERE a.clinic_id = $1
      ORDER BY a.appointment_date DESC
    `, [req.clinic_id]);
    res.json(result.rows);
  } catch (err) {
    console.error("Randevuları getirme hatası:", err);
    res.status(500).json({ error: "Randevular getirilemedi." });
  }
});

// Randevu Durumunu Güncelle (PUT - Admin İçin)
app.put("/api/appointments/:id/status", authenticateAdmin, async (req, res) => {
  const { id } = req.params;
  const { status } = req.body;
  try {
    // 1. Mevcut randevu bilgisini al (eski durumu kontrol etmek için)
    const oldAppRes = await db.query(
      "SELECT * FROM appointments WHERE id = $1 AND clinic_id = $2",
      [id, req.clinic_id]
    );
    if (oldAppRes.rowCount === 0) {
      return res.status(404).json({ error: "Randevu bulunamadı veya yetkiniz yok" });
    }
    const oldApp = oldAppRes.rows[0];
    const oldStatus = oldApp.status || "Bekliyor";

    await db.query("BEGIN");

    // 2. Durumu güncelle
    const result = await db.query(
      "UPDATE appointments SET status = $1 WHERE id = $2 AND clinic_id = $3 RETURNING *",
      [status, id, req.clinic_id]
    );
    const updatedApp = result.rows[0];

    // 3. Finansal Bakiye İşlemleri
    if (oldStatus !== "Tamamlandı" && status === "Tamamlandı") {
      // Tamamlandı konumuna geçtiğinde para ekle
      const txCheck = await db.query("SELECT id FROM transactions WHERE appointment_id = $1", [id]);
      if (txCheck.rowCount === 0) {
        let price = updatedApp.price ? parseFloat(updatedApp.price) : 0;

        // Fiyat girilmemişse hizmet fiyatına başvur
        if (!price && updatedApp.service_id) {
          const serviceRes = await db.query("SELECT price FROM services WHERE id = $1", [updatedApp.service_id]);
          if (serviceRes.rowCount > 0 && serviceRes.rows[0].price) {
            price = parseFloat(serviceRes.rows[0].price);
          }
        }

        if (price > 0) {
          // Kliniğin özel komisyon oranını çek (Tanımlı değilse varsayılan 5.00)
          const clinicRateRes = await db.query("SELECT commission_rate FROM clinics WHERE id = $1", [updatedApp.clinic_id]);
          const commissionRate = parseFloat(clinicRateRes.rows[0]?.commission_rate || 5.00);

          const commission = price * (commissionRate / 100.0);
          const doctorShare = price * ((100.0 - commissionRate) / 100.0);

          // İşlem (Transaction) kaydı oluştur
          await db.query(
            `INSERT INTO transactions (clinic_id, appointment_id, amount, commission, doctor_share, type)
             VALUES ($1, $2, $3, $4, $5, 'earning')`,
            [updatedApp.clinic_id, id, price, commission, doctorShare]
          );

          // Doktorun kliniğine bakiye ekle (Doktor payı)
          await db.query(
            "UPDATE clinics SET balance = balance + $1 WHERE id = $2",
            [doctorShare, updatedApp.clinic_id]
          );

          // Süper Admin hesabına komisyon ekle (clinic_id = 1)
          await db.query(
            "UPDATE clinics SET commission_balance = commission_balance + $1 WHERE id = 1",
            [commission]
          );
        }
      }
    } else if (oldStatus === "Tamamlandı" && status !== "Tamamlandı") {
      // Durum Tamamlandı iken başka bir duruma çevrilirse bakiyeleri düşür
      const txRes = await db.query("SELECT * FROM transactions WHERE appointment_id = $1", [id]);
      if (txRes.rowCount > 0) {
        const tx = txRes.rows[0];

        // Doktor bakiyesinden geri düş
        await db.query(
          "UPDATE clinics SET balance = balance - $1 WHERE id = $2",
          [tx.doctor_share, tx.clinic_id]
        );

        // Süper Admin komisyonundan geri düş
        await db.query(
          "UPDATE clinics SET commission_balance = commission_balance - $1 WHERE id = 1",
          [tx.commission]
        );

        // İşlem kaydını sil
        await db.query("DELETE FROM transactions WHERE id = $1", [tx.id]);
      }
    }

    await db.query("COMMIT");
    res.json(updatedApp);
  } catch (err) {
    await db.query("ROLLBACK");
    console.error(err);
    res.status(500).json({ error: "Durum güncellenemedi" });
  }
});

// Randevu Sil (DELETE - Admin İçin)
app.delete("/api/appointments/:id", authenticateAdmin, async (req, res) => {
  const { id } = req.params;
  try {
    const appRes = await db.query(
      "SELECT * FROM appointments WHERE id = $1 AND clinic_id = $2",
      [id, req.clinic_id]
    );
    if (appRes.rowCount === 0) return res.status(404).json({ error: "Randevu bulunamadı veya yetkiniz yok" });
    const appData = appRes.rows[0];

    await db.query("BEGIN");

    if (appData.status === "Tamamlandı") {
      const txRes = await db.query("SELECT * FROM transactions WHERE appointment_id = $1", [id]);
      if (txRes.rowCount > 0) {
        const tx = txRes.rows[0];

        // Doktor bakiyesinden geri düş
        await db.query(
          "UPDATE clinics SET balance = balance - $1 WHERE id = $2",
          [tx.doctor_share, tx.clinic_id]
        );

        // Süper admin komisyonundan geri düş
        await db.query(
          "UPDATE clinics SET commission_balance = commission_balance - $1 WHERE id = 1",
          [tx.commission]
        );

        // İşlemi sil
        await db.query("DELETE FROM transactions WHERE id = $1", [tx.id]);
      }
    }

    await db.query("DELETE FROM appointments WHERE id = $1 AND clinic_id = $2", [id, req.clinic_id]);

    await db.query("COMMIT");
    res.json({ message: "Randevu silindi." });
  } catch (err) {
    await db.query("ROLLBACK");
    console.error(err);
    res.status(500).json({ error: "Randevu silinemedi" });
  }
});

// ==========================================
// TRANSLATION API (AUTO-TRANSLATE)
// ==========================================

app.post("/api/translate", async (req, res) => {
  const { text, target } = req.body;

  if (!text) return res.status(400).json({ error: "Text is required" });

  try {
    const { translate } = require("google-translate-api-x");
    const result = await translate(text, { to: target || 'en' });
    const translatedText = result.text;

    // Cache it in the en.json file automatically
    if (target === 'en' || !target) {
      const enPath = path.join(__dirname, "../public/assets/locales/en.json");
      if (fs.existsSync(enPath)) {
        const enData = JSON.parse(fs.readFileSync(enPath, 'utf8'));
        if (!enData[text]) {
          enData[text] = translatedText;
          fs.writeFileSync(enPath, JSON.stringify(enData, null, 2));
        }
      }
    }

    res.json({ translatedText });
  } catch (err) {
    console.error("Translation Error:", err);
    res.status(500).json({ error: "Translation failed" });
  }
});

// --- DOKTOR VE DİYETİSYEN KAYIT BAŞVURUSU (Açık API) ---
app.post("/api/doctor-signup", upload.single("document"), async (req, res) => {
  const { name, title, email, password, subdomain, phone, tc_no, diploma_no, specialist_type, specialties } = req.body;
  const document_path = req.file ? `/uploads/${req.file.filename}` : null;

  if (!name || !email || !password || !subdomain || !tc_no || !diploma_no || !document_path) {
    return res.status(400).json({ error: "Lütfen zorunlu alanları doldurun ve belgenizi yükleyin." });
  }

  try {
    // 1. Subdomain kontrolü (Mevcut kliniklerde var mı?)
    const clinicCheck = await db.query("SELECT id FROM clinics WHERE subdomain = $1", [subdomain.toLowerCase().trim()]);
    if (clinicCheck.rowCount > 0) {
      return res.status(400).json({ error: "Bu subdomain zaten kullanımda." });
    }

    // 2. Email kontrolü (Mevcut isteklerde veya kullanıcılarda var mı?)
    const userCheck = await db.query("SELECT id FROM users WHERE email = $1", [email]);
    if (userCheck.rowCount > 0) {
      return res.status(400).json({ error: "Bu e-posta adresi zaten kayıtlı." });
    }

    const requestCheck = await db.query("SELECT id FROM clinic_requests WHERE email = $1 AND status = 'pending'", [email]);
    if (requestCheck.rowCount > 0) {
      return res.status(400).json({ error: "Bu e-posta adresi ile zaten bekleyen bir başvurunuz bulunuyor." });
    }

    // 3. Şifre Hashleme
    const hashedPassword = await bcrypt.hash(password, 10);

    const finalSpecialistType = specialist_type === 'dietitian' ? 'dietitian' : 'psychologist';
    const defaultTitle = finalSpecialistType === 'dietitian' ? 'Uzman Diyetisyen' : 'Uzman Terapist';

    // 4. İsteği Kaydet
    await db.query(
      "INSERT INTO clinic_requests (doctor_name, doctor_title, email, password, subdomain, phone, tc_no, diploma_no, document_path, specialist_type, specialties) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)",
      [name, title || defaultTitle, email, hashedPassword, subdomain.toLowerCase().trim(), phone || null, tc_no, diploma_no, document_path, finalSpecialistType, specialties || null]
    );

    res.status(201).json({ message: "Başvurunuz başarıyla alındı. Süper admin onayından sonra size bilgi verilecektir." });
  } catch (err) {
    console.error("Doctor/Dietitian Signup Request Error:", err);
    res.status(500).json({ error: "Başvuru sırasında bir hata oluştu." });
  }
});

// --- SUPER ADMIN API (Klinik ve Admin Yönetimi) ---

// Bekleyen klinik başvurularını listele
app.get("/api/super-admin/clinic-requests", authenticateSuperAdmin, async (req, res) => {
  try {
    const result = await db.query("SELECT * FROM clinic_requests WHERE status = 'pending' ORDER BY created_at DESC");
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: "Başvurular listelenemedi." });
  }
});

// Başvuruyu onayla (Klinik oluştur)
app.post("/api/super-admin/approve-request/:id", authenticateSuperAdmin, async (req, res) => {
  const { id } = req.params;

  try {
    const requestRes = await db.query("SELECT * FROM clinic_requests WHERE id = $1 AND status = 'pending'", [id]);
    if (requestRes.rowCount === 0) return res.status(404).json({ error: "Başvuru bulunamadı." });

    const reqData = requestRes.rows[0];
    const isDietitian = reqData.specialist_type === 'dietitian';

    await db.query("BEGIN");

    // 1. Kliniği oluştur
    const clinicResult = await db.query(
      "INSERT INTO clinics (name, subdomain, specialist_type) VALUES ($1, $2, $3) RETURNING id",
      [reqData.doctor_name, reqData.subdomain, reqData.specialist_type || 'psychologist']
    );
    const clinicId = clinicResult.rows[0].id;

    // 2. Admin kullanıcısını oluştur (Zaten hashli şifre geliyor)
    await db.query(
      "INSERT INTO users (clinic_id, name, email, password, phone, role) VALUES ($1, $2, $3, $4, $5, 'admin')",
      [clinicId, reqData.doctor_name, reqData.email, reqData.password, reqData.phone]
    );

    // 3. Doktor / Diyetisyen profilini oluştur
    const defaultBio = isDietitian
      ? 'Merhaba! Sağlıklı, dengeli ve sürdürülebilir beslenme hedeflerinize bilimsel ve kişiye özel yöntemlerle ulaşmanız için buradayım.'
      : 'Merhaba, web siteme hoş geldiniz!';

    await db.query(
      "INSERT INTO doctors (clinic_id, full_name, title, email, phone, is_active, bio, specialist_type, specialties) VALUES ($1, $2, $3, $4, $5, true, $6, $7, $8)",
      [clinicId, reqData.doctor_name, reqData.doctor_title, reqData.email, reqData.phone, defaultBio, reqData.specialist_type || 'psychologist', reqData.specialties || null]
    );

    // 4. Site içeriğini başlat (Diyetisyen veya Psikoloğa göre özelleştirilmiş)
    if (isDietitian) {
      await db.query(
        `INSERT INTO site_content (
          clinic_id, site_title, about_title, about_text, about_image,
          feature_title1, feature_title2, feature_title3,
          feature_desc1, feature_desc2, feature_desc3,
          feature1, feature2, feature3, feature4,
          site_logo_url, whatsapp_number, specialist_type
        ) VALUES ($1, $2, 'Sağlıklı Beslenme ve Yaşam', 'Kişiye özel beslenme programları, metabolizma analizi ve sürdürülebilir alışkanlıklar ile hedeflerinize güvenle ulaşın. Yasaksız ve bilimsel beslenme ilkeleriyle yanınızdayım.', './assets/images/about-banner.png',
          'Kişisel Menü', 'Haftalık Takip', 'Ölçüm & Analiz',
          'Kan tahlili ve yaşam tarzınıza özel hazırlanan dengeli listeler.', 'Düzenli motivasyon ve haftalık ölçüm güncellemeleri.', 'VKİ, yağ ve kas dengesi odaklı ilerleme takibi.',
          'Lisanslı Diyetisyen', 'Kişiye Özel Beslenme', 'Sürdürülebilir Diyet', 'Sürekli İletişim',
          './assets/images/fast-terapi-logo.png', $3, 'dietitian'
        )`,
        [clinicId, reqData.doctor_name, reqData.phone]
      );

      // Diyetisyene özel başlangıç hizmetlerini ekle
      await db.query(
        `INSERT INTO services (clinic_id, title, dsc, price, image_path, is_preliminary, duration) VALUES
         ($1, 'İlk Seans Ön Görüşmesi (20 Dk)', 'İlk defa randevu alacak danışanlara özel 20 dakikalık ücretsiz tanışma ve ihtiyaç analizi görüşmesi.', 0.00, './assets/images/service-1.png', true, 20),
         ($1, 'Online Beslenme & Diyet Danışmanlığı', 'Kişiye özel haftalık beslenme listesi, WhatsApp soru-cevap desteği ve haftalık tartı kontrolü.', 750.00, './assets/images/service-1.png', false, 60),
         ($1, 'Kilo Alma & Verme Programı', 'Metabolizma hızınıza ve hedeflerinize uygun, yasaksız ve dengeli beslenme takvimi.', 850.00, './assets/images/service-2.png', false, 60),
         ($1, 'Sporcu Beslenmesi & Performans', 'Antrenman öncesi-sonrası makro hesaplamaları ve performans artırıcı dengeli menüler.', 950.00, './assets/images/service-3.png', false, 60),
         ($1, 'Hastalıklarda Tıbbi Beslenme', 'İnsülin direnci, diyabet, PCOS, tiroid ve sindirim dostu eliminasyon planı.', 900.00, './assets/images/service-4.png', false, 60)`,
        [clinicId]
      );
    } else {
      await db.query(
        `INSERT INTO site_content (
          clinic_id, site_title, about_title, about_text, about_image,
          feature_title1, feature_title2, feature_title3,
          feature_desc1, feature_desc2, feature_desc3,
          feature1, feature2, feature3, feature4,
          site_logo_url, whatsapp_number, specialist_type
        ) VALUES ($1, $2, 'Hakkımda', 'Danışanlarımıza en iyi hizmeti sunmak için buradayız.', './assets/images/about-banner.png',
          'Nitelikler', 'Deneyim', 'Uzmanlık Alanları',
          'Yüksek lisans ve sertifikalı eğitimler.', '10+ yıllık klinik tecrübe.', 'Bireysel ve yetişkin terapisi.',
          'Sertifikalı ve Lisanslı', 'Klinik Deneyim', 'Özel Teknikler', 'Empatik Yaklaşım',
          './assets/images/fast-terapi-logo.png', $3, 'psychologist'
        )`,
        [clinicId, reqData.doctor_name, reqData.phone]
      );
    }

    // 5. Başvuru durumunu güncelle
    await db.query("UPDATE clinic_requests SET status = 'approved' WHERE id = $1", [id]);

    await db.query("COMMIT");
    res.json({ message: "Başvuru onaylandı ve klinik sitesi kuruldu." });
  } catch (err) {
    await db.query("ROLLBACK");
    console.error("Approve Request Error:", err);
    res.status(500).json({ error: "Hata Detayı: " + err.message });
  }
});

// Başvuruyu reddet
app.post("/api/super-admin/reject-request/:id", authenticateSuperAdmin, async (req, res) => {
  const { id } = req.params;
  try {
    await db.query("UPDATE clinic_requests SET status = 'rejected' WHERE id = $1", [id]);
    res.json({ message: "Başvuru reddedildi." });
  } catch (err) {
    res.status(500).json({ error: "İşlem sırasında bir hata oluştu." });
  }
});

// Tüm klinikleri listele
app.get("/api/super-admin/clinics", authenticateSuperAdmin, async (req, res) => {
  try {
    const result = await db.query(`
      SELECT c.*, d.title, d.instagram, d.twitter, d.facebook, d.linkedin
      FROM clinics c
      LEFT JOIN doctors d ON c.id = d.clinic_id
      ORDER BY c.id DESC
    `);
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: "Klinikler listelenemedi." });
  }
});

// Süper Admin Dashboard İstatistikleri
app.get("/api/super-admin/dashboard-stats", authenticateSuperAdmin, async (req, res) => {
  try {
    // 1. Toplam Klinik Sayısı (Merkez hariç)
    const clinicsCountResult = await db.query("SELECT COUNT(*) FROM clinics WHERE id != 1");
    const totalClinics = parseInt(clinicsCountResult.rows[0].count);

    // 2. Klinik bazlı detaylı istatistikler
    const clinicStatsResult = await db.query(`
      SELECT 
        c.id, 
        c.name, 
        c.subdomain,
        COUNT(a.id) as total_appointments,
        SUM(COALESCE(a.price, 0)) as total_revenue,
        COUNT(DISTINCT a.patient_phone) as total_patients,
        -- Günlük
        SUM(CASE WHEN a.appointment_date >= CURRENT_DATE THEN COALESCE(a.price, 0) ELSE 0 END) as daily_revenue,
        -- Haftalık
        SUM(CASE WHEN a.appointment_date >= date_trunc('week', CURRENT_DATE) THEN COALESCE(a.price, 0) ELSE 0 END) as weekly_revenue,
        -- Aylık
        SUM(CASE WHEN a.appointment_date >= date_trunc('month', CURRENT_DATE) THEN COALESCE(a.price, 0) ELSE 0 END) as monthly_revenue
      FROM clinics c
      LEFT JOIN appointments a ON c.id = a.clinic_id AND a.status != 'İptal Edildi'
      WHERE c.id != 1
      GROUP BY c.id
      ORDER BY total_revenue DESC
    `);

    // 3. Zaman bazlı genel toplamlar (Günlük, Haftalık, Aylık, Yıllık) - SADECE DOKTOR SİTELERİ (clinic_id != 1)
    const timeStatsResult = await db.query(`
      SELECT 
        SUM(CASE WHEN appointment_date >= CURRENT_DATE THEN price ELSE 0 END) as daily_revenue,
        COUNT(CASE WHEN appointment_date >= CURRENT_DATE THEN 1 END) as daily_apps,
        SUM(CASE WHEN appointment_date >= date_trunc('week', CURRENT_DATE) THEN price ELSE 0 END) as weekly_revenue,
        COUNT(CASE WHEN appointment_date >= date_trunc('week', CURRENT_DATE) THEN 1 END) as weekly_apps,
        SUM(CASE WHEN appointment_date >= date_trunc('month', CURRENT_DATE) THEN price ELSE 0 END) as monthly_revenue,
        COUNT(CASE WHEN appointment_date >= date_trunc('month', CURRENT_DATE) THEN 1 END) as monthly_apps,
        SUM(CASE WHEN appointment_date >= date_trunc('year', CURRENT_DATE) THEN price ELSE 0 END) as yearly_revenue,
        COUNT(CASE WHEN appointment_date >= date_trunc('year', CURRENT_DATE) THEN 1 END) as yearly_apps,
        SUM(CASE WHEN appointment_date >= date_trunc('month', CURRENT_DATE - INTERVAL '1 month') AND appointment_date < date_trunc('month', CURRENT_DATE) THEN price ELSE 0 END) as last_month_revenue,
        SUM(CASE WHEN status = 'Tamamlandı' THEN price ELSE 0 END) as completed_revenue,
        COUNT(CASE WHEN status = 'Tamamlandı' THEN 1 END) as completed_apps
      FROM appointments
      WHERE status != 'İptal Edildi' AND clinic_id != 1
    `);

    const stats = timeStatsResult.rows[0];
    const thisMonthRev = parseFloat(stats.monthly_revenue || 0);
    const lastMonthRev = parseFloat(stats.last_month_revenue || 0);
    let momGrowth = 0;
    if (lastMonthRev > 0) {
      momGrowth = ((thisMonthRev - lastMonthRev) / lastMonthRev) * 100;
    } else if (thisMonthRev > 0) {
      momGrowth = 100.0;
    }

    const completedRevenue = parseFloat(stats.completed_revenue || 0);
    const completedApps = parseInt(stats.completed_apps || 0);
    const averageTicket = completedApps > 0 ? completedRevenue / completedApps : 0;

    res.json({
      totalClinics,
      clinicStats: clinicStatsResult.rows,
      overallStats: {
        ...stats,
        momGrowth,
        averageTicket
      }
    });
  } catch (err) {
    console.error("Super Admin Stats Error:", err);
    res.status(500).json({ error: "İstatistikler alınamadı." });
  }
});

// Belirli bir kliniğin adminlerini listele
app.get("/api/super-admin/clinics/:id/admins", authenticateSuperAdmin, async (req, res) => {
  const { id } = req.params;
  try {
    const result = await db.query(
      "SELECT id, name, surname, email, phone FROM users WHERE clinic_id = $1 AND role = 'admin' ORDER BY id DESC",
      [id]
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: "Adminler listelenemedi." });
  }
});

// Kliniğe yeni admin ekle
app.post("/api/super-admin/clinics/:id/admins", authenticateSuperAdmin, async (req, res) => {
  const { id } = req.params;
  const { name, surname, email, password, phone } = req.body;

  if (!name || !email || !password) {
    return res.status(400).json({ error: "İsim, e-posta ve şifre zorunludur." });
  }

  try {
    const hashedPassword = await bcrypt.hash(password, 10);
    const result = await db.query(
      "INSERT INTO users (clinic_id, name, surname, email, password, phone, role) VALUES ($1, $2, $3, $4, $5, $6, 'admin') RETURNING id, name, email",
      [id, name, surname, email, hashedPassword, phone]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    if (err.code === '23505') {
      return res.status(400).json({ error: "Bu e-posta adresi bu klinik için zaten kayıtlı." });
    }
    res.status(500).json({ error: "Admin eklenemedi." });
  }
});

// Admin sil
app.delete("/api/super-admin/admins/:id", authenticateSuperAdmin, async (req, res) => {
  const { id } = req.params;
  try {
    // Süper adminin kendisini silmesini engelle (opsiyonel ama güvenli)
    const adminCheck = await db.query("SELECT role FROM users WHERE id = $1", [id]);
    if (adminCheck.rows.length > 0 && adminCheck.rows[0].role === 'superadmin') {
      return res.status(400).json({ error: "Süper admin silinemez." });
    }

    await db.query("DELETE FROM users WHERE id = $1 AND role = 'admin'", [id]);
    res.json({ message: "Admin silindi." });
  } catch (err) {
    res.status(500).json({ error: "Admin silinemedi." });
  }
});

// Yeni Doktor Sitesi (Klinik + Admin + Profil) ekle
app.post("/api/super-admin/clinics", authenticateSuperAdmin, async (req, res) => {
  const { name, subdomain, email, password, title, instagram, twitter, facebook, linkedin } = req.body;
  
  if (!name || !subdomain || !email || !password) {
    return res.status(400).json({ error: "İsim, subdomain, e-posta ve şifre zorunludur." });
  }

  try {
    await db.query("BEGIN"); // İşlemi sağlama alalım

    // 1. Kliniği oluştur
    const clinicResult = await db.query(
      "INSERT INTO clinics (name, subdomain) VALUES ($1, $2) RETURNING id",
      [name, subdomain.toLowerCase().trim()]
    );
    const clinicId = clinicResult.rows[0].id;

    // 2. Doktorun Admin hesabını oluştur
    const hashedPassword = await bcrypt.hash(password, 10);
    await db.query(
      "INSERT INTO users (clinic_id, name, email, password, role) VALUES ($1, $2, $3, $4, 'admin')",
      [clinicId, name, email, hashedPassword]
    );

    // 3. Doktorun Vitrin Profilini oluştur (Ana sitede görünecek olan)
    await db.query(
      `INSERT INTO doctors (clinic_id, full_name, title, is_active, bio, email, instagram, twitter, facebook, linkedin) VALUES ($1, $2, $3, true, $4, $5, $6, $7, $8, $9)`,
      [clinicId, name, title || 'Uzman Terapist', 'Merhaba, yeni web siteme hoş geldiniz!', email, instagram || null, twitter || null, facebook || null, linkedin || null]
    );

    // 4. Site İçeriğini başlat
    await db.query(
      `INSERT INTO site_content (clinic_id, site_title, about_title) VALUES ($1, $2, 'Hakkımda')`,
      [clinicId, name]
    );

    await db.query("COMMIT");
    res.status(201).json({ message: "Doktor sitesi başarıyla oluşturuldu.", clinicId });
  } catch (err) {
    await db.query("ROLLBACK");
    if (err.code === '23505') return res.status(400).json({ error: "Bu subdomain veya e-posta zaten kullanımda." });
    console.error("Unified Creation Error:", err);
    res.status(500).json({ error: "Sistem hatası oluştu." });
  }
});

// Doktor Sitesi (Klinik + Profil) Güncelle
app.put("/api/super-admin/clinics/:id", authenticateSuperAdmin, async (req, res) => {
  const { id } = req.params;
  const { name, subdomain, title, instagram, twitter, facebook, linkedin } = req.body;

  if (!name || !subdomain) {
    return res.status(400).json({ error: "İsim ve subdomain zorunludur." });
  }

  try {
    await db.query("BEGIN");

    // 1. Kliniği Güncelle
    await db.query(
      "UPDATE clinics SET name = $1, subdomain = $2 WHERE id = $3",
      [name, subdomain.toLowerCase().trim(), id]
    );

    // 2. Doktor Profilini Güncelle
    await db.query(
      `UPDATE doctors SET full_name = $1, title = $2, instagram = $3, twitter = $4, facebook = $5, linkedin = $6 WHERE clinic_id = $7`,
      [name, title || null, instagram || null, twitter || null, facebook || null, linkedin || null, id]
    );

    // 3. Site Content Başlığını Güncelle
    await db.query(
      "UPDATE site_content SET site_title = $1 WHERE clinic_id = $2",
      [name, id]
    );

    await db.query("COMMIT");
    res.json({ message: "Klinik başarıyla güncellendi." });
  } catch (err) {
    await db.query("ROLLBACK");
    if (err.code === '23505') return res.status(400).json({ error: "Bu subdomain zaten kullanımda." });
    console.error("Update Clinic Error:", err);
    res.status(500).json({ error: "Güncelleme sırasında hata oluştu." });
  }
});

// Klinik durumunu değiştir (Aktif/Pasif)
app.patch("/api/super-admin/clinics/:id/status", authenticateSuperAdmin, async (req, res) => {
  const { id } = req.params;
  const { is_active } = req.body;
  try {
    const result = await db.query("UPDATE clinics SET is_active = $1 WHERE id = $2 RETURNING *", [is_active, id]);
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: "Durum güncellenemedi." });
  }
});

// Klinik Sil (Kritik İşlem)
app.delete("/api/super-admin/clinics/:id", authenticateSuperAdmin, async (req, res) => {
  const { id } = req.params;
  if (id == 1) return res.status(400).json({ error: "Merkez klinik silinemez." });
  
  try {
    // Transaction başlatarak tüm verilerin güvenli silinmesini sağlayalım
    await db.query("BEGIN");

    // Kliniğe bağlı tüm verileri sırayla temizleyelim
    await db.query("DELETE FROM appointments WHERE clinic_id = $1", [id]);
    await db.query("DELETE FROM doctors WHERE clinic_id = $1", [id]);
    await db.query("DELETE FROM services WHERE clinic_id = $1", [id]);
    await db.query("DELETE FROM site_content WHERE clinic_id = $1", [id]);
    await db.query("DELETE FROM users WHERE clinic_id = $1", [id]);
    
    // Son olarak kliniği silelim
    const result = await db.query("DELETE FROM clinics WHERE id = $1 RETURNING *", [id]);
    
    if (result.rowCount === 0) {
      await db.query("ROLLBACK");
      return res.status(404).json({ error: "Klinik bulunamadı." });
    }

    await db.query("COMMIT");
    res.json({ message: "Klinik ve tüm bağlı veriler (randevular, kullanıcılar, içerikler vb.) başarıyla silindi." });
  } catch (err) {
    await db.query("ROLLBACK");
    console.error("Klinik Silme HATASI - SQL Error Code:", err.code);
    console.error("Klinik Silme HATASI - Message:", err.message);
    console.error("Klinik Silme HATASI - Detail:", err.detail);
    res.status(500).json({ error: "Klinik silinemedi. Detaylı hata için sunucu loglarına bakın." });
  }
});

app.listen(PORT, () => {
  console.log(`Server çalisiyor: http://localhost:${PORT}`);
  initWhatsAppBot();
});

app.get("/api/site-content", async (req, res) => {
  try {
    const clinicRes = await db.query("SELECT id, name, subdomain, specialist_type FROM clinics WHERE id = $1", [req.clinic_id]);
    const clinicInfo = clinicRes.rowCount > 0 ? clinicRes.rows[0] : {};

    const doctorRes = await db.query(
      "SELECT full_name, title, image_path, phone, email, bio, specialties, specialist_type FROM doctors WHERE clinic_id = $1 LIMIT 1",
      [req.clinic_id]
    );
    const doctorInfo = doctorRes.rowCount > 0 ? doctorRes.rows[0] : {};

    const result = await db.query("SELECT * FROM site_content WHERE clinic_id = $1 LIMIT 1", [req.clinic_id]);

    let content = result.rowCount > 0 ? result.rows[0] : { about_title: "Hakkımızda", about_text: "" };

    const isDietitianClinic = clinicInfo.specialist_type === 'dietitian' ||
                              doctorInfo.specialist_type === 'dietitian' ||
                              content.specialist_type === 'dietitian' ||
                              (clinicInfo.subdomain && clinicInfo.subdomain.startsWith('dyt-'));

    const specialistType = isDietitianClinic ? 'dietitian' : (content.specialist_type || doctorInfo.specialist_type || clinicInfo.specialist_type || 'psychologist');

    res.json({
      ...content,
      contact_phone: content.contact_phone || doctorInfo.phone || null,
      contact_email: content.contact_email || doctorInfo.email || null,
      contact_address: content.contact_address || null,
      working_hours: content.working_hours || null,
      specialist_type: specialistType,
      clinic_id: req.clinic_id,
      clinic_name: clinicInfo.name || content.site_title,
      subdomain: clinicInfo.subdomain,
      doctor_name: doctorInfo.full_name,
      doctor_title: doctorInfo.title,
      doctor_image: doctorInfo.image_path,
      doctor_bio: doctorInfo.bio,
      doctor_specialties: doctorInfo.specialties
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "DB Site-content Error" });
  }
});

// ==========================================
// USER PROFILE API
// ==========================================

// Get Current User Profile
app.get("/api/user/me", authenticateUser, async (req, res) => {
  try {
    let userData = { ...req.user };
    
    // Eğer kullanıcı doktor/diyetisyen ise, detayları da getir
    if (req.user.role === 'admin' && req.user.clinic_id && req.user.clinic_id !== 1) {
      const doctorRes = await db.query("SELECT image_path, title, specialist_type, specialties FROM doctors WHERE clinic_id = $1 LIMIT 1", [req.user.clinic_id]);
      if (doctorRes.rows.length > 0) {
        userData.doctor_image_path = doctorRes.rows[0].image_path;
        userData.doctor_title = doctorRes.rows[0].title;
        userData.specialist_type = doctorRes.rows[0].specialist_type || 'psychologist';
        userData.specialties = doctorRes.rows[0].specialties;
      }
    }
    
    res.json(userData);
  } catch (err) {
    console.error("User Profile Error:", err);
    res.status(500).json({ error: "Kullanıcı profili alınamadı." });
  }
});

// ==========================================
// DİYETİSYEN DANIŞAN VE ÖLÇÜM YÖNETİMİ API
// ==========================================

// Kliniğe kayıtlı danışanları listele (Diyetisyenin hasta seçimi için)
app.get("/api/dietitian/patients", authenticateAdmin, async (req, res) => {
  try {
    const result = await db.query(
      `SELECT id, name, surname, email, phone, created_at 
       FROM users 
       WHERE clinic_id = $1 AND role = 'user' 
       ORDER BY name ASC, surname ASC`,
      [req.clinic_id]
    );
    res.json(result.rows);
  } catch (err) {
    console.error("Dietitian get patients error:", err);
    res.status(500).json({ error: "Danışan listesi alınamadı." });
  }
});

// Danışan ölçümlerini ve beslenme notlarını listele
app.get("/api/dietitian/measurements", authenticateAdmin, async (req, res) => {
  try {
    const { patient_phone, patient_email, user_id } = req.query;
    let query = `
      SELECT dm.*, u.name as linked_user_name, u.surname as linked_user_surname, u.email as linked_user_email
      FROM diet_measurements dm
      LEFT JOIN users u ON dm.user_id = u.id
      WHERE dm.clinic_id = $1
    `;
    let params = [req.clinic_id];

    if (user_id) {
      params.push(user_id);
      query += ` AND dm.user_id = $${params.length}`;
    } else if (patient_phone) {
      params.push(patient_phone);
      query += ` AND dm.patient_phone = $${params.length}`;
    } else if (patient_email) {
      params.push(patient_email);
      query += ` AND dm.patient_email = $${params.length}`;
    }

    query += " ORDER BY dm.measurement_date DESC, dm.id DESC";
    const result = await db.query(query, params);
    res.json(result.rows);
  } catch (err) {
    console.error("Diet measurements get error:", err);
    res.status(500).json({ error: "Ölçüm kayıtları alınamadı." });
  }
});

// Yeni danışan ölçümü veya diyet planı kaydet
app.post("/api/dietitian/measurements", authenticateAdmin, async (req, res) => {
  const { 
    user_id, patient_name, patient_email, patient_phone, 
    measurement_date, weight, height, bmi, body_fat, waist, hip, chest, 
    target_calories, diet_notes, title, water_target 
  } = req.body;

  if (!patient_name && !user_id) {
    return res.status(400).json({ error: "Danışan seçilmeli veya adı girilmelidir." });
  }

  try {
    let finalName = patient_name;
    let finalEmail = patient_email;
    let finalPhone = patient_phone;

    if (user_id) {
      const uRes = await db.query("SELECT name, surname, email, phone FROM users WHERE id = $1 AND clinic_id = $2", [user_id, req.clinic_id]);
      if (uRes.rows.length > 0) {
        const u = uRes.rows[0];
        if (!finalName) finalName = `${u.name} ${u.surname || ''}`.trim();
        if (!finalEmail) finalEmail = u.email;
        if (!finalPhone) finalPhone = u.phone;
      }
    }

    const result = await db.query(
      `INSERT INTO diet_measurements (
        clinic_id, user_id, patient_name, patient_email, patient_phone, measurement_date,
        weight, height, bmi, body_fat, waist, hip, chest, target_calories, diet_notes,
        title, water_target
      ) VALUES ($1, $2, $3, $4, $5, COALESCE($6::date, CURRENT_DATE), $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
      RETURNING *`,
      [
        req.clinic_id,
        user_id ? parseInt(user_id) : null,
        finalName,
        finalEmail || null,
        finalPhone || null,
        measurement_date || null,
        weight ? parseFloat(weight) : null,
        height ? parseFloat(height) : null,
        bmi ? parseFloat(bmi) : null,
        body_fat ? parseFloat(body_fat) : null,
        waist ? parseFloat(waist) : null,
        hip ? parseFloat(hip) : null,
        chest ? parseFloat(chest) : null,
        target_calories ? parseInt(target_calories) : null,
        diet_notes || null,
        title || null,
        water_target || null
      ]
    );

    res.status(201).json({ message: "Ölçüm ve diyet planı başarıyla kaydedildi.", measurement: result.rows[0] });
  } catch (err) {
    console.error("Diet measurement create error:", err);
    res.status(500).json({ error: "Ölçüm kaydedilirken bir hata oluştu." });
  }
});

// Ölçüm kaydı sil
app.delete("/api/dietitian/measurements/:id", authenticateAdmin, async (req, res) => {
  const { id } = req.params;
  try {
    const result = await db.query("DELETE FROM diet_measurements WHERE id = $1 AND clinic_id = $2 RETURNING id", [id, req.clinic_id]);
    if (result.rowCount === 0) {
      return res.status(404).json({ error: "Kayıt bulunamadı veya yetkiniz yok." });
    }
    res.json({ message: "Kayıt başarıyla silindi." });
  } catch (err) {
    console.error("Diet measurement delete error:", err);
    res.status(500).json({ error: "Kayıt silinemedi." });
  }
});

// Üye Danışan: Kendisine özel tanımlanmış diyet planını getir
app.get("/api/user/diet-plan", authenticateUser, async (req, res) => {
  try {
    const result = await db.query(
      `SELECT dm.*, 
              d.full_name as doctor_name, 
              d.title as doctor_title, 
              d.phone as doctor_phone,
              d.image_path as doctor_image,
              c.name as clinic_name,
              c.subdomain as clinic_subdomain,
              c.specialist_type
       FROM diet_measurements dm
       JOIN clinics c ON dm.clinic_id = c.id
       LEFT JOIN doctors d ON d.clinic_id = dm.clinic_id
       WHERE (dm.user_id = $1 OR (LOWER(dm.patient_email) = LOWER($2) AND dm.clinic_id = $3))
         AND (dm.is_active = TRUE OR dm.is_active IS NULL)
       ORDER BY dm.measurement_date DESC, dm.id DESC`,
      [req.user.id, req.user.email, req.user.clinic_id]
    );

    res.json({
      activePlan: result.rows[0] || null,
      allPlans: result.rows,
      specialist_type: result.rows[0]?.specialist_type || null
    });
  } catch (err) {
    console.error("User diet plan get error:", err);
    res.status(500).json({ error: "Diyet planı alınamadı." });
  }
});



// Update User Profile
app.put("/api/user/me", authenticateUser, async (req, res) => {
  const { name, surname, phone, email } = req.body;
  
  try {
    // Email uniqueness check if email is being changed
    if (email && email !== req.user.email) {
      const emailCheck = await db.query("SELECT id FROM users WHERE email = $1 AND id != $2", [email, req.user.id]);
      if (emailCheck.rows.length > 0) {
        return res.status(400).json({ error: "Bu e-posta adresi başka bir kullanıcı tarafından kullanılıyor." });
      }
    }

    const result = await db.query(
      `UPDATE users 
       SET name = $1, surname = $2, phone = $3, email = $4 
       WHERE id = $5 RETURNING id, name, surname, email, phone, role`,
      [name || req.user.name, surname || req.user.surname, phone || req.user.phone, email || req.user.email, req.user.id]
    );

    res.json({ message: "Profiliniz başarıyla güncellendi.", user: result.rows[0] });
  } catch (err) {
    console.error("Profile Update Error:", err);
    res.status(500).json({ error: "Profil güncellenirken bir hata oluştu." });
  }
});

// Update Doctor Profile Image (Sadece doctor_admin)
app.put("/api/user/me/doctor-image", authenticateUser, upload.single("image"), async (req, res) => {
  try {
    if (req.user.role !== 'admin' || !req.user.clinic_id || req.user.clinic_id === 1) {
      return res.status(403).json({ error: "Sadece doktorlar profil resmi yükleyebilir." });
    }

    if (!req.file) {
      return res.status(400).json({ error: "Lütfen bir resim dosyası seçin." });
    }

    const imagePath = `/uploads/${req.file.filename}`;
    
    await db.query(
      "UPDATE doctors SET image_path = $1 WHERE clinic_id = $2",
      [imagePath, req.user.clinic_id]
    );

    res.json({ message: "Profil fotoğrafı başarıyla güncellendi.", image_path: imagePath });
  } catch (err) {
    console.error("Doctor Image Upload Error:", err);
    res.status(500).json({ error: "Fotoğraf yüklenirken bir hata oluştu." });
  }
});

// Delete User Profile
app.delete("/api/user/me", authenticateUser, async (req, res) => {
  try {
    const userId = req.user.id;
    const phone = req.user.phone;

    // Sadece hastalar kendi hesabını silebilir, adminleri koruyalım
    if (req.user.role === 'admin' || req.user.role === 'superadmin') {
      return res.status(403).json({ error: "Yönetici hesapları buradan silinemez." });
    }

    // Geçmiş randevulardaki eşleşmeyi sil (randevular durmalı ama kime ait olduğu kalkmalı)
    await db.query("UPDATE appointments SET user_id = NULL WHERE user_id = $1", [userId]);
    
    // WhatsApp patients kaydını da kaldır ki baştan "Kayıtsız" olarak tanısın
    if (phone) {
        await db.query("DELETE FROM patients WHERE phone = $1", [phone]);
    }

    // Son olarak hesabı (şifre vs.) sil
    await db.query("DELETE FROM users WHERE id = $1", [userId]);

    res.json({ message: "Hesabınız başarıyla silindi ve veritabanından kaldırıldı." });
  } catch (err) {
    console.error("Profile Delete Error:", err);
    res.status(500).json({ error: "Hesap silinirken sunucuda bir hata oluştu." });
  }
});


// Get User Appointments (History)
app.get("/api/user/appointments", authenticateUser, async (req, res) => {
  try {
    const result = await db.query(`
      SELECT 
        a.id, a.patient_name, a.appointment_date, a.status, a.created_at, a.meeting_room, a.meeting_status,
        a.is_preliminary, a.duration, a.price,
        s.title as service_name,
        d.full_name as doctor_name,
        r.rating as review_rating,
        r.comment as review_comment
      FROM appointments a
      LEFT JOIN services s ON a.service_id = s.id
      LEFT JOIN doctors d ON a.doctor_id = d.id
      LEFT JOIN reviews r ON a.id = r.appointment_id
      WHERE a.user_id = $1 AND a.clinic_id = $2
      ORDER BY a.appointment_date DESC
    `, [req.user.id, req.clinic_id]);
    
    res.json(result.rows);
  } catch (err) {
    console.error("User appointments error:", err);
    res.status(500).json({ error: "Randevularınız getirilemedi." });
  }
});

// Middleware for either User or Admin
async function authenticateAnyUser(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  
  if (!token) return res.status(401).json({ error: "Erişim reddedildi. Lütfen giriş yapın." });

  jwt.verify(token, JWT_SECRET, async (err, decoded) => {
    if (err) return res.status(403).json({ error: "Geçersiz veya süresi dolmuş oturum." });
    
    try {
      const userResult = await db.query("SELECT id, name, surname, email, phone, role, clinic_id FROM users WHERE id = $1", [decoded.id]);
      if (userResult.rows.length === 0) {
        return res.status(403).json({ error: "Kullanıcı bulunamadı." });
      }

      req.user = userResult.rows[0];
      next();
    } catch (dbErr) {
      console.error("Middleware DB Hatası:", dbErr);
      return res.status(500).json({ error: "Kimlik doğrulaması sırasında bir hata oluştu." });
    }
  });
}

// Get Meeting Details & Credentials
app.get("/api/appointments/:id/meeting", authenticateAnyUser, async (req, res) => {
  const { id } = req.params;
  try {
    const result = await db.query(`
      SELECT 
        a.id, a.clinic_id, a.patient_name, a.patient_phone, a.patient_email, a.appointment_date, a.status, a.user_id,
        a.meeting_room, a.meeting_notes, a.meeting_status, a.is_preliminary, a.duration,
        s.title as service_name,
        d.full_name as doctor_name
      FROM appointments a
      LEFT JOIN services s ON a.service_id = s.id
      LEFT JOIN doctors d ON a.doctor_id = d.id
      WHERE a.id = $1
    `, [id]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Randevu bulunamadı." });
    }

    const appData = result.rows[0];
    const isDoctor = (req.user.role === 'admin' || req.user.role === 'superadmin');
    const isPatient = (req.user.id === appData.user_id || req.user.email === appData.patient_email);

    if (!isDoctor && !isPatient) {
      return res.status(403).json({ error: "Bu seansa erişim yetkiniz yok." });
    }

    // Oda yoksa benzersiz oda ID oluştur
    let room = appData.meeting_room;
    if (!room) {
      room = `terapi_seans_${appData.id}_${Math.random().toString(36).substring(2, 9)}`;
      await db.query("UPDATE appointments SET meeting_room = $1 WHERE id = $2", [room, id]);
    }

    const doctorName = appData.doctor_name || "Uzman Psikolog";
    const patientName = appData.patient_name || req.user.name || "Danışan";

    let pastNotesHistory = [];
    if (isDoctor) {
      const historyRes = await db.query(`
        SELECT a.id, a.appointment_date, a.meeting_notes, s.title as service_name
        FROM appointments a
        LEFT JOIN services s ON a.service_id = s.id
        WHERE a.clinic_id = $1 
          AND a.id != $2
          AND (
            (a.patient_email = $3 AND $3 != '') OR 
            (a.patient_phone = $4 AND $4 != '')
          )
          AND a.meeting_notes IS NOT NULL 
          AND TRIM(a.meeting_notes) != ''
        ORDER BY a.appointment_date DESC
      `, [appData.clinic_id, id, appData.patient_email || '', appData.patient_phone || '']);
      pastNotesHistory = historyRes.rows;
    }

    res.json({
      id: appData.id,
      meeting_room: room,
      meeting_notes: appData.meeting_notes || "",
      meeting_status: appData.meeting_status || "Bekliyor",
      patient_name: patientName,
      patient_phone: appData.patient_phone,
      patient_email: appData.patient_email,
      doctor_name: doctorName,
      service_name: appData.service_name || "Online Terapi Seansı",
      appointment_date: appData.appointment_date,
      status: appData.status,
      is_doctor: isDoctor,
      is_preliminary: Boolean(appData.is_preliminary),
      duration: appData.duration || (appData.is_preliminary ? 20 : 60),
      user_display_name: isDoctor ? doctorName : patientName,
      pastNotesHistory: pastNotesHistory
    });
  } catch (err) {
    console.error("Meeting fetch error:", err);
    res.status(500).json({ error: "Seans detayları alınırken bir hata oluştu." });
  }
});

// Save Doctor Seans Notes
app.post("/api/appointments/:id/meeting/notes", authenticateAdmin, async (req, res) => {
  const { id } = req.params;
  const { notes } = req.body;
  try {
    await db.query("UPDATE appointments SET meeting_notes = $1 WHERE id = $2", [notes, id]);
    res.json({ message: "Seans notları başarıyla kaydedildi." });
  } catch (err) {
    console.error("Meeting notes save error:", err);
    res.status(500).json({ error: "Notlar kaydedilemedi." });
  }
});

// Get Detailed Patient Clinical Notes for Doctor Admin
app.get("/api/admin/appointments/:id/notes", authenticateAdmin, async (req, res) => {
  const { id } = req.params;
  try {
    const appRes = await db.query(`
      SELECT 
        a.id, a.patient_name, a.patient_phone, a.patient_email, a.appointment_date, a.meeting_notes, a.clinic_id,
        s.title as service_name,
        d.full_name as doctor_name
      FROM appointments a
      LEFT JOIN services s ON a.service_id = s.id
      LEFT JOIN doctors d ON a.doctor_id = d.id
      WHERE a.id = $1 AND a.clinic_id = $2
    `, [id, req.clinic_id]);

    if (appRes.rows.length === 0) {
      return res.status(404).json({ error: "Randevu bulunamadı." });
    }

    const appData = appRes.rows[0];

    // Danışanın geçmiş tüm seans notlarını getir
    const historyRes = await db.query(`
      SELECT a.id, a.appointment_date, a.meeting_notes, s.title as service_name
      FROM appointments a
      LEFT JOIN services s ON a.service_id = s.id
      WHERE a.clinic_id = $1 
        AND (
          (a.patient_email = $2 AND $2 != '') OR 
          (a.patient_phone = $3 AND $3 != '')
        )
        AND a.meeting_notes IS NOT NULL 
        AND TRIM(a.meeting_notes) != ''
      ORDER BY a.appointment_date DESC
    `, [req.clinic_id, appData.patient_email || '', appData.patient_phone || '']);

    res.json({
      id: appData.id,
      patient_name: appData.patient_name,
      patient_phone: appData.patient_phone,
      patient_email: appData.patient_email,
      service_name: appData.service_name || "Terapi Seansı",
      appointment_date: appData.appointment_date,
      meeting_notes: appData.meeting_notes || "",
      pastNotesHistory: historyRes.rows
    });
  } catch (err) {
    console.error("Fetch admin appointment notes error:", err);
    res.status(500).json({ error: "Notlar getirilirken hata oluştu." });
  }
});

// Update Patient Notes from Admin Panel
app.put("/api/admin/appointments/:id/notes", authenticateAdmin, async (req, res) => {
  const { id } = req.params;
  const { notes } = req.body;
  try {
    await db.query(
      "UPDATE appointments SET meeting_notes = $1 WHERE id = $2 AND clinic_id = $3",
      [notes, id, req.clinic_id]
    );
    res.json({ message: "Klinik seans notları güncellendi." });
  } catch (err) {
    console.error("Update admin appointment notes error:", err);
    res.status(500).json({ error: "Notlar kaydedilemedi." });
  }
});

// Helper to convert YouTube / Vimeo links into embeddable iFrame URLs
function formatVideoEmbedUrl(url) {
  if (!url) return null;
  let videoUrl = url.trim();
  
  const ytMatch = videoUrl.match(/(?:youtube\.com\/(?:watch\?.*v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
  if (ytMatch && ytMatch[1]) {
    return `https://www.youtube.com/embed/${ytMatch[1]}?rel=0&autoplay=0`;
  }
  
  const vimeoMatch = videoUrl.match(/vimeo\.com\/(?:video\/)?([0-9]+)/);
  if (vimeoMatch && vimeoMatch[1]) {
    return `https://player.vimeo.com/video/${vimeoMatch[1]}`;
  }

  return videoUrl;
}

// ==========================================
// BLOG & VIDEO API (PUBLIC & ADMIN)
// ==========================================

// Get All Blogs & Videos (Public)
app.get("/api/blogs", async (req, res) => {
  try {
    if (req.isMainDomain) {
      return res.json([]);
    }
    const result = await db.query(`
      SELECT 
        b.id, b.clinic_id, b.title, b.content, b.video_url, b.image_path, b.author_name, b.tags, b.type, b.created_at, b.updated_at,
        d.full_name as doctor_name, d.image_path as doctor_image, d.title as doctor_title
      FROM blogs b
      LEFT JOIN doctors d ON b.doctor_id = d.id
      WHERE b.clinic_id = $1
      ORDER BY b.created_at DESC
    `, [req.clinic_id]);

    res.json(result.rows);
  } catch (err) {
    console.error("Public fetch blogs error:", err);
    res.status(500).json({ error: "Blog ve videolar getirilemedi." });
  }
});

// Get Single Blog Post Details (Public)
app.get("/api/blogs/:id", async (req, res) => {
  const { id } = req.params;
  try {
    const result = await db.query(`
      SELECT 
        b.id, b.clinic_id, b.title, b.content, b.video_url, b.image_path, b.author_name, b.tags, b.type, b.created_at, b.updated_at,
        d.full_name as doctor_name, d.image_path as doctor_image, d.title as doctor_title
      FROM blogs b
      LEFT JOIN doctors d ON b.doctor_id = d.id
      WHERE b.id = $1 AND b.clinic_id = $2
    `, [id, req.clinic_id]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Blog gönderisi bulunamadı." });
    }

    res.json(result.rows[0]);
  } catch (err) {
    console.error("Fetch single blog error:", err);
    res.status(500).json({ error: "Blog detayı alınırken bir hata oluştu." });
  }
});

// Create Blog Post (Doctor Admin)
app.post("/api/admin/blogs", authenticateAdmin, handleBlogUpload, async (req, res) => {
  const { title, content, video_url, author_name, tags, type } = req.body;

  if (!title || !content) {
    return res.status(400).json({ error: "Başlık ve içerik alanları zorunludur." });
  }

  try {
    const docRes = await db.query("SELECT id, full_name FROM doctors WHERE clinic_id = $1 ORDER BY id ASC LIMIT 1", [req.clinic_id]);
    const doctorId = docRes.rows[0]?.id || null;
    const authorName = author_name || docRes.rows[0]?.full_name || req.user.name || "Uzman Psikolog";

    const videoFileObj = Array.isArray(req.files) ? req.files.find(f => f.fieldname === 'video' || (f.mimetype && f.mimetype.startsWith('video/'))) : null;
    const imageFileObj = Array.isArray(req.files) ? req.files.find(f => f.fieldname === 'image' || (f.mimetype && f.mimetype.startsWith('image/'))) : null;

    let finalVideoUrl = null;
    if (videoFileObj) {
      finalVideoUrl = `./uploads/${videoFileObj.filename}`;
    } else if (video_url && video_url.trim() !== '') {
      finalVideoUrl = formatVideoEmbedUrl(video_url);
    }

    let imagePath = null;
    if (imageFileObj) {
      imagePath = `./uploads/${imageFileObj.filename}`;
    }

    // Tipi belirle (Seçim varsa al, yoksa video barındırmasına göre otomatik koy)
    const postType = type || (finalVideoUrl ? 'video' : 'article');

    const result = await db.query(`
      INSERT INTO blogs (clinic_id, doctor_id, title, content, video_url, image_path, author_name, tags, type)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      RETURNING *
    `, [req.clinic_id, doctorId, title, content, finalVideoUrl, imagePath, authorName, tags || '', postType]);

    res.json({ message: "Blog ve video paylaşımı başarıyla yayınlandı.", blog: result.rows[0] });
  } catch (err) {
    console.error("Create blog error:", err);
    res.status(500).json({ error: "Blog eklenirken sunucu hatası oluştu: " + err.message });
  }
});

// Update Blog Post (Doctor Admin)
app.put("/api/admin/blogs/:id", authenticateAdmin, handleBlogUpload, async (req, res) => {
  const { id } = req.params;
  const { title, content, video_url, author_name, tags, type } = req.body;

  if (!title || !content) {
    return res.status(400).json({ error: "Başlık ve içerik alanları zorunludur." });
  }

  try {
    const existingBlog = await db.query("SELECT * FROM blogs WHERE id = $1 AND clinic_id = $2", [id, req.clinic_id]);
    if (existingBlog.rows.length === 0) {
      return res.status(404).json({ error: "Güncellenecek blog bulunamadı." });
    }

    const videoFileObj = Array.isArray(req.files) ? req.files.find(f => f.fieldname === 'video' || (f.mimetype && f.mimetype.startsWith('video/'))) : null;
    const imageFileObj = Array.isArray(req.files) ? req.files.find(f => f.fieldname === 'image' || (f.mimetype && f.mimetype.startsWith('image/'))) : null;

    let finalVideoUrl = existingBlog.rows[0].video_url;
    if (videoFileObj) {
      finalVideoUrl = `./uploads/${videoFileObj.filename}`;
    } else if (video_url !== undefined && video_url.trim() !== '') {
      finalVideoUrl = formatVideoEmbedUrl(video_url);
    }

    let imagePath = existingBlog.rows[0].image_path;
    if (imageFileObj) {
      imagePath = `./uploads/${imageFileObj.filename}`;
    }

    const postType = type || (finalVideoUrl ? 'video' : 'article');

    const result = await db.query(`
      UPDATE blogs 
      SET title = $1, content = $2, video_url = $3, image_path = $4, author_name = $5, tags = $6, type = $7, updated_at = CURRENT_TIMESTAMP
      WHERE id = $8 AND clinic_id = $9
      RETURNING *
    `, [title, content, finalVideoUrl, imagePath, author_name || existingBlog.rows[0].author_name, tags || '', postType, id, req.clinic_id]);

    res.json({ message: "Blog gönderisi başarıyla güncellendi.", blog: result.rows[0] });
  } catch (err) {
    console.error("Update blog error:", err);
    res.status(500).json({ error: "Blog güncellenirken hata oluştu: " + err.message });
  }
});

// Delete Blog Post (Doctor Admin)
app.delete("/api/admin/blogs/:id", authenticateAdmin, async (req, res) => {
  const { id } = req.params;
  try {
    const result = await db.query("DELETE FROM blogs WHERE id = $1 AND clinic_id = $2 RETURNING *", [id, req.clinic_id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Silinecek blog bulunamadı." });
    }
    res.json({ message: "Blog gönderisi başarıyla silindi." });
  } catch (err) {
    console.error("Delete blog error:", err);
    res.status(500).json({ error: "Blog silinirken hata oluştu." });
  }
});

// Complete Meeting & Seans
app.post("/api/appointments/:id/meeting/complete", authenticateAdmin, async (req, res) => {
  const { id } = req.params;
  try {
    const oldAppRes = await db.query("SELECT * FROM appointments WHERE id = $1", [id]);
    if (oldAppRes.rows.length === 0) {
      return res.status(404).json({ error: "Randevu bulunamadı." });
    }

    const oldApp = oldAppRes.rows[0];
    const oldStatus = oldApp.status || "Bekliyor";

    await db.query("BEGIN");

    const result = await db.query(
      "UPDATE appointments SET status = 'Tamamlandı', meeting_status = 'Tamamlandı' WHERE id = $1 RETURNING *",
      [id]
    );
    const updatedApp = result.rows[0];

    // Finansal Bakiye İşlemleri
    if (oldStatus !== "Tamamlandı") {
      const txCheck = await db.query("SELECT id FROM transactions WHERE appointment_id = $1", [id]);
      if (txCheck.rowCount === 0) {
        let price = updatedApp.price ? parseFloat(updatedApp.price) : 0;
        if (!price && updatedApp.service_id) {
          const serviceRes = await db.query("SELECT price FROM services WHERE id = $1", [updatedApp.service_id]);
          if (serviceRes.rowCount > 0 && serviceRes.rows[0].price) {
            price = parseFloat(serviceRes.rows[0].price);
          }
        }

        if (price > 0) {
          const clinicRateRes = await db.query("SELECT commission_rate FROM clinics WHERE id = $1", [updatedApp.clinic_id]);
          const commissionRate = parseFloat(clinicRateRes.rows[0]?.commission_rate || 5.00);

          const commission = price * (commissionRate / 100.0);
          const doctorShare = price * ((100.0 - commissionRate) / 100.0);

          await db.query(
            `INSERT INTO transactions (clinic_id, appointment_id, amount, commission, doctor_share, type)
             VALUES ($1, $2, $3, $4, $5, 'earning')`,
            [updatedApp.clinic_id, id, price, commission, doctorShare]
          );

          await db.query(
            "UPDATE clinics SET balance = balance + $1 WHERE id = $2",
            [doctorShare, updatedApp.clinic_id]
          );

          await db.query(
            "UPDATE clinics SET commission_balance = commission_balance + $1 WHERE id = 1",
            [commission]
          );
        }
      }
    }

    await db.query("COMMIT");
    res.json({ message: "Seans başarıyla tamamlandı ve kapatıldı." });
  } catch (err) {
    await db.query("ROLLBACK");
    console.error("Complete meeting error:", err);
    res.status(500).json({ error: "Seans kapatılırken bir hata oluştu." });
  }
});

// Post a Seans Review (Patient)
app.post("/api/user/reviews", authenticateUser, async (req, res) => {
  const { appointmentId, rating, comment } = req.body;

  if (!appointmentId || !rating || isNaN(parseInt(rating))) {
    return res.status(400).json({ error: "Randevu ID ve yıldız puanı zorunludur." });
  }

  const rate = parseInt(rating);
  if (rate < 1 || rate > 5) {
    return res.status(400).json({ error: "Puanlama 1 ile 5 arasında olmalıdır." });
  }

  try {
    // Randevu doğrula: Kullanıcının ve o kliniğin tamamlanmış randevusu mu?
    const appRes = await db.query(
      "SELECT id, clinic_id, status FROM appointments WHERE id = $1 AND user_id = $2 AND clinic_id = $3",
      [appointmentId, req.user.id, req.clinic_id]
    );

    if (appRes.rowCount === 0) {
      return res.status(404).json({ error: "Geçerli bir randevu bulunamadı." });
    }

    const app = appRes.rows[0];
    if (app.status !== "Tamamlandı") {
      return res.status(400).json({ error: "Yalnızca tamamlanmış seanslar için değerlendirme yapılabilir." });
    }

    // Daha önce değerlendirilmiş mi?
    const reviewCheck = await db.query("SELECT id FROM reviews WHERE appointment_id = $1", [appointmentId]);
    if (reviewCheck.rowCount > 0) {
      return res.status(400).json({ error: "Bu randevu için zaten bir değerlendirme yapılmıştır." });
    }

    // Değerlendirmeyi kaydet
    await db.query(
      "INSERT INTO reviews (clinic_id, appointment_id, rating, comment) VALUES ($1, $2, $3, $4)",
      [app.clinic_id, appointmentId, rate, comment || ""]
    );

    res.json({ message: "Değerlendirmeniz başarıyla kaydedildi. Geri bildiriminiz için teşekkür ederiz!" });
  } catch (err) {
    console.error("Save review error:", err);
    res.status(500).json({ error: "Değerlendirme kaydedilirken bir hata oluştu." });
  }
});

// Get Clinic Reviews (Doctor/Clinic Admin)
app.get("/api/reviews", authenticateAdmin, async (req, res) => {
  try {
    const result = await db.query(
      `SELECT r.*, a.patient_name, a.appointment_date, s.title as service_name
       FROM reviews r
       JOIN appointments a ON r.appointment_id = a.id
       LEFT JOIN services s ON a.service_id = s.id
       WHERE r.clinic_id = $1
       ORDER BY r.created_at DESC`,
      [req.clinic_id]
    );
    res.json(result.rows);
  } catch (err) {
    console.error("Get reviews error:", err);
    res.status(500).json({ error: "Değerlendirmeler listelenemedi." });
  }
});

// Public Clinic Reviews (For Subdomain Landing Page)
app.get("/api/public/reviews", async (req, res) => {
  try {
    const result = await db.query(
      `SELECT r.rating, r.comment, r.created_at, a.patient_name, s.title as service_name
       FROM reviews r
       JOIN appointments a ON r.appointment_id = a.id
       LEFT JOIN services s ON a.service_id = s.id
       WHERE r.clinic_id = $1
       ORDER BY r.created_at DESC`,
      [req.clinic_id]
    );
    res.json(result.rows);
  } catch (err) {
    console.error("Public reviews fetch error:", err);
    res.status(500).json({ error: "Değerlendirmeler getirilemedi." });
  }
});

app.post("/api/signup", async (req, res) => {
  try {
    const { name, surname, email, password, phone } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({ error: "Eksik bilgi" });
    }

    // Hasta kaydı kuralı: Danışanlar yalnızca bir doktorun/uzmanın alt domaininde kayıt olabilir
    if (!req.clinic_id || req.clinic_id === 1) {
      return res.status(400).json({ 
        error: "Danışan kayıtları yalnızca hizmet alacağınız uzmanın web sitesi üzerinden yapılabilmektedir. Lütfen randevu almak istediğiniz uzmanı seçiniz." 
      });
    }

    // Mail var mi (Sadece o klinik için kontrol et)
    const userCheck = await db.query("SELECT * FROM users WHERE email=$1 AND clinic_id=$2", [
      email,
      req.clinic_id
    ]);

    if (userCheck.rows.length > 0) {
      return res.status(400).json({ error: "Bu e-posta adresi bu klinik için zaten kayıtlı." });
    }

    // Şifre hash
    const hashed = await bcrypt.hash(password, 10);

    const newUser = await db.query(
      "INSERT INTO users(clinic_id, name, surname, email, password, phone) VALUES($1,$2,$3,$4,$5,$6) RETURNING id", 
      [req.clinic_id, name, surname || null, email, hashed, phone || null]
    );

    const newUserId = newUser.rows[0].id;

    // Eğer bir randevu ID'si gönderilmişse, onu bu kullanıcıya bağla
    const { appointmentId } = req.body;
    if (appointmentId) {
      // Güvenlik: Sadece email adresi ve kliniği eşleşen randevuyu bağla
      await db.query(
        "UPDATE appointments SET user_id = $1 WHERE id = $2 AND patient_email = $3 AND clinic_id = $4",
        [newUserId, appointmentId, email, req.clinic_id]
      );
    }

    res.json({ success: true, userId: newUserId });
  } catch (err) {
    console.error("Signup Hata:", err);
    res.status(500).json({ error: "Sunucu hatasi" });
  }
});

app.post("/api/login", async (req, res) => {
  const { email, password } = req.body;

  try {
    // Kullanıcıyı ararken bağlı olduğu kliniğin subdomain ve adını da çekiyoruz
    const result = await db.query(`
      SELECT u.*, c.subdomain as clinic_subdomain, c.name as clinic_name, c.specialist_type 
      FROM users u 
      LEFT JOIN clinics c ON u.clinic_id = c.id 
      WHERE u.email = $1
    `, [email]);

    // 1. Kullanıcı bulundu mu?
    if (result.rows.length > 0) {
      const user = result.rows[0];
      const match = await bcrypt.compare(password, user.password);

      if (!match) {
        return res.status(400).json({ error: "E-posta adresi veya şifre hatalı." });
      }

      // HASTALAR İÇİN KONTROL (user.role === 'user'):
      // Bir hasta üye OLMADIĞI bir doktorun alt domaininden kesinlikle giriş yapamaz!
      if (user.role === 'user') {
        if (req.clinic_id && req.clinic_id !== 1 && req.clinic_id !== user.clinic_id) {
          const specialistLabel = user.specialist_type === 'dietitian' ? 'Diyetisyen' : 'Psikolog / Doktor';
          return res.status(403).json({ 
            error: `Bu uzmanın sistemine kayıtlı değilsiniz. Lütfen kayıtlı olduğunuz ${specialistLabel} (${user.clinic_name || 'kendi uzmanınız'}) web sitesi üzerinden veya ana platformdan giriş yapınız.` 
          });
        }
      }

      // YÖNLENDİRME (redirectUrl) MANTIĞI:
      let redirectUrl = null;
      const host = req.get('host') || '';
      const isLocal = host.includes('localhost');

      // DURUM A: Hasta Ana Domainden (req.clinic_id === 1) giriş yaptıysa -> Kendi doktorunun alt domainine yönlendir!
      if (user.role === 'user' && (req.clinic_id === 1 || !req.clinic_id) && user.clinic_subdomain) {
        if (isLocal) {
          redirectUrl = `http://${user.clinic_subdomain}.localhost:3000/profile.html`;
        } else if (host.includes('.loca.lt')) {
          redirectUrl = `https://${user.clinic_subdomain}.loca.lt/profile.html`;
        } else if (host.includes('.serveo.net')) {
          redirectUrl = `https://${user.clinic_subdomain}.serveo.net/profile.html`;
        } else {
          redirectUrl = `https://${user.clinic_subdomain}.fastterapi.com/profile.html`;
        }
      }

      // DURUM B: Doktor/Diyetisyen Ana Domainden giriş yaptıysa -> Kendi alt domainindeki admin paneline yönlendir!
      if (user.role === 'admin' && (req.clinic_id === 1 || !req.clinic_id) && user.clinic_subdomain) {
        if (isLocal) {
          redirectUrl = `http://${user.clinic_subdomain}.localhost:3000/admin.html`;
        } else if (host.includes('.loca.lt')) {
          redirectUrl = `https://${user.clinic_subdomain}.loca.lt/admin.html`;
        } else if (host.includes('.serveo.net')) {
          redirectUrl = `https://${user.clinic_subdomain}.serveo.net/admin.html`;
        } else {
          redirectUrl = `https://${user.clinic_subdomain}.fastterapi.com/admin.html`;
        }
      }

      // DURUM C: Süper Admin
      if (user.role === 'superadmin') {
        redirectUrl = 'super-admin.html';
      }

      const token = jwt.sign(
        {
          id: user.id,
          clinic_id: user.clinic_id,
          role: user.role,
          token_version: user.token_version,
        },
        JWT_SECRET,
        { expiresIn: "1d" },
      );

      return res.json({
        token,
        role: user.role,
        name: user.name,
        userId: user.id,
        clinicId: user.clinic_id,
        clinicSubdomain: user.clinic_subdomain,
        redirectUrl: redirectUrl
      });
    }

    // 2. Kullanıcı yoksa, Bekleyen Başvurulara bak (Ana sitedeyken veya genel girişte bakılır)
    if (req.clinic_id === 1) {
      const requestResult = await db.query("SELECT * FROM clinic_requests WHERE email = $1 AND status = 'pending'", [email]);
      if (requestResult.rowCount > 0) {
        const pendingReq = requestResult.rows[0];
        const isMatch = await bcrypt.compare(password, pendingReq.password);
        if (isMatch) {
          return res.status(202).json({ 
            status: "pending", 
            message: "Başvurunuz değerlendirme aşamasındadır. Onaylandığında kendi panelinize giriş yapabileceksiniz." 
          });
        }
      }
    }

    return res.status(400).json({ error: "E-posta adresi veya şifre hatalı." });

  } catch (err) {
    console.error("Login Error:", err);
    res.status(500).json({ error: "Giriş sırasında bir hata oluştu." });
  }
});

// Şifremi Unuttum - Token Oluştur ve Mail Gönder
app.post("/api/forgot-password", async (req, res) => {
  const { email } = req.body;

  try {
    const userResult = await db.query("SELECT * FROM users WHERE email = $1 AND clinic_id = $2", [email, req.clinic_id]);
    if (userResult.rows.length === 0) {
      return res.status(404).json({ error: "Bu e-posta adresi ile kayıtlı bir kullanıcı bulunamadı." });
    }

    const token = crypto.randomBytes(32).toString("hex");
    const expiry = new Date(Date.now() + 3600000); // 1 saat geçerli

    await db.query(
      "UPDATE users SET reset_token = $1, reset_token_expiry = $2 WHERE email = $3 AND clinic_id = $4",
      [token, expiry, email, req.clinic_id]
    );

    const resetLink = `${req.protocol}://${req.get("host")}/reset-password.html?token=${token}`;

    if (!process.env.RESEND_API_KEY) {
        console.error("E-POSTA AYARLARI EKSİK! (RESEND_API_KEY yok)");
        return res.status(500).json({ error: "Sunucu e-posta ayarları yapılmamış. Lütfen yönetici ile iletişime geçin." });
    }

    console.log(`E-posta gönderimi başlatıldı (Resend HTTP API via Web): ${email}...`);
    
    // E-posta gönderimi (Resend API)
    const resendClient = getResend();
    if (!resendClient) {
        console.error("Resend istemcisi yüklenemedi.");
        return res.status(500).json({ error: "E-posta servisi şu an kullanılamıyor." });
    }
    const { data, error } = await resendClient.emails.send({
      from: `Fast Terapi <${process.env.EMAIL_USER || 'onboarding@resend.dev'}>`, // Eğer kendi alan adınız yoksa 'onboarding@resend.dev' kullanmalısınız.
      to: email,
      subject: "Şifre Yenileme Talebi - Fast Terapi",
      html: `
        <div style="font-family: Arial, sans-serif; padding: 20px; border: 1px solid #eee;">
          <h2 style="color: #25d366;">Şifre Yenileme Talebi</h2>
          <p>Aşağıdaki bağlantıya tıklayarak şifrenizi yenileyebilirsiniz. Bu bağlantı 1 saat boyunca geçerlidir.</p>
          <div style="margin: 30px 0;">
            <a href="${resetLink}" style="background-color: #25d366; color: white; padding: 12px 25px; text-decoration: none; border-radius: 5px; font-weight: bold;">Şifremi Yenile</a>
          </div>
          <p>Eğer bu talebi siz yapmadıysanız lütfen bu e-postayı dikkate almayın.</p>
          <hr style="border: 0; border-top: 1px solid #eee; margin-top: 30px;">
          <p style="color: #888; font-size: 12px;">Bu e-posta Fast Terapi sistemi tarafından otomatik olarak gönderilmiştir.</p>
        </div>
      `
    });

    if (error) {
      console.error("RESEND API HATASI:", error);
      return res.status(500).json({ error: "E-posta gönderilemedi, lütfen tekrar deneyin.", detail: error.message });
    }

    console.log("E-posta başarıyla gönderildi! ✅ ID:", data?.id);
    res.json({ message: "Şifre yenileme bağlantısı e-posta adresinize gönderildi." });
  } catch (err) {
    console.error("FORGOT PASSWORD DETAYLI HATA:", {
      message: err.message,
      stack: err.stack,
      code: err.code
    });
    res.status(500).json({ error: "Bir hata oluştu, lütfen daha sonra tekrar deneyin.", detail: err.message });
  }
});

// Şifre Yenileme - Yeni Şifreyi Kaydet
app.post("/api/reset-password", async (req, res) => {
  const { token, newPassword } = req.body;

  try {
    const userResult = await db.query(
      "SELECT * FROM users WHERE reset_token = $1 AND reset_token_expiry > NOW()",
      [token]
    );

    if (userResult.rows.length === 0) {
      return res.status(400).json({ error: "Geçersiz veya süresi dolmuş bağlantı." });
    }

    const email = userResult.rows[0].email;
    const hashedPassword = await bcrypt.hash(newPassword, 10);

    // Şifreyi güncelle ve token_version'ı artır (tüm cihazlardan çıkış yapılması için)
    await db.query(
      "UPDATE users SET password = $1, token_version = token_version + 1, reset_token = NULL, reset_token_expiry = NULL WHERE email = $2",
      [hashedPassword, email]
    );

    res.json({ message: "Şifreniz başarıyla güncellendi. Giriş yapabilirsiniz." });
  } catch (err) {
    console.error("Reset password error:", err);
    res.status(500).json({ error: "Bir hata oluştu, lütfen daha sonra tekrar deneyin." });
  }
});

//ABOUT UPDATE
app.post(
  "/api/site-content/about",
  authenticateAdmin,
  upload.single("image"),
  async (req, res) => {
    try {
      console.log("BODY:", req.body);
      console.log("FILE:", req.file);

      let imagePath = null;

      if (req.file) {
        imagePath = "/uploads/" + req.file.filename;
      }

      const {
        about_title,
        about_text,
        feature_title1,
        feature_title2,
        feature_title3,
        feature_desc1,
        feature_desc2,
        feature_desc3,
        feature1,
        feature2,
        feature3,
        feature4,
        whatsapp_number,
      } = req.body;

      const result = await db.query(
        `
        UPDATE site_content
        SET
          about_title=$1,
          about_text=$2,
          feature_title1=$3,
          feature_title2=$4,
          feature_title3=$5,
          feature_desc1=$6,
          feature_desc2=$7,
          feature_desc3=$8,
          feature1=$9,
          feature2=$10,
          feature3=$11,
          feature4=$12,
          about_image=COALESCE($13, about_image),
          whatsapp_number=COALESCE($14, whatsapp_number),
          updated_at=NOW()
        WHERE clinic_id=$15
        RETURNING *
      `,
        [
          about_title || '',
          about_text || '',
          feature_title1 || '',
          feature_title2 || '',
          feature_title3 || '',
          feature_desc1 || '',
          feature_desc2 || '',
          feature_desc3 || '',
          feature1 || '',
          feature2 || '',
          feature3 || '',
          feature4 || '',
          imagePath,
          whatsapp_number || null,
          req.clinic_id
        ],
      );

      if (result.rowCount === 0) {
        // Eğer o kliniğin satırı yoksa oluştur
        await db.query(`INSERT INTO site_content (clinic_id, about_title, whatsapp_number) VALUES ($1, $2, $3)`, [req.clinic_id, about_title || 'Hakkımızda', whatsapp_number || null]);
      }

      res.json({ success: true });
    } catch (err) {
      console.error("ABOUT UPDATE ERROR:", {
        message: err.message,
        code: err.code,
        detail: err.detail,
        stack: err.stack
      });

      res.status(500).json({
        error: "Veritabanı Güncelleme Hatası",
        detail: err.message,
        code: err.code
      });
    }
  },
);

// General Settings Update (Title, Logo, WhatsApp)
app.post("/api/site-content/settings", authenticateAdmin, upload.single("logo"), async (req, res) => {
  const { whatsapp_number, site_title, contact_address, contact_phone, contact_email, working_hours } = req.body;
  let logo_url = null;

  if (req.file) {
    logo_url = `/uploads/${req.file.filename}`;
  }

  try {
    // Önce mevcut veriyi kontrol et
    const checkRes = await db.query("SELECT id FROM site_content WHERE clinic_id = $1", [req.clinic_id]);
    const clinicCheck = await db.query("SELECT specialist_type FROM clinics WHERE id = $1", [req.clinic_id]);
    const clinicSpecType = clinicCheck.rowCount > 0 && clinicCheck.rows[0].specialist_type ? clinicCheck.rows[0].specialist_type : 'psychologist';

    if (checkRes.rowCount === 0) {
      await db.query(
        `INSERT INTO site_content (
          clinic_id, whatsapp_number, site_title, site_logo_url, 
          about_title, about_text, about_image,
          feature_title1, feature_title2, feature_title3, 
          feature_desc1, feature_desc2, feature_desc3, 
          feature1, feature2, feature3, feature4,
          contact_address, contact_phone, contact_email, working_hours, specialist_type
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22)`,
        [
          req.clinic_id, whatsapp_number || null, site_title || null, logo_url || null, 
          'Hakkımızda', '', '',
          '', '', '', 
          '', '', '', 
          '', '', '', '',
          contact_address || null, contact_phone || null, contact_email || null, working_hours || null,
          clinicSpecType
        ]
      );
    } else {
      let query = "UPDATE site_content SET whatsapp_number = $1, site_title = $2, contact_address = $4, contact_phone = $5, contact_email = $6, working_hours = $7, specialist_type = $8";
      let params = [whatsapp_number || null, site_title || null, req.clinic_id, contact_address || null, contact_phone || null, contact_email || null, working_hours || null, clinicSpecType];

      if (logo_url) {
        query += ", site_logo_url = $9";
        params.push(logo_url);
      }

      query += " WHERE clinic_id = $3";
      await db.query(query, params);
    }

    res.json({ success: true, logo_url: logo_url });
  } catch (err) {
    console.error("SETTINGS UPDATE ERROR:", err);
    res.status(500).json({ error: "Sunucu hatası", detail: err.message, code: err.code });
  }
});

//Doktorları getir
app.get("/api/doctors", async (req, res) => {
  try {
    let result;
    if (req.clinic_id && req.clinic_id !== 1) {
      result = await db.query(`
        SELECT d.*, 
               COALESCE(rev.avg_rating, 0)::float as avg_rating,
               COALESCE(rev.reviews_count, 0)::int as reviews_count
        FROM doctors d
        LEFT JOIN (
          SELECT 
            clinic_id,
            AVG(rating)::float as avg_rating,
            COUNT(*) as reviews_count
          FROM reviews
          GROUP BY clinic_id
        ) rev ON d.clinic_id = rev.clinic_id
        WHERE d.clinic_id = $1 
        ORDER BY d.id DESC
      `, [req.clinic_id]);
    } else {
      result = await db.query(`
        SELECT d.*, c.subdomain, 
               COALESCE(NULLIF(d.image_path, ''), NULLIF(sc.about_image, ''), CASE WHEN d.specialist_type = 'dietitian' THEN './assets/images/dietitian-hero-banner.jpg' ELSE './assets/images/hero-banner.png' END) as image_path,
               sc.about_text,
               COALESCE(rev.avg_rating, 0)::float as avg_rating,
               COALESCE(rev.reviews_count, 0)::int as reviews_count
        FROM doctors d
        LEFT JOIN clinics c ON d.clinic_id = c.id
        LEFT JOIN site_content sc ON sc.clinic_id = d.clinic_id
        LEFT JOIN (
          SELECT 
            clinic_id,
            AVG(rating)::float as avg_rating,
            COUNT(*) as reviews_count
          FROM reviews
          GROUP BY clinic_id
        ) rev ON d.clinic_id = rev.clinic_id
        WHERE d.is_active = true AND d.clinic_id != 1
        ORDER BY d.id DESC
      `);
    }
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    res.json(result.rows);
  } catch (err) {
    console.error("DOCTOR GET ERROR:", err);
    res.status(500).json({ error: "Doktor verileri alınamadı" });
  }
});

// Doktor ekle (Admin)
app.post("/api/doctors", authenticateAdmin, upload.single("image"), async (req, res) => {
  try {
    const {
      full_name,
      title,
      phone,
      email,
      instagram,
      twitter,
      facebook,
      linkedin,
      is_active,
      bio,
    } = req.body;

    const isActiveBool = is_active === 'true' || is_active === true;

    let imagePath = null;
    if (req.file) {
      imagePath = "/uploads/" + req.file.filename;
    }

    await db.query(
      `
        INSERT INTO doctors (
          clinic_id,
          full_name,
          title,
          image_path,
          phone,
          email,
          instagram,
          twitter,
          facebook,
          linkedin,
          is_active,
          bio
        )
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
      `,
      [
        req.clinic_id,
        full_name,
        title,
        imagePath,
        phone,
        email,
        instagram,
        twitter,
        facebook,
        linkedin,
        isActiveBool,
        bio
      ],
    );

    res.json({ success: true });
  } catch (err) {
    console.error("DOCTOR INSERT ERROR:", err);
    res.status(500).json({ error: "Doktor ekleme hatası", detail: err.message });
  }
});

//Doctor Delete
app.delete("/api/doctors/:id", authenticateAdmin, async (req, res) => {
  const id = parseInt(req.params.id);

  try {
    const result = await db.query(
      "DELETE FROM doctors WHERE id = $1 AND clinic_id = $2 RETURNING id",
      [id, req.clinic_id],
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ error: "Doktor bulunamadı veya yetkiniz yok" });
    }

    res.json({ message: "Doktor silindi" });
  } catch (err) {
    console.error("DELETE ERROR:", err.message);
    res.status(500).json({ error: err.message });
  }
});

//Doctor update
app.put("/api/doctors/:id", authenticateAdmin, upload.single("image"), async (req, res) => {
  try {
    const id = req.params.id;
    const {
      full_name,
      title,
      phone,
      email,
      instagram,
      twitter,
      facebook,
      linkedin,
      is_active,
      bio,
    } = req.body;

    let imagePath = null;
    if (req.file) {
      imagePath = "/uploads/" + req.file.filename;
    }

    await db.query(
      `UPDATE doctors 
       SET full_name=$1, 
           title=$2, 
           image_path=COALESCE($3, image_path), 
           phone=$4, 
           email=$5, 
           instagram=$6, 
           twitter=$7, 
           facebook=$8, 
           linkedin=$9,
           is_active=$10,
           bio=$11,
           updated_at=NOW()
       WHERE id=$12`,
      [
        full_name,
        title,
        imagePath,
        phone,
        email,
        instagram,
        twitter,
        facebook,
        linkedin,
        is_active === "true" || is_active === true,
        bio,
        id,
      ],
    );

    res.json({ success: true, message: "Güncellendi" });
  } catch (err) {
    console.error("UPDATE ERROR:", err);
    res.status(500).json({ error: "Güncelleme başarısız", detail: err.message });
  }
});

//id ile doktor getir

app.get("/api/doctors/:id", async (req, res) => {
  try {
    const result = await db.query("SELECT * FROM doctors WHERE id = $1", [
      req.params.id,
    ]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Doktor bulunamadı" });
    }

    res.json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Sunucu hatası" });
  }
});

//Service all

// Tüm hizmetleri al
app.get("/api/services", async (req, res) => {
  try {
    let result;
    if (req.clinic_id) {
      result = await db.query("SELECT * FROM services WHERE clinic_id = $1 ORDER BY id ASC", [req.clinic_id]);
    } else {
      result = await db.query("SELECT * FROM services ORDER BY id ASC");
    }
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Hizmetler alınamadı" });
  }
});

//id service

app.get("/api/services/:id", async (req, res) => {
  const { id } = req.params;
  try {
    const result = await db.query("SELECT * FROM services WHERE id = $1 AND clinic_id = $2", [id, req.clinic_id]);
    if (result.rows.length === 0)
      return res.status(404).json({ error: "Hizmet bulunamadı" });
    res.json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Hizmet alınamadı" });
  }
});

//insert service
app.post("/api/services", authenticateAdmin, upload.single("image"), async (req, res) => {
  try {
    const { title, dsc, price } = req.body;
    if (!title || !dsc) return res.status(400).json({ error: "Başlık ve açıklama gerekli" });

    let imagePath = null;
    if (req.file) {
      imagePath = "/uploads/" + req.file.filename;
    }

    const result = await db.query(
      `INSERT INTO services (clinic_id, title, dsc, image_path, price) 
       VALUES ($1, $2, $3, $4, $5) 
       RETURNING *`,
      [req.clinic_id, title, dsc, imagePath, price || null],
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Hizmet eklenemedi" });
  }
});

// POST yeni hizmet (Tekrarlanan rota kaldırıldı ve üsttekiyle birleştirildi)

// PUT güncelleme (sadece title, dsc, image_path ve price)
app.put("/api/services/:id", authenticateAdmin, upload.single("image"), async (req, res) => {
  const { id } = req.params;
  const { title, dsc, price } = req.body;

  try {
    let imagePath = null;
    if (req.file) {
      imagePath = "/uploads/" + req.file.filename;
    }

    const result = await db.query(
      `UPDATE services
       SET title = COALESCE($1, title),
           dsc = COALESCE($2, dsc),
           image_path = COALESCE($3, image_path),
           price = $4,
           updated_at = NOW()
       WHERE id = $5 AND clinic_id = $6
       RETURNING *`,
      [title, dsc, imagePath, price || null, id, req.clinic_id],
    );

    if (result.rows.length === 0)
      return res.status(404).json({ error: "Hizmet bulunamadı veya yetkiniz yok" });
    res.json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Hizmet güncellenemedi" });
  }
});

// DELETE hizmet
app.delete("/api/services/:id", authenticateAdmin, async (req, res) => {
  const { id } = req.params;
  try {
    const result = await db.query(
      "DELETE FROM services WHERE id = $1 AND clinic_id = $2 RETURNING *",
      [id, req.clinic_id],
    );
    if (result.rows.length === 0)
      return res.status(404).json({ error: "Hizmet bulunamadı veya yetkiniz yok" });
    res.json({ message: "Hizmet silindi", service: result.rows[0] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Hizmet silinemedi" });
  }
});

// ==========================================
// FINANS & BAKİYE VE PARA ÇEKME API'LERİ
// ==========================================

// Bakiye ve Finans Durumu Getir (Doktor/Clinic Admin İçin)
app.get("/api/finance/balance", authenticateAdmin, async (req, res) => {
  try {
    const clinicId = req.clinic_id;
    // Kliniğin güncel bakiyesi
    const clinicRes = await db.query("SELECT balance FROM clinics WHERE id = $1", [clinicId]);
    if (clinicRes.rowCount === 0) return res.status(404).json({ error: "Klinik bulunamadı" });
    
    const balance = parseFloat(clinicRes.rows[0].balance || 0);
    
    // Toplam kazanılan miktar (Tamamlanan randevulardan doktor paylarının toplamı)
    const earningsRes = await db.query(
      "SELECT SUM(doctor_share) as total_earnings FROM transactions WHERE clinic_id = $1",
      [clinicId]
    );
    const totalEarnings = parseFloat(earningsRes.rows[0].total_earnings || 0);
    
    // Toplam çekilen miktar (Onaylanan para çekme talepleri)
    const withdrawalsRes = await db.query(
      "SELECT SUM(amount) as total_withdrawn FROM withdrawals WHERE clinic_id = $1 AND status = 'approved'",
      [clinicId]
    );
    const totalWithdrawn = parseFloat(withdrawalsRes.rows[0].total_withdrawn || 0);

    // Çekim günü kontrolü (Ayın 10, 20 veya 30'u mu?)
    const today = new Date();
    const day = today.getDate();
    const isWithdrawalDay = (day === 10 || day === 20 || day === 30);

    // Randevu istatistikleri (İptal ve Katılmama Oranları için)
    const appStatsRes = await db.query(
      `SELECT 
        COUNT(*) as total,
        COUNT(CASE WHEN status = 'İptal Edildi' THEN 1 END) as cancelled,
        COUNT(CASE WHEN status = 'Katılmadı' THEN 1 END) as no_show,
        COUNT(CASE WHEN status = 'Tamamlandı' THEN 1 END) as completed
       FROM appointments WHERE clinic_id = $1`,
      [clinicId]
    );
    const totalApps = parseInt(appStatsRes.rows[0].total || 0);
    const cancelledApps = parseInt(appStatsRes.rows[0].cancelled || 0);
    const noShowApps = parseInt(appStatsRes.rows[0].no_show || 0);
    const completedApps = parseInt(appStatsRes.rows[0].completed || 0);

    const cancellationRate = totalApps > 0 ? (cancelledApps / totalApps) * 100 : 0;
    const noShowRate = totalApps > 0 ? (noShowApps / totalApps) * 100 : 0;

    // Ortalama Seans Ücreti (Average Ticket)
    const totalRevRes = await db.query(
      "SELECT SUM(amount) as total_rev FROM transactions WHERE clinic_id = $1 AND type = 'earning'",
      [clinicId]
    );
    const totalRevenueVal = parseFloat(totalRevRes.rows[0].total_rev || 0);
    const averageTicket = completedApps > 0 ? totalRevenueVal / completedApps : 0;

    // LTV (Lifetime Value - Net)
    const uniquePatientsRes = await db.query(
      "SELECT COUNT(DISTINCT patient_phone) as unique_patients FROM appointments WHERE clinic_id = $1 AND status = 'Tamamlandı'",
      [clinicId]
    );
    const uniquePatients = parseInt(uniquePatientsRes.rows[0].unique_patients || 0);
    const ltv = uniquePatients > 0 ? totalEarnings / uniquePatients : 0;

    // MoM Growth (Aylık Ciro Büyüme Oranı)
    const monthlyRevRes = await db.query(
      `SELECT 
        SUM(CASE WHEN created_at >= date_trunc('month', CURRENT_DATE) THEN doctor_share ELSE 0 END) as this_month_rev,
        SUM(CASE WHEN created_at >= date_trunc('month', CURRENT_DATE - INTERVAL '1 month') AND created_at < date_trunc('month', CURRENT_DATE) THEN doctor_share ELSE 0 END) as last_month_rev
       FROM transactions WHERE clinic_id = $1 AND type = 'earning'`,
      [clinicId]
    );
    const thisMonthRev = parseFloat(monthlyRevRes.rows[0].this_month_rev || 0);
    const lastMonthRev = parseFloat(monthlyRevRes.rows[0].last_month_rev || 0);

    let momGrowth = 0;
    if (lastMonthRev > 0) {
      momGrowth = ((thisMonthRev - lastMonthRev) / lastMonthRev) * 100;
    } else if (thisMonthRev > 0) {
      momGrowth = 100.0;
    }
    
    // Ortalama Değerlendirme Puanı ve Yorum Sayısı
    const ratingRes = await db.query(
      "SELECT AVG(rating)::float as avg_rating, COUNT(*) as count FROM reviews WHERE clinic_id = $1",
      [clinicId]
    );
    const averageRating = parseFloat(ratingRes.rows[0].avg_rating || 0);
    const reviewsCount = parseInt(ratingRes.rows[0].count || 0);
    
    res.json({
      balance,
      totalEarnings,
      totalWithdrawn,
      isWithdrawalDay,
      currentDay: day,
      cancellationRate,
      noShowRate,
      averageTicket,
      ltv,
      momGrowth,
      averageRating,
      reviewsCount
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Bakiye bilgileri alınamadı" });
  }
});

// Para Çekme Taleplerini Listele (Doktor/Clinic Admin İçin)
app.get("/api/finance/withdrawals", authenticateAdmin, async (req, res) => {
  try {
    const result = await db.query(
      "SELECT * FROM withdrawals WHERE clinic_id = $1 ORDER BY requested_at DESC",
      [req.clinic_id]
    );
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Para çekme talepleri listelenemedi" });
  }
});

// Para Çekme Talebi Oluştur (Doktor/Clinic Admin İçin - Sadece 10, 20, 30. günlerde)
app.post("/api/finance/withdraw", authenticateAdmin, async (req, res) => {
  const { amount, bankName, iban, accountHolder } = req.body;
  const withdrawalAmount = parseFloat(amount);
  
  if (!withdrawalAmount || withdrawalAmount <= 0) {
    return res.status(400).json({ error: "Lütfen geçerli bir tutar girin." });
  }
  if (!bankName || !iban || !accountHolder) {
    return res.status(400).json({ error: "Lütfen banka adı, IBAN ve alıcı ismi alanlarını doldurun." });
  }
  
  try {
    // Tarih kontrolü (Ayın 10, 20 ve 30'u)
    const today = new Date();
    const day = today.getDate();
    if (day !== 10 && day !== 20 && day !== 30) {
      return res.status(400).json({ error: "Para çekme talepleri sadece ayın 10, 20 ve 30. günlerinde yapılabilir." });
    }
    
    await db.query("BEGIN");
    
    // Kliniğin güncel bakiyesini kilitleyerek oku
    const clinicRes = await db.query("SELECT balance FROM clinics WHERE id = $1 FOR UPDATE", [req.clinic_id]);
    if (clinicRes.rowCount === 0) {
      await db.query("ROLLBACK");
      return res.status(404).json({ error: "Klinik bulunamadı." });
    }
    
    const balance = parseFloat(clinicRes.rows[0].balance || 0);
    if (balance < withdrawalAmount) {
      await db.query("ROLLBACK");
      return res.status(400).json({ error: "Yetersiz bakiye." });
    }
    
    // Bakiyeden talep edilen tutarı hemen düş (rezerve et)
    await db.query("UPDATE clinics SET balance = balance - $1 WHERE id = $2", [withdrawalAmount, req.clinic_id]);
    
    // Talep kaydı oluştur
    const result = await db.query(
      `INSERT INTO withdrawals (clinic_id, amount, bank_name, iban, account_holder, status)
       VALUES ($1, $2, $3, $4, $5, 'pending') RETURNING *`,
      [req.clinic_id, withdrawalAmount, bankName, iban, accountHolder]
    );
    
    await db.query("COMMIT");
    res.status(201).json({ 
      message: "Para çekme talebiniz alındı. Süper admin onayından sonra hesabınıza aktarılacaktır.", 
      withdrawal: result.rows[0] 
    });
  } catch (err) {
    await db.query("ROLLBACK");
    console.error(err);
    res.status(500).json({ error: "Para çekme talebi oluşturulurken hata oluştu." });
  }
});

// ==========================================
// SÜPER ADMİN FİNANS & KOMİSYON API'LERİ
// ==========================================

// Süper Admin Finans İstatistikleri
app.get("/api/super-admin/finance/stats", authenticateSuperAdmin, async (req, res) => {
  try {
    // Süper admin komisyon bakiyesi (clinics id=1)
    const clinicRes = await db.query("SELECT commission_balance FROM clinics WHERE id = 1");
    const commissionBalance = parseFloat(clinicRes.rows[0]?.commission_balance || 0);
    
    // Bugüne kadar birikmiş toplam komisyon
    const totalCommRes = await db.query("SELECT SUM(commission) as total_comm FROM transactions");
    const totalCommissions = parseFloat(totalCommRes.rows[0]?.total_comm || 0);
    
    // Bekleyen para çekme talebi sayısı
    const pendingCountRes = await db.query("SELECT COUNT(*) FROM withdrawals WHERE status = 'pending'");
    const pendingCount = parseInt(pendingCountRes.rows[0]?.count || 0);
    
    // Tamamlanmış (ödenmiş) para çekme talepleri toplamı
    const totalWithdrawnRes = await db.query("SELECT SUM(amount) as total_withdrawn FROM withdrawals WHERE status = 'approved'");
    const totalWithdrawn = parseFloat(totalWithdrawnRes.rows[0]?.total_withdrawn || 0);
    
    res.json({
      commissionBalance,
      totalCommissions,
      pendingCount,
      totalWithdrawn
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Finans istatistikleri alınamadı." });
  }
});

// Süper Admin Para Çekme Taleplerini Listele
app.get("/api/super-admin/finance/withdrawals", authenticateSuperAdmin, async (req, res) => {
  try {
    const result = await db.query(`
      SELECT w.*, c.name as clinic_name, c.subdomain as clinic_subdomain
      FROM withdrawals w
      JOIN clinics c ON w.clinic_id = c.id
      ORDER BY w.requested_at DESC
    `);
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Para çekme talepleri listelenemedi." });
  }
});

// Süper Admin Klinik Finans Özetleri (Doktor Doktor Raporlar)
app.get("/api/super-admin/finance/clinics", authenticateSuperAdmin, async (req, res) => {
  try {
    const result = await db.query(`
      SELECT 
        c.id, 
        c.name, 
        c.subdomain, 
        c.balance, 
        c.commission_rate,
        COALESCE(t.total_appointments, 0)::int as total_appointments,
        COALESCE(t.total_revenue, 0)::float as total_revenue,
        COALESCE(t.total_commission, 0)::float as total_commission,
        COALESCE(w.total_withdrawn, 0)::float as total_withdrawn,
        COALESCE(a.total_apps_count, 0)::int as total_apps_count,
        COALESCE(a.completed_apps_count, 0)::int as completed_apps_count,
        COALESCE(rev.avg_rating, 0)::float as avg_rating,
        COALESCE(rev.reviews_count, 0)::int as reviews_count,
        CASE 
          WHEN COALESCE(a.total_apps_count, 0) > 0 
          THEN (COALESCE(a.cancelled_apps_count, 0)::float / a.total_apps_count) * 100.0 
          ELSE 0.0 
        END as cancellation_rate,
        CASE 
          WHEN COALESCE(a.total_apps_count, 0) > 0 
          THEN (COALESCE(a.no_show_apps_count, 0)::float / a.total_apps_count) * 100.0 
          ELSE 0.0 
        END as no_show_rate,
        CASE 
          WHEN COALESCE(a.completed_apps_count, 0) > 0 
          THEN COALESCE(t.total_revenue, 0)::float / a.completed_apps_count 
          ELSE 0.0 
        END as average_ticket,
        CASE 
          WHEN COALESCE(a.unique_completed_patients_count, 0) > 0 
          THEN (COALESCE(t.total_revenue, 0)::float - COALESCE(t.total_commission, 0)::float) / a.unique_completed_patients_count 
          ELSE 0.0 
        END as ltv
      FROM clinics c
      LEFT JOIN (
        SELECT 
          clinic_id, 
          COUNT(id) as total_appointments, 
          SUM(amount) as total_revenue,
          SUM(commission) as total_commission
        FROM transactions
        WHERE type = 'earning'
        GROUP BY clinic_id
      ) t ON c.id = t.clinic_id
      LEFT JOIN (
        SELECT 
          clinic_id, 
          SUM(amount) as total_withdrawn
        FROM withdrawals
        WHERE status = 'approved'
        GROUP BY clinic_id
      ) w ON c.id = w.clinic_id
      LEFT JOIN (
        SELECT 
          clinic_id,
          COUNT(*) as total_apps_count,
          COUNT(CASE WHEN status = 'İptal Edildi' THEN 1 END) as cancelled_apps_count,
          COUNT(CASE WHEN status = 'Katılmadı' THEN 1 END) as no_show_apps_count,
          COUNT(CASE WHEN status = 'Tamamlandı' THEN 1 END) as completed_apps_count,
          COUNT(DISTINCT CASE WHEN status = 'Tamamlandı' THEN patient_phone END) as unique_completed_patients_count
        FROM appointments
        GROUP BY clinic_id
      ) a ON c.id = a.clinic_id
      LEFT JOIN (
        SELECT 
          clinic_id,
          AVG(rating)::float as avg_rating,
          COUNT(*) as reviews_count
        FROM reviews
        GROUP BY clinic_id
      ) rev ON c.id = rev.clinic_id
      WHERE c.id != 1
      ORDER BY total_commission DESC
    `);
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Klinik finans raporları alınamadı." });
  }
});

// Süper Admin Terapist Liderlik Tablosu (Leaderboard)
app.get("/api/super-admin/leaderboard", authenticateSuperAdmin, async (req, res) => {
  try {
    const result = await db.query(`
      WITH patient_sessions AS (
        SELECT 
          clinic_id,
          patient_phone,
          COUNT(*) as session_count
        FROM appointments
        WHERE status = 'Tamamlandı'
        GROUP BY clinic_id, patient_phone
      ),
      retention_stats AS (
        SELECT 
          clinic_id,
          COUNT(DISTINCT patient_phone) as total_patients,
          COUNT(CASE WHEN session_count >= 2 THEN 1 END) as repeat_patients
        FROM patient_sessions
        GROUP BY clinic_id
      ),
      review_stats AS (
        SELECT 
          clinic_id,
          AVG(rating)::float as avg_rating,
          COUNT(*) as total_reviews
        FROM reviews
        GROUP BY clinic_id
      ),
      revenue_stats AS (
        SELECT 
          clinic_id,
          SUM(amount) as total_revenue,
          COUNT(*) as completed_count
        FROM transactions
        WHERE type = 'earning'
        GROUP BY clinic_id
      )
      SELECT 
        c.id, c.name, c.subdomain,
        COALESCE(rev.total_revenue, 0)::float as total_revenue,
        COALESCE(rev.completed_count, 0)::int as completed_count,
        COALESCE(r.avg_rating, 0)::float as avg_rating,
        COALESCE(r.total_reviews, 0)::int as total_reviews,
        COALESCE(ret.total_patients, 0)::int as total_patients,
        COALESCE(ret.repeat_patients, 0)::int as repeat_patients
      FROM clinics c
      LEFT JOIN revenue_stats rev ON c.id = rev.clinic_id
      LEFT JOIN review_stats r ON c.id = r.clinic_id
      LEFT JOIN retention_stats ret ON c.id = ret.clinic_id
      WHERE c.id != 1;
    `);

    const clinics = result.rows;
    if (clinics.length === 0) {
      return res.json([]);
    }

    const maxRevenue = Math.max(...clinics.map(c => c.total_revenue), 0);

    const scoredClinics = clinics.map(c => {
      const avgRating = c.avg_rating || 0;
      const ratingScore = c.total_reviews > 0 ? (avgRating / 5.0) * 100 : 80;

      const totalPatients = c.total_patients || 0;
      const repeatPatients = c.repeat_patients || 0;
      const retentionRate = totalPatients > 0 ? (repeatPatients / totalPatients) * 100 : 0;
      const retentionScore = retentionRate;

      const revenueScore = maxRevenue > 0 ? (c.total_revenue / maxRevenue) * 100 : 0;

      const performanceScore = Math.round(
        (ratingScore * 0.4) + (retentionScore * 0.3) + (revenueScore * 0.3)
      );

      return {
        id: c.id,
        name: c.name,
        subdomain: c.subdomain,
        total_revenue: c.total_revenue,
        completed_count: c.completed_count,
        avg_rating: avgRating,
        total_reviews: c.total_reviews,
        retention_rate: Math.round(retentionRate),
        performance_score: performanceScore
      };
    });

    scoredClinics.sort((a, b) => b.performance_score - a.performance_score);
    res.json(scoredClinics);
  } catch (err) {
    console.error("Leaderboard API Error:", err);
    res.status(500).json({ error: "Liderlik tablosu verileri alınamadı." });
  }
});

// Klinik Komisyon Oranını Güncelle (Süper Admin)
app.put("/api/super-admin/clinics/:id/commission-rate", authenticateSuperAdmin, async (req, res) => {
  const { id } = req.params;
  const { commissionRate } = req.body;

  if (commissionRate === undefined || isNaN(parseFloat(commissionRate))) {
    return res.status(400).json({ error: "Geçersiz komisyon oranı." });
  }

  const rate = parseFloat(commissionRate);
  if (rate < 0 || rate > 100) {
    return res.status(400).json({ error: "Komisyon oranı %0 ile %100 arasında olmalıdır." });
  }

  try {
    const result = await db.query(
      "UPDATE clinics SET commission_rate = $1 WHERE id = $2 RETURNING *",
      [rate, id]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ error: "Klinik bulunamadı." });
    }

    res.json({ message: "Komisyon oranı başarıyla güncellendi.", clinic: result.rows[0] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Komisyon oranı güncellenirken sunucu hatası oluştu." });
  }
});

// Para Çekme Talebini Onayla (Süper Admin)
app.post("/api/super-admin/withdrawals/:id/approve", authenticateSuperAdmin, async (req, res) => {
  const { id } = req.params;
  try {
    const result = await db.query(
      "UPDATE withdrawals SET status = 'approved', processed_at = CURRENT_TIMESTAMP WHERE id = $1 AND status = 'pending' RETURNING *",
      [id]
    );
    if (result.rowCount === 0) {
      return res.status(400).json({ error: "Bekleyen talep bulunamadı veya işlem zaten tamamlanmış." });
    }
    res.json({ message: "Para çekme talebi onaylandı ve işleme alındı.", withdrawal: result.rows[0] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Talebi onaylarken hata oluştu." });
  }
});

// Para Çekme Talebini Reddet (Süper Admin - İade Yapılır)
app.post("/api/super-admin/withdrawals/:id/reject", authenticateSuperAdmin, async (req, res) => {
  const { id } = req.params;
  try {
    await db.query("BEGIN");
    
    // Bekleyen çekim talebini kilitleyerek sorgula
    const withdrawalRes = await db.query(
      "SELECT * FROM withdrawals WHERE id = $1 AND status = 'pending' FOR UPDATE",
      [id]
    );
    if (withdrawalRes.rowCount === 0) {
      await db.query("ROLLBACK");
      return res.status(400).json({ error: "Bekleyen talep bulunamadı veya işlem zaten tamamlanmış." });
    }
    
    const withdrawal = withdrawalRes.rows[0];
    
    // Talebi reddet
    const updatedWithdrawal = await db.query(
      "UPDATE withdrawals SET status = 'rejected', processed_at = CURRENT_TIMESTAMP WHERE id = $1 RETURNING *",
      [id]
    );
    
    // Tutar kliniğin bakiyesine iade edilir
    await db.query(
      "UPDATE clinics SET balance = balance + $1 WHERE id = $2",
      [parseFloat(withdrawal.amount), withdrawal.clinic_id]
    );
    
    await db.query("COMMIT");
    res.json({ 
      message: "Para çekme talebi reddedildi ve tutar bakiye olarak iade edildi.", 
      withdrawal: updatedWithdrawal.rows[0] 
    });
  } catch (err) {
    await db.query("ROLLBACK");
    console.error(err);
    res.status(500).json({ error: "Talebi reddederken hata oluştu." });
  }
});
