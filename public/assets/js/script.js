'use strict';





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

    if (isSubdomain) {
      // Hide Doctors link in navigation on subdomains (because each subdomain is for ONE doctor)
      const doctorsLinks = document.querySelectorAll('a[href="doctors.html"]');
      doctorsLinks.forEach(link => {
        const parentLi = link.closest('li');
        if (parentLi) parentLi.style.display = 'none';
      });

      loadPublicReviews();
      loadLatestBlogs();

      // Ensure Appointment links ARE VISIBLE on subdomains
      const appointmentLinks = document.querySelectorAll('a[href="appointment.html"], [data-i18n="nav_appointment"]');
      appointmentLinks.forEach(link => {
        const parentLi = link.closest('li');
        if (parentLi && parentLi.classList.contains('navbar-item')) {
          parentLi.style.display = 'block';
        } else {
          link.style.display = 'flex'; // or whatever the default was, usually flex/block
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

    } else {
      // Hide Appointment link on the MAIN domain (as requested: ana siteden randevu alınmayacak)
      const appointmentLinks = document.querySelectorAll('a[href="appointment.html"], [data-i18n="nav_appointment"]');
      appointmentLinks.forEach(link => {
        const parentLi = link.closest('li');
        // If it's in the navbar, hide the LI. If it's a button elsewhere, hide the element itself.
        if (parentLi && parentLi.classList.contains('navbar-item')) {
          parentLi.style.display = 'none';
        } else {
          link.style.display = 'none';
        }
      });
      
      // Ensure Doctors link IS VISIBLE on the main domain
      const doctorsLinks = document.querySelectorAll('a[href="doctors.html"]');
      doctorsLinks.forEach(link => {
        const parentLi = link.closest('li');
        if (parentLi) parentLi.style.display = 'block';
      });

      // Hide Blog & Videolar link on the MAIN domain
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
    }

    const res = await fetch("/api/site-content");
    const data = await res.json();
    if (data) {
      // Update Title
      if (data.site_title) {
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
    }
  } catch (err) {
    console.error("Site settings load error:", err);
  }
}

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
  if (window.scrollY > 100) {
    header.classList.add("active");
    backTopBtn.classList.add("active");
  } else {
    header.classList.remove("active");
    backTopBtn.classList.remove("active");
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
    if (loginItem) loginItem.style.display = "none";
    if (userMenu) userMenu.style.display = "block";
    if (userNameEl) userNameEl.textContent = userName;
    
    // Admin Link Gösterimi
    if (adminLink) {
      if (role === "admin") { // Sadece normal adminler görsün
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
    if (loginItem) {
      const host = window.location.hostname;
      let isMain = true;
      if (host.includes('.localhost')) {
        const parts = host.split('.localhost');
        if (parts[0] !== 'localhost' && parts[0] !== '') isMain = false;
      } else {
        const parts = host.split('.');
        if (parts.length >= 3 && parts[0] !== 'www') isMain = false;
      }

      if (isMain) {
        loginItem.innerHTML = `
          <div class="auth-buttons" style="display: flex; gap: 10px; align-items: center;">
            <a href="login.html" class="navbar-link title-md" data-i18n="nav_login">Giriş Yap</a>
            <span style="color: var(--verdigris); opacity: 0.5;">|</span>
            <a href="doctor-signup.html" class="navbar-link title-md" style="color: #ffffff; font-weight: bold;">Hizmet Veren Ol</a>
          </div>
        `;
      } else {
        loginItem.innerHTML = `<a href="login.html" class="navbar-link title-md" data-i18n="nav_login">Giriş Yap</a>`;
      }
      loginItem.style.display = "block";
    }
    if (userMenu) userMenu.style.display = "none";
  }

  // Logout Logic
  if (logoutBtn) {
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
  
  if (userTrigger && userDropdown) {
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
}

async function loadPublicReviews() {
  const reviewsSection = document.getElementById("client-reviews-section");
  const reviewsHeader = document.getElementById("clinic-reviews-avg-header");
  const reviewsList = document.getElementById("clinic-reviews-list");

  if (!reviewsSection || !reviewsList) return;

  try {
    const res = await fetch("/api/public/reviews");
    if (!res.ok) throw new Error("Değerlendirmeler getirilemedi.");
    const reviews = await res.json();

    if (reviews.length === 0) {
      reviewsSection.style.display = "none";
      return;
    }

    const totalRating = reviews.reduce((sum, r) => sum + r.rating, 0);
    const avgRating = (totalRating / reviews.length).toFixed(1);
    
    const fullStars = Math.floor(avgRating);
    const halfStar = (avgRating % 1) >= 0.5 ? 1 : 0;
    const emptyStars = 5 - fullStars - halfStar;
    const starsStr = "★".repeat(fullStars) + (halfStar ? "½" : "") + "☆".repeat(emptyStars);

    if (reviewsHeader) {
      reviewsHeader.innerHTML = `
        <div style="display: inline-flex; align-items: center; gap: 10px; background: white; padding: 10px 25px; border-radius: 50px; box-shadow: 0 4px 15px rgba(0,0,0,0.05); border: 1px solid #e2e8f0;">
          <span style="color: #f59e0b; font-size: 2.2rem; font-weight: bold; letter-spacing: 2px;">${starsStr}</span>
          <span style="color: #0f172a; font-size: 2rem; font-weight: 800;">${avgRating} / 5</span>
          <span style="color: #64748b; font-size: 1.4rem; font-weight: 500;">(${reviews.length} Değerlendirme)</span>
        </div>
      `;
    }

    reviewsList.innerHTML = reviews.map(r => {
      const reviewStars = "★".repeat(r.rating) + "☆".repeat(5 - r.rating);
      const date = new Date(r.created_at).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
      const maskedName = r.patient_name ? r.patient_name.split(' ').map(namePart => {
        if (namePart.length <= 1) return namePart;
        return namePart[0] + '*'.repeat(namePart.length - 1);
      }).join(' ') : 'Gizli Danışan';

      return `
        <div style="background: white; border: 1px solid #e2e8f0; border-radius: 16px; padding: 25px; box-shadow: 0 4px 20px rgba(0,0,0,0.02); display: flex; flex-direction: column; justify-content: space-between; transition: transform 0.2s; border-top: 4px solid #4daab1;" class="review-card-item">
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
            <span style="background: #ecfdf5; color: #047857; padding: 4px 10px; border-radius: 12px; font-size: 1.1rem; font-weight: 600;">${r.service_name || 'Terapi Seansı'}</span>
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

