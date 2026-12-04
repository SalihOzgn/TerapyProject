// services.js

document.addEventListener("DOMContentLoaded", () => {
  loadServiceSelect();
  renderServices();
});

// Sayfadaki hizmet listesini render et
async function renderServices() {
  const serviceList = document.getElementById("dynamic-service-list");
  if (!serviceList) return;

  const hostname = window.location.hostname;
  let isSubdomain = false;
  if (hostname.includes('.localhost') && hostname !== 'localhost') isSubdomain = true;
  else if (hostname.split('.').length >= 3 && hostname.split('.')[0] !== 'www') isSubdomain = true;
  const urlParams = new URLSearchParams(window.location.search);
  if (urlParams.get('test_subdomain')) isSubdomain = true;

  let clinicData = null;
  try {
    const contentRes = await fetch("/api/site-content" + (window.location.search || ""));
    clinicData = await contentRes.json();
    if (clinicData && clinicData.clinic_id && clinicData.clinic_id !== 1) {
      isSubdomain = true;
    }
  } catch (e) {
    console.error("Clinic fetch error:", e);
  }

  // Hero başlığını SADECE service.html sayfasında güncelle (index.html ana sayfa hero'sunu ezmemesi için)
  const isServicePage = window.location.pathname.endsWith("service.html") || window.location.pathname.includes("/service");
  if (isServicePage) {
    const heroTitle = document.querySelector(".hero-title");
    if (heroTitle) {
      const isDietitian = clinicData && (
        clinicData.specialist_type === 'dietitian' ||
        (clinicData.subdomain && clinicData.subdomain.startsWith('dyt-')) ||
        (urlParams.get('test_subdomain') || '').startsWith('dyt-')
      );

      if (!isSubdomain) {
        heroTitle.innerHTML = `Uzmanlık Alanlarımız ve <br><span style="color: var(--verdigris);">Danışmanlık Hizmetleri</span>`;
      } else if (isDietitian) {
        const name = clinicData.doctor_name || clinicData.clinic_name || "Beslenme & Diyet";
        heroTitle.innerHTML = `${name} <br><span style="color: #10b981;">Beslenme Programları & Seanslar</span>`;
      } else if (clinicData) {
        const name = clinicData.doctor_name || clinicData.clinic_name || "Klinik Psikoloji";
        heroTitle.innerHTML = `${name} <br><span style="color: var(--verdigris);">Terapi Seansları & Danışmanlık</span>`;
      }
    }
  }

  if (!isSubdomain) {
    // ==========================================
    // ANA DOMAIN: Platform Hizmet Alanları Kartları
    // ==========================================
    const platformCategories = [
      {
        title: "Bireysel Psikoterapi",
        badge: "🧠 Psikoloji",
        badgeColor: "#e0e7ff",
        textColor: "#4338ca",
        dsc: "Depresyon, kaygı (anksiyete), panik atak, travma ve duygu durum yönetimi alanında lisanslı klinik psikologlarımızla online bire bir seanslar.",
        btnText: "Psikologları İncele",
        link: "doctors.html?branch=psychologist",
        img: "./assets/images/service-1.png"
      },
      {
        title: "Beslenme & Kilo Yönetimi",
        badge: "🥗 Beslenme & Diyet",
        badgeColor: "#dcfce7",
        textColor: "#15803d",
        dsc: "Aç kalmadan, sürdürülebilir ve bilimsel beslenme programları ile sağlıklı kilo verme, kilo alma ve metabolizma hızlandırma takibi.",
        btnText: "Diyetisyenleri İncele",
        link: "doctors.html?branch=dietitian",
        img: "./assets/images/dietitian-hero-banner.jpg"
      },
      {
        title: "Çift & Aile Danışmanlığı",
        badge: "🧠 Psikoloji",
        badgeColor: "#e0e7ff",
        textColor: "#4338ca",
        dsc: "İlişki içi iletişim engelleri, evlilik öncesi danışmanlık, çatışma çözümü ve aile dinamiklerini güçlendirmeye yönelik özel seanslar.",
        btnText: "Uzmanları İncele",
        link: "doctors.html?branch=psychologist",
        img: "./assets/images/service-2.png"
      },
      {
        title: "Sporcu & Performans Beslenmesi",
        badge: "🥗 Beslenme & Diyet",
        badgeColor: "#dcfce7",
        textColor: "#15803d",
        dsc: "Kas kütlesi artışı, vücut yağ oranını optimize etme, antrenman öncesi/sonrası beslenme ve yarışma dönemi profesyonel diyet planı.",
        btnText: "Diyetisyenleri İncele",
        link: "doctors.html?branch=dietitian",
        img: "./assets/images/dietitian-hero-banner.jpg"
      },
      {
        title: "Çocuk & Ergen Danışmanlığı",
        badge: "🧠 Psikoloji",
        badgeColor: "#e0e7ff",
        textColor: "#4338ca",
        dsc: "Sınav kaygısı, dikkat ve odaklanma süreçleri, ergenlik dönemi psikolojik desteği ve aile-çocuk iletişim rehberliği.",
        btnText: "Uzmanları İncele",
        link: "doctors.html?branch=psychologist",
        img: "./assets/images/service-3.png"
      },
      {
        title: "Klinik Beslenme & Hastalıklarda Diyet",
        badge: "🥗 Beslenme & Diyet",
        badgeColor: "#dcfce7",
        textColor: "#15803d",
        dsc: "İnsülin direnci, tip-2 diyabet, PCOS, tiroid (haşimato) ve sindirim sistemi hassasiyetlerinde kan tahlillerine özel tıbbi diyet tedavisi.",
        btnText: "Diyetisyenleri İncele",
        link: "doctors.html?branch=dietitian",
        img: "./assets/images/dietitian-hero-banner.jpg"
      }
    ];

    serviceList.innerHTML = "";
    for (const cat of platformCategories) {
      const li = document.createElement("li");
      li.innerHTML = `
        <div class="service-card" data-reveal="bottom" style="display: flex; flex-direction: column; justify-content: space-between; height: 100%;">
          <div>
            <div class="card-icon" style="overflow: hidden; margin-bottom: 15px;">
              <img src="${cat.img}" width="71" height="71" style="object-fit: cover; border-radius: 12px;" loading="lazy" alt="${cat.title}" onerror="this.src='./assets/images/message1.png'">
            </div>
            <span style="background: ${cat.badgeColor}; color: ${cat.textColor}; padding: 3px 10px; border-radius: 12px; font-weight: 700; font-size: 1.15rem; display: inline-block; margin-bottom: 10px;">${cat.badge}</span>
            <h3 class="headline-sm card-title" style="margin-bottom: 10px;">
              <a href="${cat.link}">${cat.title}</a>
            </h3>
            <p class="card-text" style="font-size: 1.35rem; line-height: 1.6; color: #64748b;">
              ${cat.dsc}
            </p>
          </div>
          <div style="margin-top: 25px; padding-top: 15px; border-top: 1px solid #f1f5f9;">
            <a href="${cat.link}" class="btn btn-primary" style="width: 100%; justify-content: center; font-size: 1.35rem; padding: 10px 15px; border-radius: 8px;">
              <ion-icon name="people-outline" style="font-size: 1.8rem; margin-right: 6px;"></ion-icon> ${cat.btnText}
            </a>
          </div>
        </div>
      `;
      serviceList.appendChild(li);
    }
    if (window.revealElementOnScroll) window.revealElementOnScroll();
    return;
  }

  // ==========================================
  // ALT DOMAIN: Uzmanın Kendi Hizmet Paketleri
  // ==========================================
  try {
    const res = await fetch("/api/services" + (window.location.search || ""));
    const services = await res.json();

    serviceList.innerHTML = "";

    if (services.length === 0) {
      serviceList.innerHTML = `<li style="grid-column: 1/-1; text-align: center; color: #64748b; font-size: 1.5rem; padding: 40px;">Bu uzman henüz hizmet paketi tanımlamamış.</li>`;
      return;
    }

    const isDietitian = clinicData && clinicData.specialist_type === 'dietitian';

    for (const service of services) {
      const title = await window.i18n.t(service.title);
      const fullDsc = await window.i18n.t(service.dsc);
      const shortDsc = fullDsc.length > 120 ? fullDsc.substring(0, 120) + "..." : fullDsc;
      
      const safeTitle = title.replace(/"/g, '&quot;');
      let safeImg = (service.image_path || './assets/images/message1.png').replace(/"/g, '&quot;');
      if (isDietitian && (safeImg.includes('message1') || safeImg.includes('service-1'))) {
        safeImg = './assets/images/dietitian-hero-banner.jpg';
      }
      const safeDsc = fullDsc.replace(/"/g, '&quot;');
      
      const li = document.createElement("li");
      li.innerHTML = `
        <div class="service-card" data-reveal="bottom" style="display: flex; flex-direction: column; justify-content: space-between; height: 100%;">
          <div>
            <div class="card-icon" style="overflow: hidden; margin-bottom: 15px;">
              <img src="${safeImg}" width="71" height="71" style="object-fit: cover; border-radius: 12px;" loading="lazy" alt="icon" onerror="this.src='./assets/images/message1.png'">
            </div>
            <h3 class="headline-sm card-title">
              <a href="appointment.html">${safeTitle}</a>
            </h3>
            <p class="card-text">
              ${shortDsc}
            </p>
          </div>
          <div>
            ${service.price > 0 ? `
              <div class="price-tag" style="margin-top: 15px; font-weight: 700; font-size: 1.9rem; color: ${isDietitian ? '#10b981' : 'var(--verdigris)'};">
                ${service.price} ₺
              </div>
            ` : ''}
            <div style="margin-top: 15px;">
              <a href="appointment.html" class="btn btn-primary" style="width: 100%; justify-content: center; font-size: 1.35rem; padding: 10px 14px; border-radius: 8px; ${isDietitian ? 'background: #10b981; border-color: #10b981;' : ''}">
                <ion-icon name="calendar-outline" style="font-size: 1.8rem; margin-right: 6px;"></ion-icon> Randevu Al
              </a>
            </div>
          </div>
        </div>
      `;
      serviceList.appendChild(li);
    }

    if (window.revealElementOnScroll) window.revealElementOnScroll();
  } catch (err) {
    console.error("Hizmetler render edilemedi:", err);
  }
}

async function showServiceDetails(title, dsc, image_path, isDietitian) {
  const detailsSection = document.getElementById("service-details-section");
  if (detailsSection) detailsSection.style.display = "block";

  const therapistList = document.getElementById("therapist-list");
  if (!therapistList) return;

  therapistList.innerHTML = `
    <li style="width: 100%; grid-column: 1 / -1;">
      <div class="listing-card" style="display: flex; flex-direction: column; gap: 20px; align-items: center; text-align: center; padding: 40px; background: var(--white); border-radius: var(--radius-12); box-shadow: var(--shadow-1);">
        <div class="card-icon" style="width: 120px; height: 120px; border-radius: 50%; overflow: hidden; display: flex; justify-content: center; align-items: center; background: var(--alice-blue); margin-bottom: 20px;">
          <img src="${image_path}" style="max-width: 100%; max-height: 100%;" loading="lazy" alt="${title}" onerror="this.src='./assets/images/message1.png'">
        </div>
        <div>
          <h3 class="headline-sm card-title" style="color: var(--midnight-green); margin-bottom: 15px;">${title}</h3>
          <p class="card-text" style="font-size: 1.4rem; line-height: 1.8; color: var(--gray-web); max-width: 800px;">
            ${dsc}
          </p>
          <div style="margin-top: 30px;">
             <a href="appointment.html" class="btn btn-primary" style="${isDietitian ? 'background: #10b981; border-color: #10b981;' : ''}">Hemen Randevu Al</a>
          </div>
        </div>
      </div>
    </li>
  `;

  therapistList.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function loadServiceSelect() {
  const select = document.getElementById("serviceSelect");
  if (!select) return;

  try {
    const res = await fetch("/api/services");
    const services = await res.json();

    select.innerHTML = "";
    const defaultOption = document.createElement("option");
    defaultOption.value = "";
    defaultOption.textContent = await window.i18n.t("select_service");
    select.appendChild(defaultOption);

    for (const service of services) {
      const option = document.createElement("option");
      option.value = service.id;
      option.textContent = await window.i18n.t(service.title);
      select.appendChild(option);
    }
  } catch (err) {
    console.error(err);
  }
}

window.addEventListener('languageChanged', () => {
  renderServices();
  loadServiceSelect();
});
