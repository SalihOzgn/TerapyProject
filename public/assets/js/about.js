// about.js

document.addEventListener("DOMContentLoaded", () => {
  renderAboutContent();
});

async function renderAboutContent() {
  try {
    const res = await fetch("/api/site-content" + (window.location.search || ""));
    const data = await res.json();

    const titleEl = document.getElementById("about_title");
    const textEl = document.getElementById("about_text");
    const imageEl = document.getElementById("about_image");

    const fTitle1 = document.getElementById("feature_title1");
    const fTitle2 = document.getElementById("feature_title2");
    const fTitle3 = document.getElementById("feature_title3");

    const fDesc1 = document.getElementById("feature_desc1");
    const fDesc2 = document.getElementById("feature_desc2");
    const fDesc3 = document.getElementById("feature_desc3");

    const f1 = document.getElementById("feature1");
    const f2 = document.getElementById("feature2");
    const f3 = document.getElementById("feature3");
    const f4 = document.getElementById("feature4");

    const isHomePage = window.location.pathname.endsWith("index.html") || window.location.pathname === "/";

    const isSubdomain = (data && data.clinic_id && data.clinic_id !== 1) || Boolean(new URLSearchParams(window.location.search).get('test_subdomain'));
    const isDietitian = isSubdomain && (
      (data && data.specialist_type === 'dietitian') ||
      (data && data.subdomain && data.subdomain.startsWith('dyt-')) ||
      (new URLSearchParams(window.location.search).get('test_subdomain') || '').startsWith('dyt-') ||
      window.location.hostname.startsWith('dyt-')
    );

    // Hero title customization on aboutus.html
    const heroTitle = document.querySelector(".hero-title");
    if (!isHomePage && heroTitle) {
      if (!isSubdomain) {
        heroTitle.innerHTML = `Türkiye'nin Yeni Nesil <br><span style="color: var(--verdigris);">Online Terapi & Beslenme</span> Platformu`;
      } else if (isDietitian) {
        const docName = data.doctor_name || data.clinic_name || "Uzm. Dyt. Elif Kaya";
        heroTitle.innerHTML = `${docName} <br><span style="color: #10b981;">Beslenme & Diyet Danışmanlığı</span>`;
      } else {
        const docName = data.doctor_name || data.clinic_name || "Uzman Psikolog";
        heroTitle.innerHTML = `${docName} <br><span style="color: var(--verdigris);">Klinik Psikoloji & Psikoterapi</span>`;
      }
    }

    // Subtitle badge customization
    const aboutSubtitle = document.getElementById("about-label");
    if (aboutSubtitle) {
      if (!isSubdomain) {
        aboutSubtitle.textContent = "Platform Misyonumuz & Nasıl Çalışır?";
      } else {
        aboutSubtitle.textContent = isDietitian ? "Uzman Diyetisyen Portföyü" : "Terapist Biyografisi";
      }
    }

    // Dynamic DB content
    if (titleEl) titleEl.innerHTML = await window.i18n.t(data.about_title);
    
    if (textEl) {
      const fullText = await window.i18n.t(data.about_text);
      if (isHomePage && fullText.length > 500) {
        textEl.innerHTML = fullText.substring(0, 500) + "...";
      } else {
        textEl.innerHTML = fullText;
      }
    }

    if (imageEl) {
      if (data.about_image) {
        imageEl.src = data.about_image;
      } else if (isDietitian) {
        imageEl.src = './assets/images/dietitian-hero-banner.jpg';
      }
    }

    if (fTitle1) fTitle1.innerHTML = await window.i18n.t(data.feature_title1 || "1. Adım");
    if (fTitle2) fTitle2.innerHTML = await window.i18n.t(data.feature_title2 || "2. Adım");
    if (fTitle3) fTitle3.innerHTML = await window.i18n.t(data.feature_title3 || "3. Adım");

    if (fDesc1) fDesc1.innerHTML = await window.i18n.t(data.feature_desc1);
    if (fDesc2) fDesc2.innerHTML = await window.i18n.t(data.feature_desc2);
    if (fDesc3) fDesc3.innerHTML = await window.i18n.t(data.feature_desc3);

    if (f1) f1.innerHTML = await window.i18n.t(data.feature1);
    if (f2) f2.innerHTML = await window.i18n.t(data.feature2);
    if (f3) f3.innerHTML = await window.i18n.t(data.feature3);
    if (f4) f4.innerHTML = await window.i18n.t(data.feature4);

    const tabBtns = document.querySelectorAll(".tab-btn");
    const tabText = document.querySelector(".tab-text");

    if (tabBtns.length > 0 && tabText) {
      const updateTabContent = async (index) => {
        tabBtns.forEach((b) => b.classList.remove("active"));
        if (tabBtns[index]) tabBtns[index].classList.add("active");

        let desc = "";
        let ctaHtml = "";
        if (index === 0) {
          desc = await window.i18n.t(data.feature_desc1);
          ctaHtml = !isSubdomain ? `<div style="margin-top: 15px;"><a href="doctors.html" class="btn btn-primary" style="display: inline-flex; align-items: center; gap: 6px; padding: 8px 18px; font-size: 1.3rem; border-radius: 6px;"><ion-icon name="search-outline"></ion-icon> Uzmanları İncele</a></div>` : "";
        } else if (index === 1) {
          desc = await window.i18n.t(data.feature_desc2);
          ctaHtml = !isSubdomain ? `<div style="margin-top: 15px;"><a href="doctors.html" class="btn btn-primary" style="display: inline-flex; align-items: center; gap: 6px; padding: 8px 18px; font-size: 1.3rem; border-radius: 6px;"><ion-icon name="calendar-outline"></ion-icon> Uzman Seç & Randevu Al</a></div>` : "";
        } else if (index === 2) {
          desc = await window.i18n.t(data.feature_desc3);
          ctaHtml = !isSubdomain ? `<div style="margin-top: 15px;"><a href="login.html" class="btn btn-primary" style="display: inline-flex; align-items: center; gap: 6px; padding: 8px 18px; font-size: 1.3rem; border-radius: 6px;"><ion-icon name="videocam-outline"></ion-icon> Seansa / Girişe Başla</a></div>` : "";
        }

        tabText.innerHTML = desc + ctaHtml;
      };

      tabBtns.forEach((btn, index) => {
        btn.onclick = () => updateTabContent(index);
      });

      const activeBtnIndex = Array.from(tabBtns).findIndex((b) => b.classList.contains("active"));
      updateTabContent(activeBtnIndex !== -1 ? activeBtnIndex : 0);
    }

  } catch (err) {
    console.error("Hakkımızda içeriği yüklenemedi:", err);
  }
}

window.addEventListener('languageChanged', renderAboutContent);
