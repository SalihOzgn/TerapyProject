// public/assets/js/i18n.js

let translations = {};
let trReference = {};
let currentLang = localStorage.getItem('preferredLanguage') || 'tr';

/**
 * Load translations for the given language
 */
async function loadTranslations(lang) {
  try {
    const response = await fetch(`./assets/locales/${lang}.json?v=${Date.now()}`);
    translations = await response.json();
    
    if (Object.keys(trReference).length === 0) {
      const trRes = await fetch(`./assets/locales/tr.json?v=${Date.now()}`);
      trReference = await trRes.json();
    }

    currentLang = lang;
    document.documentElement.lang = lang;
    if (typeof window.applyTranslations === 'function') {
      window.applyTranslations();
    }
    localStorage.setItem('preferredLanguage', lang);
    updateToggleLabel(lang);
    
    window.dispatchEvent(new CustomEvent('languageChanged', { detail: { lang, translations } }));
  } catch (error) {
    console.error('Error loading translations:', error);
  }
}

/**
 * Apply translations to elements with data-i18n attribute (Static)
 */
window.applyTranslations = function() {
  const elements = document.querySelectorAll('[data-i18n]');
  const clinicName = window.dynamicClinicName || "Fast Terapi"; 

  // Detect domain & specialist context
  const host = window.location.hostname;
  let isSub = window.isSubdomain;
  if (isSub === undefined) {
    if (host.includes('.localhost')) {
      const p = host.split('.localhost');
      if (p[0] !== 'localhost' && p[0] !== '') isSub = true;
    } else {
      const p = host.split('.');
      if (p.length >= 3 && p[0] !== 'www') isSub = true;
    }
    const testSub = new URLSearchParams(window.location.search).get('test_subdomain');
    if (testSub) isSub = true;
  }

  const isDietitian = (window.specialistType === 'dietitian') ||
                      (window.siteClinicData && window.siteClinicData.specialist_type === 'dietitian') ||
                      document.body.classList.contains('dietitian-site') ||
                      host.startsWith('dyt-') ||
                      (new URLSearchParams(window.location.search).get('test_subdomain') || '').startsWith('dyt-');

  elements.forEach(element => {
    // Dinamik iletişim bilgilerini statik çevirilerle ezme
    if (element.classList.contains('dynamic-address') || 
        element.classList.contains('dynamic-hours') ||
        element.classList.contains('dynamic-phone') ||
        element.classList.contains('dynamic-email')) {
      return;
    }

    const key = element.getAttribute('data-i18n');

    // Context-aware overrides for navigation links
    if (key === 'nav_services') {
      if (isDietitian) {
        element.innerHTML = (currentLang === 'en') ? 'Nutrition & Pricing' : 'Beslenme & Ücretler';
        return;
      } else if (isSub) {
        element.innerHTML = (currentLang === 'en') ? 'Services & Pricing' : 'Hizmetler & Ücretler';
        return;
      } else {
        element.innerHTML = (currentLang === 'en') ? 'Service Areas' : 'Hizmet Alanları';
        return;
      }
    }

    if (key === 'nav_about') {
      if (isSub) {
        element.innerHTML = (currentLang === 'en') ? 'About Me' : 'Hakkımda';
        return;
      } else {
        element.innerHTML = (currentLang === 'en') ? 'About Platform' : 'Platform Hakkında';
        return;
      }
    }

    if (key === 'nav_doctors') {
      if (isSub) {
        const parentLi = element.closest('li');
        if (parentLi) parentLi.style.display = 'none';
        return;
      } else {
        element.innerHTML = (currentLang === 'en') ? 'Our Specialists' : 'Uzmanlarımız';
        return;
      }
    }

    if (translations[key]) {
      let translatedText = translations[key];
      
      // Dinamik yer tutucuları değiştir ({{clinic_name}})
      translatedText = translatedText.replace(/{{clinic_name}}/g, clinicName);

      if (element.tagName === 'INPUT' || element.tagName === 'TEXTAREA') {
        if (element.type === 'submit' || element.type === 'button') {
          element.value = translatedText;
        } else {
          element.placeholder = translatedText;
        }
      } else {
        element.innerHTML = translatedText;
      }
    }
  });
  if (typeof window.initAuthUI === 'function') {
    window.initAuthUI();
  }
}

function updateToggleLabel(lang) {
  const label = document.getElementById('langLabel');
  if (label) {
    label.textContent = lang.toUpperCase();
  }
}

async function switchLanguage() {
  const nextLang = currentLang === 'tr' ? 'en' : 'tr';
  await loadTranslations(nextLang);
}

/**
 * Async Translation Helper (Smart AI)
 */
async function t(input) {
  if (!input || typeof input !== 'string') return input || "";

  // 1. Her zaman önce yerel çeviri tablosuna bak (Key kontrolü)
  if (translations[input]) return translations[input];

  // 2. Eğer dil Türkçe ise ve key bulunamadıysa, input'un kendisini dön (Zaten Türkçe olduğu varsayılır)
  if (currentLang === 'tr') return input;

  // 3. Tersine arama (Reverse lookup) - DB'den gelen Türkçe metni bul
  for (let key in trReference) {
    if (trReference[key] === input) {
      return translations[key] || input;
    }
  }

  // 4. AI Otomatik Çeviri (Backend çağrısı)
  try {
    const res = await fetch('/api/translate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: input, target: 'en' })
    });
    const data = await res.json();
    if (data.translatedText) {
      translations[input] = data.translatedText;
      return data.translatedText;
    }
  } catch (err) {
    console.error("Auto-translate failed:", err);
  }

  return input;
}

// Initial load
document.addEventListener('DOMContentLoaded', () => {
  loadTranslations(currentLang);

  const toggleBtn = document.getElementById('langToggle');
  if (toggleBtn) {
    toggleBtn.addEventListener('click', async (e) => {
      e.preventDefault();
      await switchLanguage();
    });
  }
});

window.i18n = {
  t: t,
  getLang: () => currentLang,
  setLang: (lang) => loadTranslations(lang)
};
