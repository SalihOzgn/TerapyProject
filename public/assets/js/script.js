'use strict';

// Cross-subdomain token sync
(function syncSubdomainToken() {
  const params = new URLSearchParams(window.location.search);
  const tokenParam = params.get("token");
  const roleParam = params.get("role");
  const nameParam = params.get("name");
  const userIdParam = params.get("userId");
  let hasSynced = false;

  if (tokenParam) {
    localStorage.setItem("token", tokenParam);
    hasSynced = true;
  }
  if (roleParam) {
    localStorage.setItem("role", roleParam);
    hasSynced = true;
  }
  if (nameParam) {
    localStorage.setItem("name", nameParam);
    hasSynced = true;
  }
  if (userIdParam) {
    localStorage.setItem("userId", userIdParam);
    hasSynced = true;
  }

  if (hasSynced) {
    params.delete("token");
    params.delete("role");
    params.delete("name");
    params.delete("userId");
    const newSearch = params.toString() ? '?' + params.toString() : '';
    window.history.replaceState({}, document.title, window.location.pathname + newSearch);
    if (typeof window.initAuthUI === 'function') {
      window.initAuthUI();
    }
  }
})();





/**
 * add event listener on multiple elements
 */

const addEventOnElements = function (elements, eventType, callback) {
  for (let i = 0, len = elements.length; i < len; i++) {
    elements[i].addEventListener(eventType, callback);
  }
}



/**
 * PRELOADER
 * 
 * preloader will be visible until document load
 */

const preloader = document.querySelector("[data-preloader]");

// Synchronous initial domain check to avoid layout flicker
(function() {
  const host = window.location.hostname;
  let isSub = false;
  if (host.includes('.localhost')) {
    const parts = host.split('.localhost');
    if (parts[0] !== 'localhost' && parts[0] !== '') isSub = true;
  } else {
    const parts = host.split('.');
    if (parts.length >= 3 && parts[0] !== 'www') isSub = true;
  }
  const urlParams = new URLSearchParams(window.location.search);
  if (urlParams.get('test_subdomain')) isSub = true;

  if (isSub) {
    document.documentElement.classList.add('is-subdomain');
    if (document.body) {
      document.body.classList.add('is-subdomain');
      document.body.classList.remove('is-main-domain');
    }
  } else {
    document.documentElement.classList.add('is-main-domain');
    if (document.body) {
      document.body.classList.add('is-main-domain');
      document.body.classList.remove('is-subdomain');
    }
  }
})();

/**
 * LOAD SITE SETTINGS (Title & Logo)
 */

