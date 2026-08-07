<div align="center">
  <img src="public/assets/images/fast-terapi-logo.png" alt="Fast Terapi Logo" width="220" />
  
  # 🧠 Fast Terapi — Multi-Tenant Psikoloji ve Terapi SaaS Platformu

  [![Node.js](https://img.shields.io/badge/Backend-Node.js-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
  [![Express.js](https://img.shields.io/badge/Framework-Express.js-000000?style=for-the-badge&logo=express&logoColor=white)](https://expressjs.com/)
  [![PostgreSQL](https://img.shields.io/badge/Database-PostgreSQL-4169E1?style=for-the-badge&logo=postgresql&logoColor=white)](https://www.postgresql.org/)
  [![JavaScript](https://img.shields.io/badge/Frontend-Vanilla_JS-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)](https://developer.mozilla.org/)
  [![License](https://img.shields.io/badge/License-MIT-green?style=for-the-badge)](LICENSE)

  <p align="center">
    <b>Doktorlar ve danışanlar için geliştirilmiş, alt alan adı (subdomain) destekli, çok kiracılı (multi-tenant) nesil online terapi ve klinik yönetim platformu.</b>
  </p>
</div>

---

## 🌟 Öne Çıkan Özellikler

### 🏛️ 1. Multi-Tenant SaaS Mimarisi (Alt Alan Adı Yönlendirmesi)
- Her doktor/klinik için özel alt alan adı desteği (`ahmet.fastterapi.com` vb.).
- Ana portal (`fastterapi.com`) üzerinden doktor başvuruları, genel tanıtım ve platform yönetimi.
- Alt alan adlarında sadece o doktora özel randevu takvimi, hizmetler, yorumlar ve blog içerikleri.

### 🎥 2. Gelişmiş Blog & Video Yayın Motoru
- **Kesintisiz Yükleme (XHR & Progress Bar)**: Büyük boyutlu video içerikleri için canlı yüzde çubuklu ve hata korumalı yükleme altyapısı.
- **Dinamik İçerik Filtreleme**: Video rehberler ve psikoloji makaleleri için sekmeli kategori ve arama filtresi.
- **Ana Sayfa Entegrasyonu**: Doktorların kendi alt alan adı ana sayfalarında son 3 yayınlanan içeriğin dinamik kartlar olarak gösterilmesi.

### 🖼️ 3. Doktor Profil Yönetimi
- Doktorların kendi profil sayfaları (`profile.html`) üzerinden fotoğraf yükleyip anında güncelleyebilmesi.
- Yüklenen profil resminin tüm doktor kartlarında ve makale yazarlarında anında senkronize olması.

### 📅 4. Randevu & Online Terapi Odaları
- Canlı randevu takvimi, tarih/saat seçimi ve hizmet kategorizasyonu.
- Dahili görüntülü görüşme (Video Call) odaları bağlantısı ve randevu durum takibi (Bekliyor, Onaylandı, Tamamlandı, İptal).
- Seans sonrası danışan değerlendirme ve yıldızlı yorum sistemi.

### 🌐 5. Çok Dilli Destek (i18n & Akıllı Çeviri)
- Türkçe ve İngilizce dilleri arasında anında geçiş desteği (`TR/EN`).
- Statik ve dinamik içeriklerin (bloglar, hizmetler, randevular) otomatik çevirisi.
- AI destekli otomatik arka plan çeviri servisi (`/api/translate`).

### 📱 6. WhatsApp Bot Entegrasyonu
- WhatsApp bot altyapısı (`Baileys` kütüphanesi) ile otomatik QR kod doğrulama.
- Randevu onayları ve hatırlatmalar için otomatik bildirim desteği.

### 💰 7. Finans & Komisyon Yönetim Paneli
- Doktorlar için bakiye takibi, kazanç analizi ve para çekme (withdrawal) talepleri.
- Süper Admin için komisyon oranları belirleme ve çekim taleplerini onaylama/reddetme süreçleri.

---

## 🛠️ Teknolojik Altyapı (Tech Stack)

| Katman | Teknolojiler |
| :--- | :--- |
| **Backend** | Node.js, Express.js, PostgreSQL (`pg`), Multer (Dosya Yükleme), JWT Auth, Bcrypt, Baileys (WhatsApp Bot) |
| **Frontend** | Vanilla JavaScript (ES6+), Modern HTML5, Custom Vanilla CSS3, FontAwesome 6, SweetAlert2, IonIcons |
| **Mimari** | REST API, SaaS Multi-Tenant Subdomain Handler, Dynamic Content Binding |

---

## 📂 Proje Dizin Yapısı

```bash
psikolog-projesi/
├── public/                     # Frontend Statik Varlıklar ve HTML Sayfaları
│   ├── assets/
│   │   ├── css/                # Tema ve Sayfa Stilleri (style.css vb.)
│   │   ├── js/                 # Sayfa Mantıkları (admin-v2.js, blog.js, i18n.js, script.js vb.)
│   │   └── locales/            # Dil Dosyaları (tr.json, en.json)
│   ├── uploads/                # Yüklenen Profil Fotoğrafları ve Video İçerikleri
│   ├── admin.html              # Doktor Klinik Yönetim Paneli
│   ├── super-admin.html        # Platform Süper Admin Paneli
│   ├── blog.html               # Blog & Videolar Sayfası
│   ├── profile.html            # Kullanıcı / Doktor Profil Sayfası
│   └── conntact.html           # Modern İletişim Sayfası
├── server/                     # Backend Uygulaması
│   ├── app.js                  # Ana Express Sunucusu & API Endpoint'leri
│   ├── db.js                   # PostgreSQL Veritabanı Bağlantısı
│   └── whatsapp-bot.js         # WhatsApp Entegrasyon Botu
└── README.md                   # Proje Dokümantasyonu
```

---

## 🚀 Kurulum ve Çalıştırma

### 1. Depoyu Klonlayın
```bash
git clone https://github.com/SalihOzgn/TerapyProject.git
cd TerapyProject
```

### 2. Bağımlılıkları Yükleyin
```bash
npm install
```

### 3. Çevre Değişkenlerini (`.env`) Ayarlayın
Kök dizinde bir `.env` dosyası oluşturun ve veritabanı bilgilerinizi ekleyin:
```env
PORT=3000
DATABASE_URL=postgresql://kullanici:sifre@localhost:5432/terapy_db
JWT_SECRET=super_gizli_jwt_anahtariniz
```

### 4. Sunucuyu Başlatın
```bash
# Geliştirici modu (Nodemon ile)
npm run dev

# Canlı/Üretim modu
npm start
```

Sunucu `http://localhost:3000` adresinde aktif olacaktır.

---

## 📝 Son Yapılan Güncellemeler (Release Notes)

- ⚡ **Video Upload Engine Refactor**: Fetch API kaynaklı 0-byte yükleme sorunları XHR mekanizması ve canlı yükleme çubuğu (Progress Bar) ile tamamen çözüldü.
- 📸 **Doktor Profil Fotoğrafı Yükleme**: `profile.html` sayfasına doktorlar için özel resim yükleme ve anında canlı önizleme eklendi.
- 🌐 **İçerik & Dil İyileştirmeleri**: Blog ve videolar sayfasındaki tüm static/dynamic alanlar i18n çeviri altyapısına bağlandı.
- 🎨 **İletişim Sayfası Yenilemesi**: `conntact.html` iletişim bilgileri kart yapısı daha modern, şık ve ferah bir tasarıma kavuşturuldu.
- 🔗 **Subdomain Kuralları**: Blog alanı ana siteden kaldırılarak yalnızca doktor alt alan adlarına özel hale getirildi.

---

<div align="center">
  <sub>Tüm Hakları Saklıdır © 2026 <b>Fast Terapi Platformu</b></sub>
</div>
