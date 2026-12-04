const { Pool } = require("pg");
require("dotenv").config();

const isProduction = process.env.NODE_ENV === "production";

// db.js ile aynı bağlantı mantığı
const connectionString = process.env.DATABASE_URL || `postgresql://${process.env.DB_USER}:${process.env.DB_PASSWORD}@${process.env.DB_HOST}:${process.env.DB_PORT}/${process.env.DB_NAME}`;

const pool = new Pool({
  connectionString: connectionString,
  ssl: isProduction ? { rejectUnauthorized: false } : false
});

async function runMigrations() {
  try {
    console.log("Migrationlar başlatılıyor (Render/Local)...");

    // 0. clinics (SaaS - Çoklu Müşteri Tablosu)
    await pool.query(`
      CREATE TABLE IF NOT EXISTS clinics (
        id SERIAL PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        subdomain VARCHAR(100) UNIQUE NOT NULL,
        is_active BOOLEAN DEFAULT true,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);
    
    // Varsayılan Klinik (Mevcut veriler bozulmasın diye id=1 olarak atanacak)
    const clinicRes = await pool.query("SELECT id FROM clinics WHERE id = 1");
    if (clinicRes.rowCount === 0) {
      await pool.query(`INSERT INTO clinics (id, name, subdomain) VALUES (1, 'Merkez Klinik', 'merkez')`);
    }

    // 1. appointments
    await pool.query(`
      CREATE TABLE IF NOT EXISTS appointments (
        id SERIAL PRIMARY KEY,
        clinic_id INTEGER DEFAULT 1 REFERENCES clinics(id),
        patient_name VARCHAR(255),
        patient_phone VARCHAR(50),
        patient_email VARCHAR(255),
        service_id INTEGER,
        doctor_id INTEGER,
        appointment_date TIMESTAMP,
        price DECIMAL(10, 2),
        status VARCHAR(20) DEFAULT 'Bekliyor',
        user_id INTEGER,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);
    try { await pool.query(`ALTER TABLE appointments ADD COLUMN IF NOT EXISTS price DECIMAL(10, 2);`); } catch(e){}
    try { await pool.query(`ALTER TABLE appointments ADD COLUMN IF NOT EXISTS user_id INTEGER;`); } catch(e){}
    try { await pool.query(`ALTER TABLE appointments ADD COLUMN IF NOT EXISTS clinic_id INTEGER DEFAULT 1 REFERENCES clinics(id);`); } catch(e){}
    try { await pool.query(`ALTER TABLE appointments ADD COLUMN IF NOT EXISTS meeting_room VARCHAR(100);`); } catch(e){}
    try { await pool.query(`ALTER TABLE appointments ADD COLUMN IF NOT EXISTS meeting_notes TEXT;`); } catch(e){}
    try { await pool.query(`ALTER TABLE appointments ADD COLUMN IF NOT EXISTS meeting_status VARCHAR(20) DEFAULT 'Bekliyor';`); } catch(e){}
    try { await pool.query(`ALTER TABLE appointments ADD COLUMN IF NOT EXISTS is_preliminary BOOLEAN DEFAULT false;`); } catch(e){}
    try { await pool.query(`ALTER TABLE appointments ADD COLUMN IF NOT EXISTS duration INTEGER DEFAULT 60;`); } catch(e){}

    // 2. services
    await pool.query(`
      CREATE TABLE IF NOT EXISTS services (
        id SERIAL PRIMARY KEY,
        clinic_id INTEGER DEFAULT 1 REFERENCES clinics(id),
        title VARCHAR(255),
        dsc TEXT,
        image_path TEXT,
        price DECIMAL(10, 2),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);
    try { await pool.query(`ALTER TABLE services ADD COLUMN IF NOT EXISTS price DECIMAL(10, 2);`); } catch(e){}
    try { await pool.query(`ALTER TABLE services ALTER COLUMN dsc TYPE TEXT;`); } catch(e){}
    try { await pool.query(`ALTER TABLE services ADD COLUMN IF NOT EXISTS clinic_id INTEGER DEFAULT 1 REFERENCES clinics(id);`); } catch(e){}
    try { await pool.query(`ALTER TABLE services ADD COLUMN IF NOT EXISTS is_preliminary BOOLEAN DEFAULT false;`); } catch(e){}
    try { await pool.query(`ALTER TABLE services ADD COLUMN IF NOT EXISTS duration INTEGER DEFAULT 60;`); } catch(e){}

    // 3. doctors
    await pool.query(`
      CREATE TABLE IF NOT EXISTS doctors (
        id SERIAL PRIMARY KEY,
        clinic_id INTEGER DEFAULT 1 REFERENCES clinics(id),
        full_name VARCHAR(255),
        title VARCHAR(255),
        phone VARCHAR(20),
        email VARCHAR(255),
        instagram VARCHAR(255),
        twitter VARCHAR(255),
        facebook VARCHAR(255),
        linkedin VARCHAR(255),
        image_path TEXT,
        is_active BOOLEAN DEFAULT true,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);
    try { await pool.query(`ALTER TABLE doctors ADD COLUMN IF NOT EXISTS bio TEXT;`); } catch(e){}
    try { await pool.query(`ALTER TABLE doctors ADD COLUMN IF NOT EXISTS clinic_id INTEGER DEFAULT 1 REFERENCES clinics(id);`); } catch(e){}

    // 4. site_content
    await pool.query(`
      CREATE TABLE IF NOT EXISTS site_content (
        id SERIAL PRIMARY KEY,
        clinic_id INTEGER DEFAULT 1 REFERENCES clinics(id),
        site_title TEXT,
        site_logo_url TEXT,
        about_title TEXT,
        about_text TEXT,
        feature_title1 TEXT,
        feature_title2 TEXT,
        feature_title3 TEXT,
        feature_desc1 TEXT,
        feature_desc2 TEXT,
        feature_desc3 TEXT,
        feature1 TEXT,
        feature2 TEXT,
        feature3 TEXT,
        feature4 TEXT,
        about_image TEXT,
        whatsapp_number VARCHAR(20),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);
    try { await pool.query(`ALTER TABLE site_content ADD COLUMN IF NOT EXISTS site_title TEXT;`); } catch(e){}
    try { await pool.query(`ALTER TABLE site_content ADD COLUMN IF NOT EXISTS site_logo_url TEXT;`); } catch(e){}
    try { await pool.query(`ALTER TABLE site_content ADD COLUMN IF NOT EXISTS whatsapp_number VARCHAR(20);`); } catch(e){}
    try { await pool.query(`ALTER TABLE site_content ADD COLUMN IF NOT EXISTS clinic_id INTEGER DEFAULT 1 REFERENCES clinics(id);`); } catch(e){}
    
    // Varsayılan id=1 satırı (Merkez Klinik İçin)
    const res = await pool.query("SELECT id FROM site_content WHERE id = 1 AND clinic_id = 1");
    if (res.rowCount === 0) {
      await pool.query(`INSERT INTO site_content (id, clinic_id, about_title, whatsapp_number) VALUES (1, 1, 'Hakkımızda', '905000000000') ON CONFLICT DO NOTHING`);
    }
    
    // 5. users
    await pool.query(`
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
      );
    `);
    try { await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS surname VARCHAR(100);`); } catch(e){}
    try { await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS phone VARCHAR(20);`); } catch(e){}
    try { await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_token VARCHAR(255);`); } catch(e){}
    try { await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_token_expiry TIMESTAMP;`); } catch(e){}
    try { await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS token_version INTEGER DEFAULT 1;`); } catch(e){}
    try { await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS clinic_id INTEGER DEFAULT 1 REFERENCES clinics(id);`); } catch(e){}
    // Not: Mevcut bir UNIQUE(email) kısıtlaması olabilir, onu silip UNIQUE(clinic_id, email) eklemek daha doğru olur (SaaS için).
    try {
      await pool.query(`ALTER TABLE users DROP CONSTRAINT IF EXISTS users_email_key;`);
      await pool.query(`ALTER TABLE users ADD CONSTRAINT users_clinic_email_key UNIQUE(clinic_id, email);`);
    } catch(e){}

    // 6. patients (WhatsApp Hastaları)
    await pool.query(`
      CREATE TABLE IF NOT EXISTS patients (
        id SERIAL PRIMARY KEY,
        clinic_id INTEGER DEFAULT 1 REFERENCES clinics(id),
        phone VARCHAR(20) UNIQUE NOT NULL,
        name VARCHAR(100) NOT NULL,
        email VARCHAR(100),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // 7. balance columns and tables for clinics, transactions, withdrawals
    await pool.query(`ALTER TABLE clinics ADD COLUMN IF NOT EXISTS balance DECIMAL(12, 2) DEFAULT 0.00;`);
    await pool.query(`ALTER TABLE clinics ADD COLUMN IF NOT EXISTS commission_balance DECIMAL(12, 2) DEFAULT 0.00;`);
    await pool.query(`ALTER TABLE clinics ADD COLUMN IF NOT EXISTS commission_rate DECIMAL(5, 2) DEFAULT 5.00;`);

    await pool.query(`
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

    await pool.query(`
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
    await pool.query(`
      CREATE TABLE IF NOT EXISTS reviews (
        id SERIAL PRIMARY KEY,
        clinic_id INTEGER REFERENCES clinics(id) ON DELETE CASCADE,
        appointment_id INTEGER UNIQUE REFERENCES appointments(id) ON DELETE CASCADE,
        rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
        comment TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // 8. blogs (Doktor Video ve Makale Paylaşımları)
    await pool.query(`
      CREATE TABLE IF NOT EXISTS blogs (
        id SERIAL PRIMARY KEY,
        clinic_id INTEGER DEFAULT 1 REFERENCES clinics(id) ON DELETE CASCADE,
        doctor_id INTEGER REFERENCES doctors(id) ON DELETE SET NULL,
        title VARCHAR(255) NOT NULL,
        content TEXT NOT NULL,
        video_url TEXT,
        image_path TEXT,
        author_name VARCHAR(255),
        tags VARCHAR(255),
        type VARCHAR(50) DEFAULT 'article',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);
    try { await pool.query("ALTER TABLE blogs ADD COLUMN IF NOT EXISTS type VARCHAR(50) DEFAULT 'article';"); } catch(e){}

    // 9. Diyetisyen & Uzmanlık Rolü ve Danışan Beslenme/Ölçüm Tablosu
    try { await pool.query(`ALTER TABLE clinics ADD COLUMN IF NOT EXISTS specialist_type VARCHAR(50) DEFAULT 'psychologist';`); } catch(e){}
    try { await pool.query(`ALTER TABLE doctors ADD COLUMN IF NOT EXISTS specialist_type VARCHAR(50) DEFAULT 'psychologist';`); } catch(e){}
    try { await pool.query(`ALTER TABLE doctors ADD COLUMN IF NOT EXISTS specialties TEXT;`); } catch(e){}
    try { await pool.query(`ALTER TABLE doctors ADD COLUMN IF NOT EXISTS education TEXT;`); } catch(e){}
    try { await pool.query(`ALTER TABLE site_content ADD COLUMN IF NOT EXISTS specialist_type VARCHAR(50) DEFAULT 'psychologist';`); } catch(e){}

    await pool.query(`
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
        specialist_type VARCHAR(50) DEFAULT 'psychologist',
        specialties TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);
    try { await pool.query(`ALTER TABLE clinic_requests ADD COLUMN IF NOT EXISTS specialist_type VARCHAR(50) DEFAULT 'psychologist';`); } catch(e){}
    try { await pool.query(`ALTER TABLE clinic_requests ADD COLUMN IF NOT EXISTS specialties TEXT;`); } catch(e){}

    await pool.query(`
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
    try { await pool.query(`ALTER TABLE diet_measurements ADD COLUMN IF NOT EXISTS user_id INTEGER REFERENCES users(id) ON DELETE SET NULL;`); } catch(e){}
    try { await pool.query(`ALTER TABLE diet_measurements ADD COLUMN IF NOT EXISTS title VARCHAR(255);`); } catch(e){}
    try { await pool.query(`ALTER TABLE diet_measurements ADD COLUMN IF NOT EXISTS water_target VARCHAR(100);`); } catch(e){}
    try { await pool.query(`ALTER TABLE diet_measurements ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT TRUE;`); } catch(e){}

    // 8. Geçmiş tamamlanmış randevuları işlemlere ve bakiyelere yansıtma (Backfill)
    const unbackfilledApps = await pool.query(`
      SELECT a.*, s.price as service_price 
      FROM appointments a
      LEFT JOIN services s ON a.service_id = s.id
      WHERE a.status = 'Tamamlandı'
        AND a.id NOT IN (SELECT appointment_id FROM transactions WHERE appointment_id IS NOT NULL)
      ORDER BY a.id ASC
    `);

    if (unbackfilledApps.rowCount > 0) {
      console.log(`${unbackfilledApps.rowCount} adet geçmiş tamamlanmış randevu için bakiye/işlem kaydı oluşturuluyor...`);
      for (const app of unbackfilledApps.rows) {
        let price = app.price ? parseFloat(app.price) : 0;
        if (!price && app.service_price) {
          price = parseFloat(app.service_price);
        }

        if (price > 0) {
          const commission = price * 0.05;
          const doctorShare = price * 0.95;

          // Kronolojik sırayı bozmamak için randevunun kendi created_at tarihini kullanıyoruz
          await pool.query(
            `INSERT INTO transactions (clinic_id, appointment_id, amount, commission, doctor_share, type, created_at)
             VALUES ($1, $2, $3, $4, $5, 'earning', $6)`,
            [app.clinic_id, app.id, price, commission, doctorShare, app.created_at || new Date()]
          );

          // Doktorun kliniğine bakiye ekle (%95)
          await pool.query(
            "UPDATE clinics SET balance = balance + $1 WHERE id = $2",
            [doctorShare, app.clinic_id]
          );

          // Süper Admin hesabına (%5) komisyon ekle (clinic_id = 1)
          await pool.query(
            "UPDATE clinics SET commission_balance = commission_balance + $1 WHERE id = 1",
            [commission]
          );
        }
      }
      console.log("Geçmiş veriler başarıyla aktarıldı.");
    }

    // Diyetisyen klinikleri için ilk seans ön görüşmesi hizmeti kontrolü
    try {
      const dietitianClinics = await pool.query(
        "SELECT id FROM clinics WHERE specialist_type = 'dietitian'"
      );
      for (const dClinic of dietitianClinics.rows) {
        const existingService = await pool.query(
          "SELECT id FROM services WHERE clinic_id = $1 AND is_preliminary = true LIMIT 1",
          [dClinic.id]
        );
        if (existingService.rowCount === 0) {
          await pool.query(
            `INSERT INTO services (clinic_id, title, dsc, price, image_path, is_preliminary, duration)
             VALUES ($1, 'İlk Seans Ön Görüşmesi (20 Dk)', 'İlk defa randevu alacak danışanlara özel 20 dakikalık ücretsiz tanışma ve ihtiyaç analizi görüşmesi.', 0.00, './assets/images/service-1.png', true, 20)`,
            [dClinic.id]
          );
        }
      }
    } catch (dErr) {
      console.warn("Diyetisyen ön görüşme migration uyarısı:", dErr.message);
    }

    console.log("Tüm migrationlar başarıyla tamamlandı.");
  } catch (err) {
    console.error("Migration HATASI:", err);
  } finally {
    if (require.main === module) {
      await pool.end();
    }
  }
}

if (require.main === module) {
  runMigrations();
}

module.exports = runMigrations;