window.loadSiteSettings = async function () {
  try {
    // Check if we are on a subdomain
    const host = window.location.hostname;
    let isSubdomain = false;
    if (host.includes('.localhost')) {
      const parts = host.split('.localhost');
      if (parts[0] !== 'localhost' && parts[0] !== '') isSubdomain = true;
    } else {
      const parts = host.split('.');
      if (parts.length >= 3 && parts[0] !== 'www') isSubdomain = true;
    }

    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.get('test_subdomain')) {
      isSubdomain = true;
    }

    const res = await fetch("/api/site-content" + (window.location.search || ""));
    const data = await res.json();

    if (data && data.clinic_id && data.clinic_id !== 1) {
      isSubdomain = true;
    }

    const isDietitian = (data && data.specialist_type === 'dietitian') ||
                        (data && data.subdomain && data.subdomain.startsWith('dyt-')) ||
                        (urlParams.get('test_subdomain') || '').startsWith('dyt-') ||
                        host.startsWith('dyt-');

    // Expose context globally for i18n and other scripts
    window.isSubdomain = isSubdomain;
    window.specialistType = isDietitian ? 'dietitian' : (data ? data.specialist_type : null);
    window.siteClinicData = data;

    if (isSubdomain) {
      document.body.classList.add('is-subdomain');
      document.body.classList.remove('is-main-domain');

      // Remove or hide main domain specialist signup from navbar
      const navDoctorSignup = document.getElementById('navDoctorSignup');
      if (navDoctorSignup) navDoctorSignup.remove();

      // Hide Doctors link in navigation on subdomains (each subdomain is for ONE doctor)
      const doctorsLinks = document.querySelectorAll('.nav-item-doctors, a[href="doctors.html"]');
      doctorsLinks.forEach(link => {
        const parentLi = link.closest('li');
        if (parentLi) parentLi.style.display = 'none';
        else link.style.display = 'none';
      });

      // Update Nav labels for individual specialist clinic
      const aboutLinks = document.querySelectorAll('a[href="aboutus.html"]');
      aboutLinks.forEach(l => { l.textContent = 'Hakkımda'; });

      const serviceLinks = document.querySelectorAll('a[href="service.html"]');
      serviceLinks.forEach(l => {
        l.textContent = isDietitian ? 'Beslenme & Ücretler' : 'Hizmetler & Ücretler';
      });

      loadPublicReviews();
      loadLatestBlogs();

      // Ensure Appointment and Blog links ARE VISIBLE on subdomains
      document.querySelectorAll('.nav-item-blog, .nav-item-appointment').forEach(el => {
        el.style.display = 'block';
      });
      const appointmentLinks = document.querySelectorAll('a[href="appointment.html"], [data-i18n="nav_appointment"]');
      appointmentLinks.forEach(link => {
        const parentLi = link.closest('li');
        if (parentLi && parentLi.classList.contains('navbar-item')) {
          parentLi.style.display = 'block';
        } else {
          link.style.display = 'flex';
        }
      });
      const blogLinks = document.querySelectorAll('a[href="blog.html"]');
      blogLinks.forEach(link => {
        const parentLi = link.closest('li');
        if (parentLi && parentLi.classList.contains('navbar-item')) {
          parentLi.style.display = 'block';
        } else {
          link.style.display = 'flex';
        }
      });
      
      // Hide doctor signup sections and footer links on subdomains
      const doctorSignupSection = document.getElementById('doctorSignupSection');
      if (doctorSignupSection) doctorSignupSection.style.display = 'none';
      
      const footerDoctorLinks = document.querySelectorAll('[data-i18n="footer_doctor_signup"]');
      footerDoctorLinks.forEach(link => {
        const parentLi = link.closest('li');
        if (parentLi) parentLi.style.display = 'none';
        else link.style.display = 'none';
      });

      // Show patient signup links on subdomains
      const patientSignupLink = document.getElementById('patientSignupLink');
      if (patientSignupLink) patientSignupLink.style.display = 'block';

      // ===============================================
      // DIETITIAN SUBDOMAIN CUSTOM DESIGN & LAYOUT
      // ===============================================
      if (isDietitian) {
        applyDietitianTheme(data);
      }

    } else {
      // Hide Appointment link on the MAIN domain (ana siteden merkezi randevu alınmayacak)
      const appointmentLinks = document.querySelectorAll('a[href="appointment.html"], [data-i18n="nav_appointment"]');
      appointmentLinks.forEach(link => {
        const parentLi = link.closest('li');
        if (parentLi && parentLi.classList.contains('navbar-item')) {
          parentLi.style.display = 'none';
        } else {
          link.style.display = 'none';
        }
      });
      
      // Ensure Doctors link IS VISIBLE on the main domain
      const doctorsLinks = document.querySelectorAll('.nav-item-doctors, a[href="doctors.html"]');
      doctorsLinks.forEach(link => {
        if (link.tagName === 'A') link.textContent = 'Uzmanlarımız';
        const parentLi = link.closest('li');
        if (parentLi) parentLi.style.display = 'block';
        else link.style.display = 'block';
      });

      // Update Nav labels for platform
      const aboutLinks = document.querySelectorAll('a[href="aboutus.html"]');
      aboutLinks.forEach(l => { l.textContent = 'Platform Hakkında'; });

      const serviceLinks = document.querySelectorAll('a[href="service.html"]');
      serviceLinks.forEach(l => { l.textContent = 'Hizmet Alanları'; });

      // Add prominent "Hizmet Veren Ol" button in navbar on main domain
      const navbarList = document.querySelector('.navbar-list');
      if (navbarList) {
        let docLi = document.getElementById('navDoctorSignup');
        if (!docLi) {
          docLi = document.createElement('li');
          docLi.id = 'navDoctorSignup';
          docLi.className = 'navbar-item';
          const loginItem = document.getElementById('loginItem');
          if (loginItem) {
            navbarList.insertBefore(docLi, loginItem);
          } else {
            navbarList.appendChild(docLi);
          }
        }
        docLi.innerHTML = `
          <a href="doctor-signup.html" class="nav-doctor-btn">
            <ion-icon name="medkit-outline"></ion-icon>
            <span>Hizmet Veren Ol</span>
          </a>
        `;
        docLi.style.display = 'block';
      }

      // Hide Blog & Videolar and Appointment on the MAIN domain
      document.querySelectorAll('.nav-item-blog, .nav-item-appointment').forEach(el => {
        el.style.display = 'none';
      });
      const blogLinks = document.querySelectorAll('a[href="blog.html"]');
      blogLinks.forEach(link => {
        const parentLi = link.closest('li');
        if (parentLi && parentLi.classList.contains('navbar-item')) {
          parentLi.style.display = 'none';
        } else {
          link.style.display = 'none';
        }
      });
      
      const latestBlogsSection = document.getElementById('latest-blogs-section');
      if (latestBlogsSection) latestBlogsSection.style.display = 'none';

      // Show doctor signup sections and footer links on main domain
      const doctorSignupSection = document.getElementById('doctorSignupSection');
      if (doctorSignupSection) doctorSignupSection.style.display = 'block';
      
      const footerDoctorLinks = document.querySelectorAll('[data-i18n="footer_doctor_signup"]');
      footerDoctorLinks.forEach(link => {
        const parentLi = link.closest('li');
        if (parentLi) parentLi.style.display = 'list-item';
        else link.style.display = 'inline-block';
      });

      // Hide patient signup links on main domain
      const patientSignupLink = document.getElementById('patientSignupLink');
      const patientSignupSep = document.getElementById('patientSignupSeparator');
      if (patientSignupLink) patientSignupLink.style.display = 'none';
      if (patientSignupSep) patientSignupSep.style.display = 'none';

      // ===============================================
      // MAIN DOMAIN PLATFORM PRESENTATION
      // ===============================================
      applyMainPlatformTheme(data);
    }

    if (data) {
      // Update Title
      if (data.site_title && !(isSubdomain && isDietitian)) {
        document.title = data.site_title;
        window.dynamicClinicName = data.site_title;
        if (typeof window.applyTranslations === 'function') {
          window.applyTranslations();
        }
      }
      
      // Update Logos
      if (data.site_logo_url) {
        const logos = document.querySelectorAll(".logo img, .footer-brand .logo img");
        logos.forEach(img => {
          img.src = data.site_logo_url;
          if (data.site_title) img.alt = data.site_title;
        });
        const favicon = document.querySelector("link[rel*='icon']");
        if (favicon) favicon.href = data.site_logo_url;
      } else if (isSubdomain && !isDietitian) {
        // Psychologist Subdomain: Branded logo if default logo is present
        const docName = data.doctor_name || data.clinic_name || 'Klinik Psikoloji';
        const docTitle = data.doctor_title || 'Uzman Klinik Psikolog';
        const logoLinks = document.querySelectorAll('.logo, .footer-brand .logo');
        logoLinks.forEach(logo => {
          logo.innerHTML = `
            <div style="display: flex; align-items: center; gap: 10px;">
              <div style="width: 44px; height: 44px; border-radius: 12px; background: var(--verdigris); display: flex; align-items: center; justify-content: center; font-size: 2.2rem; color: white; box-shadow: 0 4px 12px rgba(45, 212, 191, 0.4);">🧠</div>
              <div style="display: flex; flex-direction: column; line-height: 1.15;">
                <span style="font-size: 1.9rem; font-weight: 800; color: white; letter-spacing: -0.5px;">${docName}</span>
                <span style="font-size: 1.1rem; font-weight: 600; color: #a5f3fc; text-transform: uppercase; letter-spacing: 0.8px;">${docTitle}</span>
              </div>
            </div>
          `;
        });
      }

      // Update WhatsApp FAB
      const waFab = document.getElementById("whatsappLink");
      if (waFab && data.whatsapp_number) {
        const lang = localStorage.getItem("preferredLanguage") || "tr";
        const text = lang === "en" ? "Hello, I would like to get more information." : "Merhaba, bilgi almak istiyorum.";
        waFab.href = `https://wa.me/${data.whatsapp_number}?text=${encodeURIComponent(text)}`;
        waFab.style.display = "flex";
      } else if (waFab) {
        waFab.style.display = "none";
      }

      // Update Contact Information
      const addrEls = document.querySelectorAll(".dynamic-address");
      const phoneEls = document.querySelectorAll(".dynamic-phone");
      const emailEls = document.querySelectorAll(".dynamic-email");
      const hoursEls = document.querySelectorAll(".dynamic-hours");

      if (data.contact_address) {
        addrEls.forEach(el => el.innerHTML = data.contact_address);
        const mapIframe = document.querySelector("#contact-details .map iframe");
        if (mapIframe) {
          mapIframe.src = `https://maps.google.com/maps?q=${encodeURIComponent(data.contact_address)}&t=&z=15&ie=UTF8&iwloc=&output=embed`;
        }
      }
      if (data.contact_phone) {
        phoneEls.forEach(el => {
          if (el.tagName.toLowerCase() === 'a') {
            el.href = `tel:${data.contact_phone}`;
            el.innerHTML = data.contact_phone;
          } else {
            el.innerHTML = data.contact_phone;
          }
        });
      }
      if (data.contact_email) {
        emailEls.forEach(el => {
          if (el.tagName.toLowerCase() === 'a') {
            el.href = `mailto:${data.contact_email}`;
            el.innerHTML = data.contact_email;
          } else {
            el.innerHTML = data.contact_email;
          }
        });
      }
      if (data.working_hours) {
        hoursEls.forEach(el => el.innerHTML = data.working_hours);
      }
      if (data.site_logo_url) {
        document.querySelectorAll(".contact-clinic-logo").forEach(img => {
          img.src = data.site_logo_url;
        });
      } else if (isSubdomain && data && data.specialist_type !== 'dietitian') {
        document.querySelectorAll(".contact-clinic-logo").forEach(img => {
          img.style.display = 'none';
        });
      }

      highlightActiveNavLink();
      if (window.initAuthUI) window.initAuthUI();
    }
  } catch (err) {
    console.error("Site settings load error:", err);
  }
}

/**
 * HIGHLIGHT ACTIVE NAV LINK
 */
function highlightActiveNavLink() {
  const currentPath = window.location.pathname;
  const navLinks = document.querySelectorAll('.navbar-link');
  navLinks.forEach(link => {
    const href = link.getAttribute('href');
    if (!href || href.startsWith('#') || href.startsWith('http')) return;
    
    const isCurrent = currentPath.endsWith(href) || 
      ((href === 'index.html' || href === '/') && (currentPath === '/' || currentPath.endsWith('/') || currentPath.endsWith('index.html')));
      
    if (isCurrent) {
      link.classList.add('active-nav-link');
    } else {
      link.classList.remove('active-nav-link');
    }
  });
}

/**
 * APPLY MAIN PLATFORM PRESENTATION (Main Domain)
 */
function applyMainPlatformTheme(data) {
  const isHomePage = window.location.pathname.endsWith("index.html") || window.location.pathname === "/" || window.location.pathname.endsWith("/");
  if (!isHomePage) return;

  const heroSection = document.querySelector('.section.hero');
  const heroContent = document.querySelector('.hero-content');
  if (heroSection && heroContent) {
    heroContent.innerHTML = `
      <div style="display: inline-flex; align-items: center; gap: 8px; background: rgba(255, 255, 255, 0.12); color: #ffffff; padding: 8px 20px; border-radius: 50px; font-size: 1.4rem; font-weight: 600; margin-bottom: 24px; border: 1px solid rgba(255, 255, 255, 0.25); backdrop-filter: blur(8px); box-shadow: 0 4px 15px rgba(0, 0, 0, 0.15);" data-reveal="left">
        <span style="font-size: 1.6rem;">✨</span> Türkiye'nin Yeni Nesil Online Terapi & Beslenme Ağı
      </div>
      <h1 class="headline-lg hero-title" data-reveal="left" style="line-height: 1.15; margin-bottom: 22px; color: #ffffff; font-weight: 700; font-family: var(--ff-oswald); font-size: 5.2rem; text-shadow: 0 2px 10px rgba(0, 0, 0, 0.3);">
        Uzman Psikologlar ve Diyetisyenlerle <br />
        <span style="color: #2dd4bf; text-shadow: 0 0 25px rgba(45, 212, 191, 0.35);">Sağlıklı Bir Yaşama</span> Adım Atın
      </h1>
      <p data-reveal="left" style="color: rgba(255, 255, 255, 0.92); font-size: 1.8rem; font-weight: 400; line-height: 1.7; max-width: 620px; margin-bottom: 35px; text-shadow: 0 1px 4px rgba(0, 0, 0, 0.35);">
        Ruhsal ve bedensel sağlığınız ayrılmaz bir bütündür. Alanında uzman, lisanslı psikologlar ve diyetisyenlerle dilediğiniz yerden online görüşün; kendinize özel seanslarla hayat kalitenizi artırın.
      </p>
      <div style="display: flex; flex-wrap: wrap; gap: 15px;" data-reveal="left">
        <a href="doctors.html" class="btn btn-primary" style="display: inline-flex; align-items: center; gap: 8px; padding: 14px 28px; font-size: 1.5rem; font-weight: 700; background: #2dd4bf; color: #003840; border-radius: 8px; box-shadow: 0 4px 15px rgba(45, 212, 191, 0.4); border: none; transition: all 0.3s ease;">
          <ion-icon name="search-outline" style="font-size: 2rem;"></ion-icon> Uzmanları Keşfet
        </a>
        <a href="doctor-signup.html" class="btn btn-secondary" style="display: inline-flex; align-items: center; gap: 8px; padding: 14px 28px; font-size: 1.5rem; font-weight: 700; background: rgba(255, 255, 255, 0.15); color: #ffffff; border: 1.5px solid rgba(255, 255, 255, 0.4); border-radius: 8px; backdrop-filter: blur(8px); transition: all 0.3s ease;">
          <ion-icon name="business-outline" style="font-size: 2rem; color: #2dd4bf;"></ion-icon> Hizmet Veren Ol
        </a>
      </div>
    `;
  }

  // Section subtitle on main domain
  const aboutSubtitle = document.getElementById("about-label");
  if (aboutSubtitle) {
    aboutSubtitle.innerHTML = "Platformumuz & Çalışma İlkelerimiz";
  }

  // Re-run reveal
  if (typeof window.revealElementOnScroll === 'function') {
    window.revealElementOnScroll();
  }
}

/**
 * APPLY DIETITIAN SUBDOMAIN DESIGN
 */
function applyDietitianTheme(data) {
  document.body.classList.add('dietitian-site');

  const doctorName = data.doctor_name || data.clinic_name || 'Uzm. Dyt. Elif Kaya';
  const doctorTitle = data.doctor_title || 'Beslenme ve Diyet Uzmanı';
  const rawSpecialties = data.doctor_specialties || 'Kilo Verme, Kilo Alma, Sporcu Beslenmesi, İnsülin Direnci, Online Diyet Takibi';
  const specialties = rawSpecialties.split(',').map(s => s.trim()).filter(Boolean);

  // 1. Page Title & Brand
  document.title = `${doctorName} | Beslenme & Diyet Kliniği`;
  window.dynamicClinicName = `${doctorName} - Beslenme & Diyet`;

  // Update Header Logo Text if image is default or missing
  const logoLinks = document.querySelectorAll('.logo, .footer-brand .logo');
  logoLinks.forEach(logo => {
    if (!data.site_logo_url || data.site_logo_url.includes('fast-terapi-logo')) {
      logo.innerHTML = `
        <div style="display: flex; align-items: center; gap: 10px;">
          <div style="width: 44px; height: 44px; border-radius: 12px; background: #10b981; display: flex; align-items: center; justify-content: center; font-size: 2.2rem; color: white; box-shadow: 0 4px 12px rgba(16, 185, 129, 0.4);">🌿</div>
          <div style="display: flex; flex-direction: column; line-height: 1.15;">
            <span style="font-size: 2rem; font-weight: 800; color: white; letter-spacing: -0.5px;">${doctorName}</span>
            <span style="font-size: 1.15rem; font-weight: 600; color: #a7f3d0; text-transform: uppercase; letter-spacing: 1px;">${doctorTitle}</span>
          </div>
        </div>
      `;
    }
  });

  // Ensure no "VKİ Hesapla" in navbar
  const existingNavVki = document.getElementById('navVkiCalc');
  if (existingNavVki) existingNavVki.remove();

  const isHomePage = window.location.pathname.endsWith("index.html") || window.location.pathname === "/" || window.location.pathname.endsWith("/");

  if (!isHomePage) {
    const strayVki = document.getElementById('vki-calculator');
    if (strayVki) strayVki.remove();
    const strayProcess = document.getElementById('diet-process');
    if (strayProcess) strayProcess.remove();
  }

  // 3. Hero Section Redesign (only on index.html)
  if (isHomePage) {
    const heroSection = document.querySelector('.section.hero');
    const heroContent = document.querySelector('.hero-content');
    const heroBanner = document.querySelector('.hero-banner');

  if (heroSection && heroContent && heroBanner) {
    const tagsHtml = specialties.map(tag => `
      <span class="diet-tag-item">
        <ion-icon name="nutrition-outline" style="color: #10b981; font-size: 1.6rem;"></ion-icon>
        ${tag}
      </span>
    `).join('');

    heroContent.innerHTML = `
      <div class="diet-hero-badge" data-reveal="left">
        <span class="badge-icon">🌿</span> ${doctorTitle} - Kişiye Özel Beslenme Danışmanlığı
      </div>
      <h1 class="headline-lg hero-title" data-reveal="left" style="line-height: 1.15;">
        Aç Kalmadan, Bilimsel ve Sürdürülebilir <br />
        <span class="diet-hero-title-highlight">${doctorName}</span> ile Hedefinize Ulaşın
      </h1>
      <p class="diet-hero-desc title-md" data-reveal="left">
        Katı diyet listeleri, yasaklar ve açlık krizleri olmadan; yaşam tarzınıza, biyokimyanıza ve günlük temponuza özel hazırlanan beslenme programı ile hayalinizdeki forma kalıcı olarak kavuşun.
      </p>
      <div class="diet-specialties-tags" data-reveal="left">
        ${tagsHtml}
      </div>
      <div class="diet-hero-buttons" data-reveal="left">
        <a href="appointment.html" class="btn btn-primary" style="display: inline-flex; align-items: center; gap: 8px; font-size: 1.5rem; padding: 14px 30px;">
          <ion-icon name="calendar-outline" style="font-size: 2rem;"></ion-icon> Online Randevu Al
        </a>
        <a href="#vki-calculator" class="btn btn-outline-diet">
          <ion-icon name="calculator-outline" style="font-size: 2rem;"></ion-icon> Ücretsiz VKİ Hesapla
        </a>
      </div>
    `;

    const heroImgSrc = data.doctor_image || './assets/images/dietitian-hero-banner.jpg';
    heroBanner.innerHTML = `
      <div class="diet-banner-wrapper">
        <div class="diet-floating-badge diet-floating-badge-2">
          <div class="badge-icon-box">🥗</div>
          <div>
            <div class="badge-text-title">%100 Kişiye Özel Liste</div>
            <div class="badge-text-sub">Metabolizmanıza Uygun</div>
          </div>
        </div>
        <img
          src="${heroImgSrc}"
          width="520"
          height="460"
          loading="eager"
          alt="${doctorName}"
          class="diet-banner-img"
          onerror="this.src='./assets/images/dietitian-hero-banner.jpg'"
        />
        <div class="diet-floating-badge diet-floating-badge-1">
          <div class="badge-icon-box">⚖️</div>
          <div>
            <div class="badge-text-title">Haftalık Takip</div>
            <div class="badge-text-sub">Yağ & Kas Analizi</div>
          </div>
        </div>
      </div>
    `;
  }

  // 4. Inject Interactive VKİ (BMI) Calculator Section
  if (heroSection && !document.getElementById('vki-calculator')) {
    const vkiSection = document.createElement('section');
    vkiSection.id = 'vki-calculator';
    vkiSection.className = 'section vki-section';
    vkiSection.innerHTML = `
      <div class="container">
        <div class="vki-wrapper">
          <!-- Left: Input Form -->
          <div class="vki-form-side">
            <p class="section-subtitle title-lg" style="color: #10b981; font-weight: 700; text-transform: uppercase; letter-spacing: 1.5px; margin-bottom: 8px;">
              Ücretsiz Ön Değerlendirme
            </p>
            <h2 class="vki-title">Online VKİ & İdeal Kilo Hesaplayıcı</h2>
            <p class="vki-subtitle">
              Boy, kilo, yaş ve cinsiyet bilgilerinizi girerek vücut kitle indeksinizi, ideal kilo hedefinizi ve günlük su ihtiyacınızı anında öğrenin.
            </p>

            <div class="vki-gender-group">
              <label class="vki-gender-label">Cinsiyetiniz:</label>
              <div class="gender-toggle">
                <button type="button" class="gender-btn active" id="vkiGenderFemale" onclick="selectVkiGender('female')">
                  <ion-icon name="female-outline" style="font-size: 1.8rem;"></ion-icon> Kadın
                </button>
                <button type="button" class="gender-btn" id="vkiGenderMale" onclick="selectVkiGender('male')">
                  <ion-icon name="male-outline" style="font-size: 1.8rem;"></ion-icon> Erkek
                </button>
              </div>
            </div>

            <div class="vki-grid-inputs">
              <div class="vki-input-box">
                <label for="vkiHeight">Boyunuz (cm)</label>
                <input type="number" id="vkiHeight" placeholder="Örn: 168" value="168" min="100" max="250" />
              </div>
              <div class="vki-input-box">
                <label for="vkiWeight">Kilonuz (kg)</label>
                <input type="number" id="vkiWeight" placeholder="Örn: 65" value="65" min="30" max="300" />
              </div>
              <div class="vki-input-box">
                <label for="vkiAge">Yaşınız</label>
                <input type="number" id="vkiAge" placeholder="Örn: 28" value="28" min="10" max="100" />
              </div>
            </div>

            <button type="button" class="vki-calc-btn" id="vkiCalculateBtn" onclick="calculateVkiResult()">
              <ion-icon name="flash-outline" style="font-size: 2.2rem;"></ion-icon> Hesapla ve Analiz Et
            </button>
          </div>

          <!-- Right: Result Display -->
          <div class="vki-result-side">
            <div class="vki-result-card">
              <div class="vki-result-heading">Vücut Kitle İndeksiniz (VKİ)</div>
              <div class="vki-score-display">
                <span class="vki-score-num" id="vkiResultScore">23.0</span>
                <span style="font-size: 2rem; font-weight: 700; color: #065f46;">kg/m²</span>
              </div>
              <div>
                <span class="vki-status-pill status-normal" id="vkiResultStatus">Normal / Sağlıklı Kilo</span>
              </div>

              <div class="vki-metrics-row">
                <div class="vki-metric-tile">
                  <div class="vki-metric-label">
                    <ion-icon name="flag-outline" style="color: #10b981; font-size: 1.6rem;"></ion-icon> İdeal Kilo Aralığı
                  </div>
                  <div class="vki-metric-val" id="vkiIdealWeight">52 - 68 kg</div>
                </div>
                <div class="vki-metric-tile">
                  <div class="vki-metric-label">
                    <ion-icon name="water-outline" style="color: #0284c7; font-size: 1.6rem;"></ion-icon> Günlük Su İhtiyacı
                  </div>
                  <div class="vki-metric-val" id="vkiWaterIntake">2.1 Litre</div>
                </div>
                <div class="vki-metric-tile" style="grid-column: 1 / -1;">
                  <div class="vki-metric-label">
                    <ion-icon name="flame-outline" style="color: #ea580c; font-size: 1.6rem;"></ion-icon> Tahmini Bazal Metabolizma Hızı (BMR)
                  </div>
                  <div class="vki-metric-val" id="vkiBmr">~1,440 kcal / gün</div>
                </div>
              </div>

              <div class="vki-action-cta">
                <a href="appointment.html" class="btn btn-primary" style="display: flex; align-items: center; justify-content: center; gap: 8px;">
                  <ion-icon name="calendar-outline" style="font-size: 2rem;"></ion-icon> Bu Verilerle Diyet Randevusu Al
                </a>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
    heroSection.parentNode.insertBefore(vkiSection, heroSection.nextSibling);

    // Attach real-time input listeners
    ['vkiHeight', 'vkiWeight', 'vkiAge'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('input', window.calculateVkiResult);
    });
    window.calculateVkiResult();
  }

  // 5. Inject "4 Adımda Beslenme Danışmanlığı Süreci" Section
  const serviceSection = document.querySelector('.service');
  if (serviceSection && !document.getElementById('diet-process')) {
    const processSection = document.createElement('section');
    processSection.id = 'diet-process';
    processSection.className = 'section diet-process-section';
    processSection.innerHTML = `
      <div class="container">
        <div class="diet-process-header">
          <p class="section-subtitle title-lg" style="color: #10b981; font-weight: 700; text-transform: uppercase; letter-spacing: 1.5px;">
            Nasıl Çalışıyoruz?
          </p>
          <h2 class="diet-process-title">4 Adımda Sağlıklı Yaşam ve Diyet Sürecimiz</h2>
          <p style="color: #6b7280; font-size: 1.5rem; line-height: 1.6;">
            Aç kalmadan, yasaksız ve günlük hayatınıza tamamen uyumlu bir beslenme disiplini kazanmanız için baştan sona yanınızdayız.
          </p>
        </div>

        <div class="diet-process-grid">
          <!-- Step 1 -->
          <div class="process-step-card">
            <span class="process-step-num">01</span>
            <div>
              <div class="process-step-icon">
                <ion-icon name="clipboard-outline"></ion-icon>
              </div>
              <h3 class="process-step-title">Kapsamlı Anamnez & Tahlil</h3>
              <p class="process-step-desc">
                Yaşam tarzınız, çalışma saatleriniz, besin tercihleriniz ve güncel kan tahlili değerleriniz ayrıntılı olarak incelenir.
              </p>
            </div>
          </div>

          <!-- Step 2 -->
          <div class="process-step-card">
            <span class="process-step-num">02</span>
            <div>
              <div class="process-step-icon">
                <ion-icon name="restaurant-outline"></ion-icon>
              </div>
              <h3 class="process-step-title">Kişiye Özel Yasaksız Liste</h3>
              <p class="process-step-desc">
                Sevdiğiniz yiyecekleri dışlamayan, metabolizmanızı hızlandıran ve kolay uygulanabilir haftalık beslenme planı hazırlanır.
              </p>
            </div>
          </div>

          <!-- Step 3 -->
          <div class="process-step-card">
            <span class="process-step-num">03</span>
            <div>
              <div class="process-step-icon">
                <ion-icon name="speedometer-outline"></ion-icon>
              </div>
              <h3 class="process-step-title">Haftalık Takip & Analiz</h3>
              <p class="process-step-desc">
                Haftalık düzenli tartı ve mezura ölçümlerinizle yağ ve kas oranınız takip edilir, liste gidişatınıza göre güncellenir.
              </p>
            </div>
          </div>

          <!-- Step 4 -->
          <div class="process-step-card">
            <span class="process-step-num">04</span>
            <div>
              <div class="process-step-icon">
                <ion-icon name="chatbubbles-outline"></ion-icon>
              </div>
              <h3 class="process-step-title">7/24 WhatsApp & Motivasyon</h3>
              <p class="process-step-desc">
                Restoran seçimlerinde, alışverişte veya kaçamak sonrasında diyetisyeniniz sadece bir mesaj uzağınızda.
              </p>
            </div>
          </div>
        </div>
      </div>
    `;
    serviceSection.parentNode.insertBefore(processSection, serviceSection);
  }
  } // End if (isHomePage)

  // 6. Update About Section for Dietitian
  const aboutTitle = document.getElementById('about_title');
  const aboutText = document.getElementById('about_text');
  const aboutImage = document.getElementById('about_image');
  const f1 = document.getElementById('feature1');
  const f2 = document.getElementById('feature2');
  const f3 = document.getElementById('feature3');
  const f4 = document.getElementById('feature4');

  if (aboutTitle) {
    aboutTitle.innerHTML = `${doctorName} ile Bilimsel Beslenme`;
  }
  if (aboutText) {
    if (data.doctor_bio && data.doctor_bio.trim()) {
      aboutText.innerHTML = data.doctor_bio;
    } else {
      aboutText.innerHTML = `Kliniğimizde her bireyin metabolizmasının, biyokimyasal dengesinin ve hedeflerinin benzersiz olduğuna inanıyoruz. Amacımız kısa vadeli geçici zayıflama değil; sürdürülebilir, sağlıklı ve dengeli bir beslenme kültürünü hayatınıza kalıcı olarak yerleştirmektir.`;
    }
  }
  if (aboutImage) {
    aboutImage.src = data.doctor_image || './assets/images/dietitian-hero-banner.jpg';
  }
  if (f1) f1.innerHTML = 'Kişiye ve Metabolizmaya Özel Beslenme Planı';
  if (f2) f2.innerHTML = 'Kan Tahlilleri ve Biyokimya Odaklı Takip';
  if (f3) f3.innerHTML = 'Aç Kalmadan Sürdürülebilir Yasaksız Diyet';
  if (f4) f4.innerHTML = 'Haftalık Yağ-Kas Analizi ve Sürekli İletişim';

  // 7. Update Services Section Subtitle/Title
  const serviceSubtitle = document.querySelector('.service .section-subtitle');
  if (serviceSubtitle) {
    serviceSubtitle.innerHTML = 'Kişiselleştirilmiş Beslenme Paketleri';
  }

  // 8. Appointment Page Customizations
  const appointmentHeading = document.querySelector('.appointment-card h3');
  if (appointmentHeading) {
    appointmentHeading.innerHTML = `🌿 ${doctorName} <br><span style="font-size: 2rem; color: #10b981;">Beslenme & Diyet Randevusu</span>`;
  }

  // Re-run scroll reveal
  if (typeof window.revealElementOnScroll === 'function') {
    window.revealElementOnScroll();
  }
}

/**
 * BMI / VKİ CALCULATOR HELPER FUNCTIONS
 */
let currentVkiGender = 'female';

window.selectVkiGender = function(gender) {
  currentVkiGender = gender;
  const femaleBtn = document.getElementById('vkiGenderFemale');
  const maleBtn = document.getElementById('vkiGenderMale');
  if (femaleBtn && maleBtn) {
    if (gender === 'female') {
      femaleBtn.classList.add('active');
      maleBtn.classList.remove('active');
    } else {
      maleBtn.classList.add('active');
      femaleBtn.classList.remove('active');
    }
  }
  window.calculateVkiResult();
};

window.calculateVkiResult = function() {
  const hInput = document.getElementById('vkiHeight');
  const wInput = document.getElementById('vkiWeight');
  const aInput = document.getElementById('vkiAge');

  if (!hInput || !wInput) return;

  const height = parseFloat(hInput.value) || 168;
  const weight = parseFloat(wInput.value) || 65;
  const age = parseFloat(aInput ? aInput.value : 28) || 28;

  const heightM = height / 100;
  const bmi = (weight / (heightM * heightM)).toFixed(1);

  const scoreEl = document.getElementById('vkiResultScore');
  const statusEl = document.getElementById('vkiResultStatus');
  const idealEl = document.getElementById('vkiIdealWeight');
  const waterEl = document.getElementById('vkiWaterIntake');
  const bmrEl = document.getElementById('vkiBmr');

  if (scoreEl) scoreEl.textContent = bmi;

  // Status calculation
  let statusText = 'Normal / Sağlıklı Kilo';
  let statusClass = 'status-normal';

  if (bmi < 18.5) {
    statusText = 'Zayıf / Düşük Kilo';
    statusClass = 'status-underweight';
  } else if (bmi >= 18.5 && bmi < 25) {
    statusText = 'Normal / İdeal Kilo';
    statusClass = 'status-normal';
  } else if (bmi >= 25 && bmi < 30) {
    statusText = 'Fazla Kilolu';
    statusClass = 'status-overweight';
  } else {
    statusText = '1. Derece Obezite';
    statusClass = 'status-obese';
  }

  if (statusEl) {
    statusEl.textContent = statusText;
    statusEl.className = `vki-status-pill ${statusClass}`;
  }

  // Ideal weight range: BMI 18.5 - 24.9
  const minIdeal = Math.round(18.5 * heightM * heightM);
  const maxIdeal = Math.round(24.9 * heightM * heightM);
  if (idealEl) idealEl.textContent = `${minIdeal} - ${maxIdeal} kg`;

  // Water intake: weight * 0.033 L
  const water = (weight * 0.033).toFixed(1);
  if (waterEl) waterEl.textContent = `${water} Litre / gün`;

  // BMR (Harris-Benedict equation)
  let bmr = 0;
  if (currentVkiGender === 'female') {
    bmr = Math.round(655.1 + (9.563 * weight) + (1.850 * height) - (4.676 * age));
  } else {
    bmr = Math.round(66.5 + (13.75 * weight) + (5.003 * height) - (6.75 * age));
  }
  if (bmrEl) bmrEl.textContent = `~${bmr.toLocaleString('tr-TR')} kcal / gün`;
};


window.addEventListener("load", function () {
  if (preloader) {
    preloader.classList.add("loaded");
  }
  document.body.classList.add("loaded");
  window.loadSiteSettings(); // Load title and logo on page load
});



/**
 * MOBILE NAVBAR
 * 
 * show the mobile navbar when click menu button
 * and hidden after click menu close button or overlay
 */

const navbar = document.querySelector("[data-navbar]");
const navTogglers = document.querySelectorAll("[data-nav-toggler]");
const overlay = document.querySelector("[data-overlay]");

const toggleNav = function () {
  navbar.classList.toggle("active");
  overlay.classList.toggle("active");
  document.body.classList.toggle("nav-active");
}

addEventOnElements(navTogglers, "click", toggleNav);



/**
 * HEADER & BACK TOP BTN
 * 
 * active header & back top btn when window scroll down to 100px
 */

const header = document.querySelector("[data-header]");
const backTopBtn = document.querySelector("[data-back-top-btn]");

const activeElementOnScroll = function () {
  if (window.scrollY > 30) {
    if (header) header.classList.add("active");
    if (backTopBtn) backTopBtn.classList.add("active");
  } else {
    if (header) header.classList.remove("active");
    if (backTopBtn) backTopBtn.classList.remove("active");
  }
}

window.addEventListener("scroll", activeElementOnScroll);



/**
 * SCROLL REVEAL
 */

window.revealElementOnScroll = function () {
  const revealElements = document.querySelectorAll("[data-reveal]");
  for (let i = 0, len = revealElements.length; i < len; i++) {
    if (revealElements[i].getBoundingClientRect().top < window.innerHeight / 1.15) {
      revealElements[i].classList.add("revealed");
    } else {
      revealElements[i].classList.remove("revealed");
    }
  }
}

window.addEventListener("scroll", window.revealElementOnScroll);

window.addEventListener("load", window.revealElementOnScroll);

/**
 * AUTH UI & DROPDOWN
 */

window.initAuthUI = function () {
  const token = localStorage.getItem("token");
  const role = localStorage.getItem("role");
  const userName = localStorage.getItem("name") || "Kullanıcı";

  const loginItem = document.getElementById("loginItem");
  const userMenu = document.getElementById("userMenu");
  const userNameEl = document.getElementById("userName");
  const adminLink = document.getElementById("adminLink");
  const logoutBtn = document.getElementById("logoutBtn");

  if (token) {
    document.body.classList.add("user-logged-in");
    if (loginItem) {
      loginItem.classList.add("auth-hidden");
      loginItem.style.setProperty("display", "none", "important");
    }
    if (userMenu) {
      userMenu.classList.remove("auth-hidden");
      userMenu.style.setProperty("display", "flex", "important");
    }
    if (userNameEl) userNameEl.textContent = userName;

    // Asynchronously fetch profile if name or role is missing
    if (!localStorage.getItem("name") || localStorage.getItem("name") === "Kullanıcı" || !localStorage.getItem("role")) {
      fetch("/api/user/me", {
        headers: { "Authorization": `Bearer ${token}` }
      })
      .then(res => {
        if (!res.ok) {
          if (res.status === 401 || res.status === 403) {
            // Token expired or invalid
            localStorage.removeItem("token");
            localStorage.removeItem("role");
            localStorage.removeItem("name");
            localStorage.removeItem("userId");
            if (typeof window.initAuthUI === 'function') window.initAuthUI();
          }
          return null;
        }
        return res.json();
      })
      .then(data => {
        if (data && data.user) {
          if (data.user.name) {
            localStorage.setItem("name", data.user.name);
            const updatedNameEl = document.getElementById("userName");
            if (updatedNameEl) updatedNameEl.textContent = data.user.name;
          }
          if (data.user.role) {
            localStorage.setItem("role", data.user.role);
          }
        }
      })
      .catch(() => {});
    }
    
    // Admin Link Gösterimi
    if (adminLink) {
      if (role === "admin") {
        adminLink.style.display = "block";
      } else {
        adminLink.style.display = "none";
      }
    }

    // Süper Admin Link Gösterimi (Sadece Superadmin ise)
    const superAdminLink = document.getElementById("superAdminLink");
    if (superAdminLink) {
      if (role === "superadmin") {
        superAdminLink.style.display = "block";
      } else {
        superAdminLink.style.display = "none";
      }
    }
  } else {
    document.body.classList.remove("user-logged-in");
    if (loginItem) {
      loginItem.classList.remove("auth-hidden");
      loginItem.style.setProperty("display", "flex", "important");
      loginItem.innerHTML = `<a href="login.html" class="navbar-link title-md" data-i18n="nav_login">Giriş Yap</a>`;
    }
    if (userMenu) {
      userMenu.classList.add("auth-hidden");
      userMenu.style.setProperty("display", "none", "important");
    }
  }

  // Logout Logic
  if (logoutBtn && !logoutBtn.dataset.logoutAttached) {
    logoutBtn.dataset.logoutAttached = "true";
    logoutBtn.addEventListener("click", function (e) {
      e.preventDefault();
      localStorage.removeItem("token");
      localStorage.removeItem("role");
      localStorage.removeItem("userId");
      localStorage.removeItem("name");
      window.location.href = "login.html";
    });
  }

  // Dropdown Toggle (Desktop & Mobile)
  const userDropdown = document.querySelector(".user-dropdown");
  const userTrigger = document.querySelector(".user-trigger");
  
  if (userTrigger && userDropdown && !userTrigger.dataset.dropdownAttached) {
    userTrigger.dataset.dropdownAttached = "true";
    userTrigger.addEventListener("click", function(e) {
      e.stopPropagation();
      userDropdown.classList.toggle("active");
    });

    // Close dropdown when clicking outside
    document.addEventListener("click", function(e) {
      if (!userDropdown.contains(e.target)) {
        userDropdown.classList.remove("active");
      }
    });
  }
};

// Auto-run initAuthUI immediately & on DOM ready & on load
if (document.readyState === 'loading') {
  document.addEventListener("DOMContentLoaded", function () {
    if (window.initAuthUI) window.initAuthUI();
  });
} else {
  if (window.initAuthUI) window.initAuthUI();
}
window.addEventListener("load", function () {
  if (window.initAuthUI) window.initAuthUI();
});

async function loadPublicReviews() {
  const reviewsSection = document.getElementById("client-reviews-section");
  const reviewsHeader = document.getElementById("clinic-reviews-avg-header");
  const reviewsList = document.getElementById("clinic-reviews-list");

  if (!reviewsSection || !reviewsList) return;

  try {
    const res = await fetch("/api/public/reviews" + (window.location.search || ""));
    if (!res.ok) throw new Error("Değerlendirmeler getirilemedi.");
    const reviews = await res.json();

    if (reviews.length === 0) {
      reviewsSection.style.display = "none";
      return;
    }

    const isDietitian = document.body.classList.contains('dietitian-site') ||
                        (window.specialistType === 'dietitian') ||
                        (window.siteClinicData && window.siteClinicData.specialist_type === 'dietitian');

    const totalRating = reviews.reduce((sum, r) => sum + r.rating, 0);
    const avgRating = (totalRating / reviews.length).toFixed(1);
    
    const fullStars = Math.floor(avgRating);
    const halfStar = (avgRating % 1) >= 0.5 ? 1 : 0;
    const emptyStars = 5 - fullStars - halfStar;
    const starsStr = "★".repeat(fullStars) + (halfStar ? "½" : "") + "☆".repeat(emptyStars);

    // Dynamic headers based on dietitian vs psychologist
    const subtitleEl = document.getElementById("clinic-reviews-subtitle");
    const titleEl = document.getElementById("clinic-reviews-title");
    if (subtitleEl) {
      subtitleEl.style.color = isDietitian ? "#10b981" : "#4daab1";
      subtitleEl.textContent = isDietitian ? "Danışan Başarı Hikayeleri & Yorumları" : "Danışan Yorumları";
    }
    if (titleEl) {
      titleEl.style.color = isDietitian ? "#064e3b" : "#0f172a";
      titleEl.textContent = isDietitian ? "Beslenme & Diyet Süreci Geri Bildirimleri" : "Seans Sonrası Geri Bildirimler";
    }

    if (reviewsHeader) {
      reviewsHeader.innerHTML = `
        <div style="display: inline-flex; align-items: center; gap: 10px; background: white; padding: 10px 25px; border-radius: 50px; box-shadow: 0 4px 15px rgba(0,0,0,0.05); border: 1px solid ${isDietitian ? '#a7f3d0' : '#e2e8f0'};">
          <span style="color: #f59e0b; font-size: 2.2rem; font-weight: bold; letter-spacing: 2px;">${starsStr}</span>
          <span style="color: ${isDietitian ? '#064e3b' : '#0f172a'}; font-size: 2rem; font-weight: 800;">${avgRating} / 5</span>
          <span style="color: #64748b; font-size: 1.4rem; font-weight: 500;">(${reviews.length} Değerlendirme)</span>
        </div>
      `;
    }

    const cardTopBorder = isDietitian ? "#10b981" : "#4daab1";
    const badgeBg = isDietitian ? "#ecfdf5" : "#f0fdf4";
    const badgeColor = isDietitian ? "#047857" : "#0f766e";
    const defaultService = isDietitian ? "Beslenme Danışmanlığı" : "Terapi Seansı";

    reviewsList.innerHTML = reviews.map(r => {
      const reviewStars = "★".repeat(r.rating) + "☆".repeat(5 - r.rating);
      const date = new Date(r.created_at).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
      const maskedName = r.patient_name ? r.patient_name.split(' ').map(namePart => {
        if (namePart.length <= 1) return namePart;
        return namePart[0] + '*'.repeat(namePart.length - 1);
      }).join(' ') : 'Gizli Danışan';

      return `
        <div style="background: white; border: 1px solid ${isDietitian ? '#d1fae5' : '#e2e8f0'}; border-radius: 16px; padding: 25px; box-shadow: 0 4px 20px rgba(0,0,0,0.02); display: flex; flex-direction: column; justify-content: space-between; transition: transform 0.2s; border-top: 4px solid ${cardTopBorder};" class="review-card-item">
          <div>
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 15px;">
              <span style="color: #f59e0b; font-size: 1.6rem; font-weight: bold; letter-spacing: 1px;">${reviewStars}</span>
              <span style="color: #94a3b8; font-size: 1.2rem;">${date}</span>
            </div>
            <p style="font-size: 1.4rem; line-height: 1.6; color: #334155; font-style: italic; margin-bottom: 15px;">
              "${r.comment || 'Yorumsuz değerlendirme.'}"
            </p>
          </div>
          <div style="display: flex; justify-content: space-between; align-items: center; border-top: 1px solid #f1f5f9; padding-top: 15px; margin-top: auto;">
            <span style="font-weight: 700; color: #0f172a; font-size: 1.3rem;">${maskedName}</span>
            <span style="background: ${badgeBg}; color: ${badgeColor}; padding: 4px 10px; border-radius: 12px; font-size: 1.1rem; font-weight: 600;">${r.service_name || defaultService}</span>
          </div>
        </div>
      `;
    }).join('');

    reviewsSection.style.display = "block";
  } catch (err) {
    console.error("Public reviews render error:", err);
  }
}




async function loadLatestBlogs() {
  const list = document.getElementById('latest-blogs-list');
  if (!list) return;

  try {
    const res = await fetch('/api/blogs');
    const blogs = await res.json();

    if (!Array.isArray(blogs) || blogs.length === 0) {
      list.innerHTML = '<div style="grid-column: 1/-1; text-align: center; color: #64748b; font-size: 1.4rem;">Henüz yayınlanmış bir makale bulunmuyor.</div>';
      return;
    }

    const latest = blogs.slice(0, 3);
    let html = '';

    latest.forEach(item => {
      const formattedDate = new Date(item.created_at).toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric' });
      const tag = item.tags ? item.tags.split(',')[0] : 'Blog';
      
      html += `
        <li>
          <div class="blog-card has-before has-after">
            <div class="meta-wrapper">
              <div class="card-meta">
                <ion-icon name="person-outline"></ion-icon>
                <span class="span">${item.author_name || 'Terapist Tarafından'}</span>
              </div>
              <div class="card-meta">
                <ion-icon name="folder-outline"></ion-icon>
                <span class="span">${tag}</span>
              </div>
            </div>
            <h3 class="headline-sm card-title">${item.title}</h3>
            <time class="title-sm date" datetime="${formattedDate}">${formattedDate}</time>
            <p class="card-text">${(item.content || '').substring(0, 100)}...</p>
            <a href="blog.html" class="btn-text title-lg" data-i18n="read_more">Daha Fazla Oku</a>
          </div>
        </li>
      `;
    });

    list.innerHTML = html;
    
    if (typeof window.applyTranslations === 'function') {
      window.applyTranslations();
    }
  } catch (err) {
    console.error('Latest blogs load error:', err);
    list.innerHTML = '<div style="grid-column: 1/-1; text-align: center; color: red;">Makaleler yüklenirken hata oluştu.</div>';
  }
}

