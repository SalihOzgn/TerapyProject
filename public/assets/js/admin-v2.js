// public/assets/js/admin.js

// URL'den token ve role kontrolü (Ana siteden yönlendirme için)
const urlParams = new URLSearchParams(window.location.search);
const urlToken = urlParams.get("token");
const urlRole = urlParams.get("role");

if (urlToken) {
  localStorage.setItem("token", urlToken);
  // Eğer role de geldiyse kaydet, gelmediyse token içinden çözülebilir ama basitlik için set edelim
  if (urlRole) localStorage.setItem("role", urlRole);
  else localStorage.setItem("role", "admin"); // Admin paneline gelindiyse varsayılan admindir
  
  // URL'yi temizle (estetik ve güvenlik için)
  window.history.replaceState({}, document.title, window.location.pathname);
}

// Yetki Kontrolü (Giriş yapılmış mı ve rol admin mi?)
const token = localStorage.getItem("token");
const role = localStorage.getItem("role");

if (!token || (role !== "admin" && role !== "superadmin")) {
  alert("Yetkisiz erişim. Lütfen admin olarak giriş yapın.");
  window.location.href = "login.html";
}

// Özel Fetch Fonksiyonu (Tüm isteklerde token gönderir ve hataları yakalar)
async function authFetch(url, options = {}) {
  const headers = options.headers || {};
  
  // FormData kullanılıyorsa Content-Type'ı manuel olarak sil (tarayıcı kendi ayarlar)
  if (options.body && typeof options.body.append === 'function') {
    delete headers['Content-Type'];
  } else {
    headers['Content-Type'] = headers['Content-Type'] || 'application/json';
  }

  headers['Authorization'] = `Bearer ${localStorage.getItem("token")}`;

  const config = {
    ...options,
    headers
  };

  const response = await fetch(url, config);

  if (response.status === 401 || response.status === 403) {
    alert("Oturumunuz geçersiz veya süresi dolmuş. Lütfen tekrar giriş yapın.");
    localStorage.removeItem("token");
    localStorage.removeItem("role");
    window.location.href = "login.html";
    throw new Error("Yetkisiz erişim");
  }

  return response;
}

window.toggleMobileMenu = function() {
  const sidebar = document.getElementById('sidebar');
  const overlay = document.getElementById('mobile-overlay');
  if(sidebar && overlay) {
    sidebar.classList.toggle('active');
    overlay.classList.toggle('active');
  }
};

window.navigateToSection = function(sectionId) {
  const sidebarLinks = document.querySelectorAll(".admin-sidebar ul li a");
  const adminSections = document.querySelectorAll(".admin-section");

  const targetLink = Array.from(sidebarLinks).find(link => link.getAttribute("data-section") === sectionId);
  if (targetLink) {
    sidebarLinks.forEach((item) => item.classList.remove("active"));
    targetLink.classList.add("active");
  }

  adminSections.forEach((section) => {
    section.classList.toggle("active", section.id === sectionId);
  });

  if (sectionId === "finance") {
    loadFinanceData();
  } else if (sectionId === "appointments") {
    loadAppointments();
  } else if (sectionId === "reviews") {
    loadReviewsData();
  } else if (sectionId === "blogs") {
    loadAdminBlogs();
  }
};

document.addEventListener("DOMContentLoaded", () => {
  // 1. Sidebar Navigasyonu
  const sidebarLinks = document.querySelectorAll(".admin-sidebar ul li a");
  const adminSections = document.querySelectorAll(".admin-section");

  sidebarLinks.forEach((link) => {
    link.addEventListener("click", (e) => {
      const targetSectionId = link.getAttribute("data-section");
      if (!targetSectionId) return;

      e.preventDefault();
      sidebarLinks.forEach((item) => item.classList.remove("active"));
      link.classList.add("active");

      adminSections.forEach((section) => {
        section.classList.toggle("active", section.id === targetSectionId);
      });

      if (targetSectionId === "finance") {
        loadFinanceData();
      } else if (targetSectionId === "reviews") {
        loadReviewsData();
      } else if (targetSectionId === "blogs") {
        loadAdminBlogs();
      }

      // Mobil cihazda menüden bir linke tıklayınca menüyü kapat
      if (window.innerWidth <= 992) {
        const sidebar = document.getElementById('sidebar');
        if (sidebar && sidebar.classList.contains('active')) {
          window.toggleMobileMenu();
        }
      }
    });
  });

  // 2. İlk Yükleme
  loadSiteContent();
  loadServiceSelect();
  loadAppointments();
  loadFinanceData();

  // 3. Buton Event Listenerları
  
  // Hakkımızda Kaydet
  document.getElementById("saveAboutUs")?.addEventListener("click", saveAbout);
  
  // Ayarları Kaydet (WhatsApp vb)
  document.getElementById("saveSettings")?.addEventListener("click", saveSettings);
  
  // Hizmet İşlemleri
  document.getElementById("addService")?.addEventListener("click", addService);
  document.getElementById("updateService")?.addEventListener("click", updateService);
  document.getElementById("deleteService")?.addEventListener("click", deleteService);

  // Görsel Önizlemeleri
  setupImagePreview("aboutUsImage", "about_image");
  setupImagePreview("serviceImage", "service_image");
  setupImagePreview("siteLogo", "site_logo_preview", "currentLogoContainer");
});

// --- YARDIMCI FONKSİYONLAR ---

function setupImagePreview(inputId, imgId, containerId = null) {
  const input = document.getElementById(inputId);
  const img = document.getElementById(imgId);
  const container = containerId ? document.getElementById(containerId) : null;
  if (input && img) {
    input.addEventListener("change", function () {
      const file = this.files[0];
      if (file) {
        img.src = URL.createObjectURL(file);
        img.style.display = "block";
        if (container) container.style.display = "block";
      }
    });
  }
}

async function loadSiteContent() {
  try {
    const res = await authFetch("/api/site-content");
    const data = await res.json();
    if (data) {
      if(document.getElementById("about_title")) document.getElementById("about_title").value = data.about_title || "";
      if(document.getElementById("about_text")) document.getElementById("about_text").value = data.about_text || "";
      if(document.getElementById("feature_title1")) document.getElementById("feature_title1").value = data.feature_title1 || "";
      if(document.getElementById("feature_title2")) document.getElementById("feature_title2").value = data.feature_title2 || "";
      if(document.getElementById("feature_title3")) document.getElementById("feature_title3").value = data.feature_title3 || "";
      if(document.getElementById("feature_desc1")) document.getElementById("feature_desc1").value = data.feature_desc1 || "";
      if(document.getElementById("feature_desc2")) document.getElementById("feature_desc2").value = data.feature_desc2 || "";
      if(document.getElementById("feature_desc3")) document.getElementById("feature_desc3").value = data.feature_desc3 || "";
      if(document.getElementById("feature1")) document.getElementById("feature1").value = data.feature1 || "";
      if(document.getElementById("feature2")) document.getElementById("feature2").value = data.feature2 || "";
      if(document.getElementById("feature3")) document.getElementById("feature3").value = data.feature3 || "";
      if(document.getElementById("feature4")) document.getElementById("feature4").value = data.feature4 || "";
      
      // WhatsApp Numarasını Yükle
      if(document.getElementById("whatsappNumber")) document.getElementById("whatsappNumber").value = data.whatsapp_number || "";

      // Site Başlığı ve Logosunu Yükle
      if(document.getElementById("siteTitle")) document.getElementById("siteTitle").value = data.site_title || "";
      if(document.getElementById("contactAddress")) document.getElementById("contactAddress").value = data.contact_address || "";
      if(document.getElementById("contactPhone")) document.getElementById("contactPhone").value = data.contact_phone || "";
      if(document.getElementById("contactEmail")) document.getElementById("contactEmail").value = data.contact_email || "";
      if(document.getElementById("workingHours")) document.getElementById("workingHours").value = data.working_hours || "";
      const logoPreview = document.getElementById("site_logo_preview");
      const logoContainer = document.getElementById("currentLogoContainer");
      if (logoPreview && data.site_logo_url) {
        logoPreview.src = data.site_logo_url;
        logoPreview.style.display = "block";
        if (logoContainer) logoContainer.style.display = "block";
      }
      
      const img = document.getElementById("about_image");
      if (img && data.about_image) {
        img.src = data.about_image;
        img.style.display = "block";
      }
    }
  } catch (err) { console.error("Veri çekilemedi:", err); }
}

async function saveAbout() {
  const formData = new FormData();
  formData.append("about_title", document.getElementById("about_title").value);
  formData.append("about_text", document.getElementById("about_text").value);
  formData.append("feature_title1", document.getElementById("feature_title1").value);
  formData.append("feature_title2", document.getElementById("feature_title2").value);
  formData.append("feature_title3", document.getElementById("feature_title3").value);
  formData.append("feature_desc1", document.getElementById("feature_desc1").value);
  formData.append("feature_desc2", document.getElementById("feature_desc2").value);
  formData.append("feature_desc3", document.getElementById("feature_desc3").value);
  formData.append("feature1", document.getElementById("feature1").value);
  formData.append("feature2", document.getElementById("feature2").value);
  formData.append("feature3", document.getElementById("feature3").value);
  formData.append("feature4", document.getElementById("feature4").value);
  
  // WhatsApp numarasını da about içinden (varsa) gönderelim
  const wa = document.getElementById("whatsappNumber")?.value;
  if(wa) formData.append("whatsapp_number", wa);

  const file = document.getElementById("aboutUsImage").files[0];
  if (file) formData.append("image", file);

  try {
    const res = await authFetch("/api/site-content/about", { method: "POST", body: formData });
    const data = await res.json();
    if (data.success) alert("Hakkımızda içeriği güncellendi!");
    else alert("Hata: " + data.error);
  } catch (err) { alert("Sunucu hatası!"); }
}

async function saveSettings() {
  const whatsapp_number = document.getElementById("whatsappNumber").value;
  const site_title = document.getElementById("siteTitle").value;
  const contact_address = document.getElementById("contactAddress")?.value || "";
  const contact_phone = document.getElementById("contactPhone")?.value || "";
  const contact_email = document.getElementById("contactEmail")?.value || "";
  const working_hours = document.getElementById("workingHours")?.value || "";
  const logoFile = document.getElementById("siteLogo").files[0];

  const formData = new FormData();
  formData.append("whatsapp_number", whatsapp_number);
  formData.append("site_title", site_title);
  formData.append("contact_address", contact_address);
  formData.append("contact_phone", contact_phone);
  formData.append("contact_email", contact_email);
  formData.append("working_hours", working_hours);
  if (logoFile) {
    formData.append("logo", logoFile);
  }

  try {
    const res = await authFetch("/api/site-content/settings", {
      method: "POST",
      body: formData
    });
    const data = await res.json();
    if (data.success) {
      alert("Ayarlar kaydedildi!");
      if (data.logo_url) {
        const logoPreview = document.getElementById("site_logo_preview");
        const logoContainer = document.getElementById("currentLogoContainer");
        if (logoPreview) {
          logoPreview.src = data.logo_url;
          logoPreview.style.display = "block";
        }
        if (logoContainer) logoContainer.style.display = "block";
      }
    } else {
      alert("Hata: " + (data.detail || "Bilinmeyen bir hata oluştu."));
    }
  } catch (err) { 
    console.error(err); 
    alert("Sunucuyla bağlantı kurulamadı!"); 
  }
}

// --- HİZMET YÖNETİMİ ---

async function loadServiceSelect() {
  const select = document.getElementById("serviceSelect");
  if (!select) return;
  try {
    const res = await authFetch("/api/services");
    const services = await res.json();
    select.innerHTML = '<option value="">-- Yeni Form Aç (Boş) --</option>';
    services.forEach(s => {
      const opt = document.createElement("option");
      opt.value = s.id;
      opt.textContent = s.title;
      select.appendChild(opt);
    });
  } catch (err) { console.error(err); }
}

document.getElementById("newServiceFormBtn")?.addEventListener("click", clearServiceForm);

document.getElementById("serviceSelect")?.addEventListener("change", async function() {
  const id = this.value;
  if (!id) { clearServiceForm(); return; }
  try {
    const res = await authFetch(`/api/services/${id}`);
    const s = await res.json();
    document.getElementById("serviceTitle").value = s.title;
    document.getElementById("serviceDesc").value = s.dsc;
    document.getElementById("servicePrice").value = s.price || "";
    const img = document.getElementById("service_image");
    if (s.image_path) { img.src = s.image_path; img.style.display = "block"; }
    else img.style.display = "none";
    
    const addBtn = document.getElementById("addService");
    const updateBtn = document.getElementById("updateService");
    const delBtn = document.getElementById("deleteService");
    
    if(addBtn) addBtn.style.display = "none";
    if(updateBtn) updateBtn.style.display = "flex";
    if(delBtn) delBtn.style.display = "flex";
  } catch (err) { console.error(err); }
});

async function addService() {
  const title = document.getElementById("serviceTitle").value;
  const dsc = document.getElementById("serviceDesc").value;
  const price = document.getElementById("servicePrice").value;
  const file = document.getElementById("serviceImage").files[0];
  if (!title || !dsc) return alert("Başlık ve açıklama girin!");

  const formData = new FormData();
  formData.append("title", title);
  formData.append("dsc", dsc);
  formData.append("price", price);
  if (file) formData.append("image", file);

  try {
    const res = await authFetch("/api/services", { method: "POST", body: formData });
    if (res.ok) { 
      await authFetch('/api/translate', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({text: title, target: 'en'}) });
      await authFetch('/api/translate', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({text: dsc, target: 'en'}) });
      alert("Hizmet eklendi!"); 
      clearServiceForm(); 
      loadServiceSelect(); 
    }
  } catch (err) { alert("Ekleme hatası!"); }
}

async function updateService() {
  const id = document.getElementById("serviceSelect").value;
  if (!id) return alert("Lütfen bir hizmet seçin!");
  const title = document.getElementById("serviceTitle").value;
  const dsc = document.getElementById("serviceDesc").value;
  const price = document.getElementById("servicePrice").value;
  const file = document.getElementById("serviceImage").files[0];

  const formData = new FormData();
  formData.append("title", title);
  formData.append("dsc", dsc);
  formData.append("price", price);
  if (file) formData.append("image", file);

  try {
    const res = await authFetch(`/api/services/${id}`, { method: "PUT", body: formData });
    if (res.ok) { 
      await authFetch('/api/translate', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({text: title, target: 'en'}) });
      await authFetch('/api/translate', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({text: dsc, target: 'en'}) });
      alert("Hizmet güncellendi!"); 
      loadServiceSelect(); 
    }
  } catch (err) { alert("Güncelleme hatası!"); }
}

async function deleteService() {
  const id = document.getElementById("serviceSelect").value;
  if (!id) {
    Swal.fire({
      title: "Hata!",
      text: "Lütfen silmek istediğiniz hizmeti seçin.",
      icon: "warning",
      confirmButtonColor: "#4daab1"
    });
    return;
  }
  
  const result = await Swal.fire({
    title: "Emin misiniz?",
    text: "Bu hizmeti silmek istediğinize emin misiniz? Bu işlem geri alınamaz.",
    icon: "warning",
    showCancelButton: true,
    confirmButtonColor: "#ef4444",
    cancelButtonColor: "#64748b",
    confirmButtonText: "Evet, Sil",
    cancelButtonText: "İptal"
  });

  if (!result.isConfirmed) return;

  try {
    const res = await authFetch(`/api/services/${id}`, { method: "DELETE" });
    if (res.ok) {
      Swal.fire({
        title: "Silindi!",
        text: "Hizmet başarıyla silindi.",
        icon: "success",
        confirmButtonColor: "#4daab1"
      });
      clearServiceForm();
      loadServiceSelect();
    } else {
      const data = await res.json();
      Swal.fire({
        title: "Hata!",
        text: data.error || "Hizmet silinemedi.",
        icon: "error",
        confirmButtonColor: "#4daab1"
      });
    }
  } catch (err) {
    console.error(err);
    Swal.fire({
      title: "Hata!",
      text: "Silme işlemi sırasında hata oluştu.",
      icon: "error",
      confirmButtonColor: "#4daab1"
    });
  }
}

function clearServiceForm() {
  document.getElementById("serviceSelect").value = "";
  document.getElementById("serviceTitle").value = "";
  document.getElementById("serviceDesc").value = "";
  document.getElementById("servicePrice").value = "";
  document.getElementById("service_image").style.display = "none";
  document.getElementById("serviceImage").value = "";
  
  const addBtn = document.getElementById("addService");
  const updateBtn = document.getElementById("updateService");
  const delBtn = document.getElementById("deleteService");
  
  if(addBtn) addBtn.style.display = "flex";
  if(updateBtn) updateBtn.style.display = "none";
  if(delBtn) delBtn.style.display = "none";
}

// --- RANDEVU YÖNETİMİ ---

let allAppointments = [];

async function loadAppointments() {
  const tbody = document.getElementById('appointmentsTableBody');
  if (!tbody) return;
  try {
    const res = await authFetch('/api/appointments');
    allAppointments = await res.json();
    renderAppointmentsTable(allAppointments);
    if(typeof renderDashboardStats === 'function') renderDashboardStats(allAppointments);
  } catch (err) {
    console.error(err);
    tbody.innerHTML = '<tr><td colspan="6" style="padding: 20px; text-align: center; color: red;">Veriler yüklenemedi.</td></tr>';
  }
}

function renderDashboardStats(apps) {
  const now = new Date();

  let todayCount = 0;
  let todayRevenue = 0;
  let weeklyCount = 0;
  let weeklyRevenue = 0;
  let monthlyCount = 0;
  let monthlyRevenue = 0;
  let yearlyCount = 0;
  let yearlyRevenue = 0;

  const upcomingList = [];
  const patientStats = {};

  apps.forEach(app => {
    const appDate = new Date(app.appointment_date);
    const isPast = appDate < now;

    // Danışan istatistiklerini hesapla (telefon numarasına göre tekil say)
    if (app.status !== 'İptal Edildi' && app.patient_phone) {
        if (!patientStats[app.patient_phone]) {
            patientStats[app.patient_phone] = {
                name: app.patient_name,
                phone: app.patient_phone,
                count: 0,
                last_visit: appDate
            };
        }
        patientStats[app.patient_phone].count++;
        if (appDate > patientStats[app.patient_phone].last_visit) {
            patientStats[app.patient_phone].last_visit = appDate;
        }
    }

    // Sadece aktif (iptal/katılmadı olmayan) randevuları say
    if(app.status !== 'İptal Edildi' && app.status !== 'Katılmadı') {

        // Bugün
        if(appDate.toDateString() === now.toDateString()) {
            todayCount++;
            if(app.price) todayRevenue += parseFloat(app.price);
        }

        // Bu Hafta (Pazartesi - Pazar)
        const currentWeekStart = new Date(now);
        currentWeekStart.setDate(now.getDate() - now.getDay() + (now.getDay() === 0 ? -6 : 1));
        currentWeekStart.setHours(0,0,0,0);
        const currentWeekEnd = new Date(currentWeekStart);
        currentWeekEnd.setDate(currentWeekStart.getDate() + 6);
        currentWeekEnd.setHours(23,59,59,999);

        if (appDate >= currentWeekStart && appDate <= currentWeekEnd) {
            weeklyCount++;
            if(app.price) weeklyRevenue += parseFloat(app.price);
        }

        // Bu Ay
        if(appDate.getMonth() === now.getMonth() && appDate.getFullYear() === now.getFullYear()) {
            monthlyCount++;
            if(app.price) monthlyRevenue += parseFloat(app.price);
        }

        // Bu Yıl
        if(appDate.getFullYear() === now.getFullYear()) {
            yearlyCount++;
            if(app.price) yearlyRevenue += parseFloat(app.price);
        }
    }

    // Yaklaşan Randevular (Gelecekte ve bekleyen)
    if(!isPast && app.status === 'Bekliyor') {
        upcomingList.push(app);
    }
  });

  // Yaklaşan randevuları sırala
  upcomingList.sort((a,b) => new Date(a.appointment_date) - new Date(b.appointment_date));
  
  // Danışanları sırala (en çok randevu alanlar üstte)
  const topPatients = Object.values(patientStats).sort((a, b) => b.count - a.count);

  const elToday = document.getElementById('stat-today-apps');
  const elTodayRev = document.getElementById('stat-daily-revenue');
  const elWeekly = document.getElementById('stat-weekly-apps');
  const elWeeklyRev = document.getElementById('stat-weekly-revenue');
  const elMonthly = document.getElementById('stat-monthly-apps');
  const elRevenue = document.getElementById('stat-monthly-revenue');
  const elYearly = document.getElementById('stat-yearly-apps');
  const elYearlyRev = document.getElementById('stat-yearly-revenue');
  const elTotalPatients = document.getElementById('stat-total-patients');

  if(elToday) elToday.textContent = todayCount;
  if(elTodayRev) elTodayRev.textContent = todayRevenue.toLocaleString('tr-TR') + ' ₺';
  if(elWeekly) elWeekly.textContent = weeklyCount;
  if(elWeeklyRev) elWeeklyRev.textContent = weeklyRevenue.toLocaleString('tr-TR') + ' ₺';
  if(elMonthly) elMonthly.textContent = monthlyCount;
  if(elRevenue) elRevenue.textContent = monthlyRevenue.toLocaleString('tr-TR') + ' ₺';
  if(elYearly) elYearly.textContent = yearlyCount;
  if(elYearlyRev) elYearlyRev.textContent = yearlyRevenue.toLocaleString('tr-TR') + ' ₺';
  if(elTotalPatients) elTotalPatients.textContent = topPatients.length;

  // Gelişmiş Finansal ve Kalite Metriklerini Yükle
  authFetch('/api/finance/balance')
    .then(res => res.json())
    .then(data => {
      if (data && !data.error) {
        const elCancel = document.getElementById('stat-cancellation-rate');
        const elNoShow = document.getElementById('stat-noshow-rate');
        const elAvgTicket = document.getElementById('stat-average-ticket');
        const elLtv = document.getElementById('stat-ltv');
        const elGrowth = document.getElementById('stat-mom-growth');

        if (elCancel) elCancel.textContent = (data.cancellationRate || 0).toFixed(1) + '%';
        if (elNoShow) elNoShow.textContent = (data.noShowRate || 0).toFixed(1) + '%';
        if (elAvgTicket) elAvgTicket.textContent = (data.averageTicket || 0).toLocaleString('tr-TR', { maximumFractionDigits: 1 }) + ' ₺';
        if (elLtv) elLtv.textContent = (data.ltv || 0).toLocaleString('tr-TR', { maximumFractionDigits: 1 }) + ' ₺';
        
        const elRating = document.getElementById('stat-average-rating');
        const elReviewsCount = document.getElementById('stat-reviews-count');
        if (elRating) elRating.textContent = (data.averageRating || 0).toFixed(1) + ' / 5';
        if (elReviewsCount) elReviewsCount.textContent = (data.reviewsCount || 0) + ' Değerlendirme';
        
        if (elGrowth) {
          const val = data.momGrowth || 0;
          if (val > 0) {
            elGrowth.textContent = '+' + val.toFixed(1) + '%';
            elGrowth.style.backgroundColor = '#d1fae5';
            elGrowth.style.color = '#065f46';
            elGrowth.style.display = 'inline-block';
          } else if (val < 0) {
            elGrowth.textContent = val.toFixed(1) + '%';
            elGrowth.style.backgroundColor = '#fee2e2';
            elGrowth.style.color = '#991b1b';
            elGrowth.style.display = 'inline-block';
          } else {
            elGrowth.textContent = '0%';
            elGrowth.style.backgroundColor = '#f1f5f9';
            elGrowth.style.color = '#475569';
            elGrowth.style.display = 'inline-block';
          }
        }
      }
    })
    .catch(err => console.error("Metrics load error:", err));

  const ulUpcoming = document.getElementById('upcoming-appointments-list');
  if(ulUpcoming) {
      if(upcomingList.length === 0) {
          ulUpcoming.innerHTML = '<li><p style="padding: 15px 0; font-size:1.4rem; color:#888;">Yakın zamanda planlanmış bir randevunuz bulunmuyor.</p></li>';
      } else {
          ulUpcoming.innerHTML = upcomingList.slice(0, 5).map(app => {
              const d = new Date(app.appointment_date);
              const dateStr = d.toLocaleDateString('tr-TR', { day: '2-digit', month: 'short' });
              const timeStr = d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
              return `
                <li class="upcoming-item">
                    <div class="upcoming-info">
                        <span class="upcoming-time"><ion-icon name="time-outline" style="vertical-align: middle; margin-right: 3px;"></ion-icon>${dateStr} ${timeStr}</span>
                        <div>
                            <strong style="font-size: 1.4rem; color: var(--midnight-green);">${app.patient_name}</strong>
                            <p style="font-size: 1.2rem; color: #666; margin: 0;">${app.service_name || '-'}</p>
                        </div>
                    </div>
                </li>
              `;
          }).join('');
      }
  }

  const ulTopPatients = document.getElementById('top-patients-list');
  if(ulTopPatients) {
      if(topPatients.length === 0) {
          ulTopPatients.innerHTML = '<li><p style="padding: 15px 0; font-size:1.4rem; color:#888;">Henüz danışan kaydı bulunmuyor.</p></li>';
      } else {
          ulTopPatients.innerHTML = topPatients.slice(0, 5).map((patient, index) => {
              // Rank colors
              let rankColor = "#6b7280"; // gray
              if (index === 0) rankColor = "#fbbf24"; // gold
              if (index === 1) rankColor = "#9ca3af"; // silver
              if (index === 2) rankColor = "#b45309"; // bronze

              return `
                <li class="upcoming-item">
                    <div class="upcoming-info" style="width: 100%;">
                        <div style="display: flex; align-items: center; justify-content: center; width: 30px; height: 30px; border-radius: 50%; background-color: #f3f4f6; color: ${rankColor}; font-weight: bold; font-size: 1.4rem;">
                            ${index + 1}
                        </div>
                        <div style="flex-grow: 1;">
                            <strong style="font-size: 1.4rem; color: var(--midnight-green);">${patient.name}</strong>
                            <p style="font-size: 1.2rem; color: #666; margin: 0;"><ion-icon name="call-outline" style="vertical-align: middle;"></ion-icon> ${patient.phone}</p>
                        </div>
                        <div style="text-align: right;">
                            <span style="display: inline-block; background-color: #fce7f3; color: #db2777; padding: 4px 10px; border-radius: 20px; font-size: 1.2rem; font-weight: bold;">
                                ${patient.count} Seans
                            </span>
                        </div>
                    </div>
                </li>
              `;
          }).join('');
      }
  }
}

function renderAppointmentsTable(apps) {  const tbody = document.getElementById('appointmentsTableBody');
  if (!tbody) return;
  
  if (apps.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" style="padding: 40px; text-align: center; color: #888; font-size: 1.4rem;">Randevu bulunamadı.</td></tr>';
    return;
  }

  tbody.innerHTML = "";
  apps.forEach(app => {
    const dateObj = new Date(app.appointment_date);
    const now = new Date();
    const isPast = dateObj < now;

    const dateStr = dateObj.toLocaleDateString('tr-TR', { day: '2-digit', month: 'short' });
    const timeStr = dateObj.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
    
    // Status Badge Logic
    let statusText = app.status || 'Bekliyor';
    let statusColor = "#856404";
    let statusBg = "#fff3cd";

    if (isPast && statusText === 'Bekliyor') {
      statusText = "Süresi Geçti";
      statusColor = "#495057";
      statusBg = "#e9ecef";
    } else if (statusText === "Tamamlandı") { 
      statusColor = "#155724"; 
      statusBg = "#d4edda"; 
    } else if (statusText === "İptal Edildi") { 
      statusColor = "#721c24"; 
      statusBg = "#f8d7da"; 
    } else if (statusText === "Katılmadı") {
      statusColor = "#721c24"; 
      statusBg = "#f8d7da";
    }

    const tr = document.createElement('tr');
    tr.style.borderBottom = '1px solid #eee';
    tr.style.transition = "background 0.2s";
    tr.onmouseover = () => tr.style.background = "#fafafa";
    tr.onmouseout = () => tr.style.background = "transparent";

    tr.innerHTML = `
      <td style="padding: 15px; font-size: 1.4rem;">
        <div style="font-weight: 600; color: ${isPast ? '#999' : 'var(--midnight-green)'};">${dateStr}</div>
        <div style="color: #888; font-size: 1.2rem;">${timeStr}</div>
      </td>
      <td style="padding: 15px; font-size: 1.4rem;">
        <div style="font-weight: 600;">${app.patient_name}</div>
        <div style="color: #666; font-size: 1.2rem;">
            <a href="tel:${app.patient_phone}" style="color: inherit; text-decoration: none;"><ion-icon name="call-outline" style="vertical-align: middle;"></ion-icon> ${app.patient_phone}</a>
        </div>
      </td>
      <td style="padding: 15px; font-size: 1.4rem; font-weight: 600; color: var(--verdigris);">${app.price ? `${parseFloat(app.price).toFixed(2)} ₺` : '-'}</td>
      <td style="padding: 15px; font-size: 1.4rem; color: #444;">${app.service_name || '-'}</td>
      <td style="padding: 15px; font-size: 1.4rem; color: #444;">${app.doctor_name || '-'}</td>
      <td style="padding: 15px; text-align: center;">
        <span style="padding: 6px 12px; border-radius: 20px; font-size: 1.2rem; font-weight: 500; background: ${statusBg}; color: ${statusColor}; border: 1px solid rgba(0,0,0,0.05);">
          ${statusText}
        </span>
      </td>
      <td style="padding: 15px; text-align: center; white-space: nowrap;">
        <a href="video-call.html?id=${app.id}" target="_blank" class="admin-btn-action" style="padding: 6px 12px; background-color: #0284c7; color: white; border-radius: 6px; text-decoration: none; font-size: 1.2rem; font-weight: 500; display: inline-flex; align-items: center; gap: 4px; margin-right: 6px; border: none; cursor: pointer;">
          <ion-icon name="videocam-outline" style="font-size: 1.4rem;"></ion-icon> Seansa Katıl
        </a>
        <div class="dropdown-menu-container">
          <button class="dots-btn" onclick="toggleDropdown(event, 'dropdown-${app.id}')">
            <ion-icon name="ellipsis-vertical-outline"></ion-icon>
          </button>
          <div id="dropdown-${app.id}" class="action-dropdown">
            <button class="dropdown-action-btn" style="color: #0284c7;" onclick="window.open('video-call.html?id=${app.id}', '_blank')">
              <ion-icon name="videocam-outline"></ion-icon> Seansa Katıl
            </button>
            <button class="dropdown-action-btn" style="color: #10b981;" onclick="openPatientNotesModal(${app.id})">
              <ion-icon name="document-text-outline"></ion-icon> Seans Notları
            </button>
            ${app.status === 'Bekliyor' ? `
              <button class="dropdown-action-btn dropdown-complete" onclick="updateAppointmentStatus(${app.id}, 'Tamamlandı')">
                <ion-icon name="checkmark-circle-outline"></ion-icon> Tamamlandı
              </button>
              <button class="dropdown-action-btn dropdown-noshow" onclick="updateAppointmentStatus(${app.id}, 'Katılmadı')">
                <ion-icon name="close-circle-outline"></ion-icon> Katılmadı
              </button>
            ` : ''}
            <button class="dropdown-action-btn dropdown-delete" onclick="deleteAppointment(${app.id})">
              <ion-icon name="trash-outline"></ion-icon> Sil
            </button>
          </div>
        </div>
      </td>
    `;
    tbody.appendChild(tr);
  });
}

function toggleDropdown(event, dropdownId) {
  event.stopPropagation();
  const dropdown = document.getElementById(dropdownId);
  const btn = event.currentTarget;
  
  // Close all other dropdowns
  document.querySelectorAll('.action-dropdown.show').forEach(menu => {
    if (menu.id !== dropdownId) menu.classList.remove('show');
  });
  document.querySelectorAll('.dots-btn.active').forEach(b => {
    if (b !== btn) b.classList.remove('active');
  });

  dropdown.classList.toggle('show');
  btn.classList.toggle('active');
}

// Click outside to close dropdowns
document.addEventListener('click', (event) => {
  if (!event.target.closest('.dropdown-menu-container')) {
    document.querySelectorAll('.action-dropdown.show').forEach(menu => menu.classList.remove('show'));
    document.querySelectorAll('.dots-btn.active').forEach(btn => btn.classList.remove('active'));
  }
});

function toggleDropdown(event, dropdownId) {
  event.stopPropagation();
  const dropdown = document.getElementById(dropdownId);
  const btn = event.currentTarget;
  
  // Close all other dropdowns
  document.querySelectorAll('.action-dropdown.show').forEach(menu => {
    if (menu.id !== dropdownId) menu.classList.remove('show');
  });
  document.querySelectorAll('.dots-btn.active').forEach(b => {
    if (b !== btn) b.classList.remove('active');
  });

  dropdown.classList.toggle('show');
  btn.classList.toggle('active');
}

// Click outside to close dropdowns
document.addEventListener('click', (event) => {
  if (!event.target.closest('.dropdown-menu-container')) {
    document.querySelectorAll('.action-dropdown.show').forEach(menu => menu.classList.remove('show'));
    document.querySelectorAll('.dots-btn.active').forEach(btn => btn.classList.remove('active'));
  }
});

async function updateAppointmentStatus(id, status) {
  const result = await Swal.fire({
    title: "Emin misiniz?",
    text: `Randevu durumunu "${status}" olarak güncellemek istediğinize emin misiniz?`,
    icon: "warning",
    showCancelButton: true,
    confirmButtonColor: "#4daab1",
    cancelButtonColor: "#64748b",
    confirmButtonText: "Evet, Güncelle",
    cancelButtonText: "İptal"
  });

  if (!result.isConfirmed) return;

  try {
    const res = await authFetch(`/api/appointments/${id}/status`, {
      method: "PUT",
      body: JSON.stringify({ status })
    });
    if (res.ok) {
      Swal.fire({
        title: "Başarılı!",
        text: "Randevu durumu güncellendi.",
        icon: "success",
        confirmButtonColor: "#4daab1"
      });
      loadAppointments();
    } else {
      const data = await res.json();
      Swal.fire({
        title: "Hata!",
        text: data.error || "Güncelleme başarısız.",
        icon: "error",
        confirmButtonColor: "#4daab1"
      });
    }
  } catch (err) {
    console.error(err);
    Swal.fire({
      title: "Hata!",
      text: "Sunucu hatası oluştu.",
      icon: "error",
      confirmButtonColor: "#4daab1"
    });
  }
}

// Arama Filtresi
document.getElementById("appointmentSearch")?.addEventListener("input", (e) => {
  const term = e.target.value.toLowerCase();
  const filtered = allAppointments.filter(app => 
    app.patient_name.toLowerCase().includes(term) || 
    (app.service_name && app.service_name.toLowerCase().includes(term)) ||
    app.patient_phone.includes(term)
  );
  renderAppointmentsTable(filtered);
});

async function deleteAppointment(id) {
  const result = await Swal.fire({
    title: "Emin misiniz?",
    text: "Bu randevuyu silmek istediğinize emin misiniz? Bu işlem geri alınamaz.",
    icon: "warning",
    showCancelButton: true,
    confirmButtonColor: "#ef4444",
    cancelButtonColor: "#64748b",
    confirmButtonText: "Evet, Sil",
    cancelButtonText: "İptal"
  });

  if (!result.isConfirmed) return;

  try {
    const res = await authFetch(`/api/appointments/${id}`, { method: "DELETE" });
    if (res.ok) {
      Swal.fire({
        title: "Silindi!",
        text: "Randevu başarıyla silindi.",
        icon: "success",
        confirmButtonColor: "#4daab1"
      });
      loadAppointments();
    } else {
      const data = await res.json();
      Swal.fire({
        title: "Hata!",
        text: data.error || "Randevu silinemedi.",
        icon: "error",
        confirmButtonColor: "#4daab1"
      });
    }
  } catch (err) {
    console.error(err);
    Swal.fire({
      title: "Hata!",
      text: "Sunucu hatası oluştu.",
      icon: "error",
      confirmButtonColor: "#4daab1"
    });
  }
}

// ==========================================
// BAKİYE VE PARA ÇEKME MODÜLÜ (JS)
// ==========================================

async function loadFinanceData() {
  try {
    // 1. Bakiye istatistiklerini getir
    const balanceRes = await authFetch('/api/finance/balance');
    if (!balanceRes.ok) throw new Error("Bakiye bilgileri yüklenemedi");
    const data = await balanceRes.json();
    
    // Değerleri yazdır
    const earningsEl = document.getElementById('finance-total-earnings');
    const commEl = document.getElementById('finance-total-commission');
    const netEl = document.getElementById('finance-net-balance');
    const wdrawEl = document.getElementById('finance-withdrawable-balance');
    
    if (earningsEl) earningsEl.textContent = data.totalEarnings.toFixed(2) + ' ₺';
    if (commEl) commEl.textContent = (data.totalEarnings * 0.05).toFixed(2) + ' ₺';
    if (netEl) netEl.textContent = data.balance.toFixed(2) + ' ₺';
    
    const withdrawable = data.isWithdrawalDay ? data.balance : 0;
    if (wdrawEl) wdrawEl.textContent = withdrawable.toFixed(2) + ' ₺';
    
    // Çekim günü uyarısı ve form engelleme
    const noticeEl = document.getElementById('finance-day-notice');
    const submitBtn = document.getElementById('withdraw-submit-btn');
    const alertContainer = document.getElementById('withdrawal-alert-container');
    
    if (data.isWithdrawalDay) {
      if (noticeEl) noticeEl.innerHTML = '<span style="color: #10b981;">✅ Bugün Çekim Günü!</span>';
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.style.backgroundColor = '#4daab1';
        submitBtn.style.cursor = 'pointer';
      }
      if (alertContainer) {
        alertContainer.innerHTML = `
          <div style="background-color: #d1fae5; border-left: 4px solid #10b981; color: #065f46; padding: 15px; border-radius: 6px; font-size: 1.4rem;">
            <strong>Bilgi:</strong> Bugün çekim günüdür (Ayın ${data.currentDay}. günü). Çekilebilir bakiyeniz kadar para çekme talebi gönderebilirsiniz.
          </div>
        `;
      }
    } else {
      if (noticeEl) noticeEl.innerHTML = `<span style="color: #f43f5e;">❌ Bugün Çekim Günü Değil</span><br>(Çekim günleri: Ayın 10, 20 ve 30'u. Bugün ayın ${data.currentDay}. günü)`;
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.style.backgroundColor = '#cbd5e1';
        submitBtn.style.cursor = 'not-allowed';
      }
      if (alertContainer) {
        alertContainer.innerHTML = `
          <div style="background-color: #fee2e2; border-left: 4px solid #f43f5e; color: #991b1b; padding: 15px; border-radius: 6px; font-size: 1.4rem;">
            <strong>Çekim Kısıtlaması:</strong> Para çekme talepleri yalnızca her ayın 10, 20 ve 30. günlerinde yapılabilir. Bugün talep oluşturulamaz.
          </div>
        `;
      }
    }
    
    // 2. Çekim geçmişini yükle
    await loadWithdrawalsHistory();
  } catch (err) {
    console.error("Finans yükleme hatası:", err);
  }
}

async function loadWithdrawalsHistory() {
  const tbody = document.getElementById('withdrawals-history-table');
  if (!tbody) return;
  
  try {
    const res = await authFetch('/api/finance/withdrawals');
    if (!res.ok) throw new Error("Çekim geçmişi alınamadı");
    const list = await res.json();
    
    if (list.length === 0) {
      tbody.innerHTML = '<tr><td colspan="4" style="text-align: center; padding: 20px; color: #94a3b8;">Henüz çekim talebi bulunmuyor.</td></tr>';
      return;
    }
    
    tbody.innerHTML = list.map(item => {
      const date = new Date(item.requested_at).toLocaleDateString('tr-TR', { day: '2-digit', month: 'short', year: 'numeric' });
      const amount = parseFloat(item.amount).toFixed(2) + ' ₺';
      
      let statusBadge = '';
      if (item.status === 'pending') {
        statusBadge = '<span style="background-color: #fef3c7; color: #d97706; padding: 3px 8px; border-radius: 12px; font-weight: 500;">Bekliyor</span>';
      } else if (item.status === 'approved') {
        statusBadge = '<span style="background-color: #d1fae5; color: #059669; padding: 3px 8px; border-radius: 12px; font-weight: 500;">Ödendi</span>';
      } else {
        statusBadge = '<span style="background-color: #fee2e2; color: #dc2626; padding: 3px 8px; border-radius: 12px; font-weight: 500;">Reddedildi (İade)</span>';
      }
      
      return `
        <tr style="border-bottom: 1px solid #f1f5f9;">
          <td style="padding: 10px 5px; color: #475569;">${date}</td>
          <td style="padding: 10px 5px; font-weight: bold; color: #1e293b;">${amount}</td>
          <td style="padding: 10px 5px; color: #64748b;">
            <div style="font-weight: 500;">${item.bank_name}</div>
            <div style="font-size: 1.1rem; opacity: 0.8;">${item.account_holder} - ${item.iban}</div>
          </td>
          <td style="padding: 10px 5px; text-align: center;">${statusBadge}</td>
        </tr>
      `;
    }).join('');
  } catch (err) {
    console.error(err);
    tbody.innerHTML = '<tr><td colspan="4" style="text-align: center; padding: 20px; color: red;">Hata oluştu.</td></tr>';
  }
}

// Para çekme formu gönderim dinleyicisi
document.getElementById('withdrawal-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  
  const bankName = document.getElementById('withdraw-bank').value;
  const accountHolder = document.getElementById('withdraw-holder').value;
  const iban = document.getElementById('withdraw-iban').value;
  const amount = document.getElementById('withdraw-amount').value;
  
  const result = await Swal.fire({
    title: "Emin misiniz?",
    text: `${amount} ₺ tutarında çekim talebi oluşturmak istediğinize emin misiniz?`,
    icon: "question",
    showCancelButton: true,
    confirmButtonColor: "#4daab1",
    cancelButtonColor: "#64748b",
    confirmButtonText: "Evet, Talep Gönder",
    cancelButtonText: "İptal"
  });

  if (!result.isConfirmed) return;
  
  try {
    const res = await authFetch('/api/finance/withdraw', {
      method: 'POST',
      body: JSON.stringify({ bankName, accountHolder, iban, amount })
    });
    
    const data = await res.json();
    if (res.ok) {
      Swal.fire({
        title: "Başarılı!",
        text: data.message || "Talebiniz başarıyla gönderildi.",
        icon: "success",
        confirmButtonColor: "#4daab1"
      });
      document.getElementById('withdrawal-form').reset();
      loadFinanceData();
    } else {
      Swal.fire({
        title: "Hata!",
        text: data.error || "Talebiniz gönderilemedi.",
        icon: "error",
        confirmButtonColor: "#4daab1"
      });
    }
  } catch (err) {
    console.error(err);
    Swal.fire({
      title: "Hata!",
      text: "Bir sunucu hatası oluştu!",
      icon: "error",
      confirmButtonColor: "#4daab1"
    });
  }
});

async function loadReviewsData() {
  const tbody = document.getElementById("doctor-reviews-table-body");
  if (!tbody) return;
  try {
    const res = await authFetch('/api/reviews');
    if (!res.ok) throw new Error("Değerlendirmeler yüklenemedi");
    const reviews = await res.json();
    if (reviews.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" style="text-align: center; padding: 20px; color: #94a3b8;">Henüz değerlendirme yapılmamış.</td></tr>';
    } else {
      tbody.innerHTML = reviews.map(r => {
        const stars = "★".repeat(r.rating) + "☆".repeat(5 - r.rating);
        const date = new Date(r.created_at).toLocaleDateString('tr-TR');
        return `
          <tr style="border-bottom: 1px solid #f1f5f9;">
            <td style="padding: 12px 15px; font-weight: 600; color: #1e293b;">${r.patient_name || 'Gizli Danışan'}</td>
            <td style="padding: 12px 15px; color: #475569;">${r.service_name || '-'}</td>
            <td style="padding: 12px 15px; color: #64748b;">${date}</td>
            <td style="padding: 12px 15px; text-align: center; color: #f59e0b; font-size: 1.5rem; font-weight: bold;">${stars}</td>
            <td style="padding: 12px 15px; color: #334155; font-style: italic;">"${r.comment || 'Yorumsuz'}"</td>
          </tr>
        `;
      }).join('');
    }
  } catch (err) {
    console.error(err);
    tbody.innerHTML = '<tr><td colspan="5" style="text-align: center; padding: 20px; color: red;">Veriler yüklenirken hata oluştu.</td></tr>';
  }
}

window.openPatientNotesModal = async function(appointmentId) {
  try {
    const res = await authFetch(`/api/admin/appointments/${appointmentId}/notes`);
    if (!res.ok) {
      Swal.fire("Hata", "Seans notları alınamadı.", "error");
      return;
    }

    const data = await res.json();
    const appDate = new Date(data.appointment_date).toLocaleString('tr-TR');

    let historyHtml = "";
    if (data.pastNotesHistory && data.pastNotesHistory.length > 0) {
      historyHtml += `
        <div style="margin-top: 15px; text-align: left; border-top: 1px solid #e2e8f0; padding-top: 10px;">
          <strong style="color: #475569; font-size: 1.2rem;">📜 Danışanın Tüm Geçmiş Seans Notları (${data.pastNotesHistory.length})</strong>
          <div style="max-height: 160px; overflow-y: auto; margin-top: 8px; display: flex; flex-direction: column; gap: 6px;">
      `;
      data.pastNotesHistory.forEach(item => {
        const itemDate = new Date(item.appointment_date).toLocaleDateString('tr-TR');
        historyHtml += `
          <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 8px; font-size: 1.2rem;">
            <div style="display: flex; justify-content: space-between; font-weight: 600; color: #0284c7; margin-bottom: 4px;">
              <span>${item.service_name || 'Seans'}</span>
              <span>${itemDate}</span>
            </div>
            <div style="color: #334155; white-space: pre-wrap; font-size: 1.1rem;">${item.meeting_notes}</div>
          </div>
        `;
      });
      historyHtml += `</div></div>`;
    }

    const { value: formValues, isConfirmed } = await Swal.fire({
      title: "🔒 Doktor Seans Notları",
      html: `
        <div style="text-align: left; margin-bottom: 12px; font-size: 1.3rem; color: #475569;">
          <div><strong>Danışan:</strong> ${data.patient_name || '-'} (${data.patient_phone || '-'})</div>
          <div><strong>Hizmet / Tarih:</strong> ${data.service_name} - ${appDate}</div>
        </div>
        <div style="text-align: left;">
          <label style="font-weight: 600; font-size: 1.3rem; color: #1e293b;">Bu Seansa Ait Klinik Notlar:</label>
          <textarea id="modalDoctorNotes" style="width: 100%; height: 140px; margin-top: 6px; padding: 10px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 1.3rem; resize: vertical; box-sizing: border-box;">${data.meeting_notes || ''}</textarea>
        </div>
        ${historyHtml}
      `,
      showCancelButton: true,
      confirmButtonText: "Notları Kaydet",
      cancelButtonText: "Kapat",
      confirmButtonColor: "#10b981",
      focusConfirm: false,
      preConfirm: () => {
        return document.getElementById("modalDoctorNotes").value;
      }
    });

    if (isConfirmed && formValues !== undefined) {
      const updateRes = await authFetch(`/api/admin/appointments/${appointmentId}/notes`, {
        method: "PUT",
        body: JSON.stringify({ notes: formValues })
      });

      if (updateRes.ok) {
        Swal.fire({
          icon: "success",
          title: "Kaydedildi",
          text: "Klinik seans notları başarıyla güncellendi.",
          timer: 1500,
          showConfirmButton: false
        });
      } else {
        Swal.fire("Hata", "Notlar güncellenirken sorun oluştu.", "error");
      }
    }
  } catch (err) {
    console.error(err);
    Swal.fire("Hata", "Notlar yüklenirken bir sorun oluştu.", "error");
  }
};

// --- BLOG & VIDEO YÖNETİMİ ---
async function loadAdminBlogs() {
  const tbody = document.getElementById("admin-blogs-table-body");
  if (!tbody) return;

  try {
    const res = await authFetch('/api/blogs');
    if (!res.ok) throw new Error("Bloglar çekilemedi");
    const blogs = await res.json();

    if (blogs.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" style="text-align: center; padding: 20px; color: #94a3b8;">Henüz yayınlanmış bir blog veya video bulunmuyor.</td></tr>';
      return;
    }

    tbody.innerHTML = blogs.map(item => {
      const date = new Date(item.created_at).toLocaleDateString('tr-TR');
      const mediaHtml = item.video_url 
        ? `<span style="background: #e0f2fe; color: #0369a1; padding: 4px 8px; border-radius: 6px; font-size: 1.1rem; font-weight: 600;"><ion-icon name="videocam-outline" style="vertical-align: middle;"></ion-icon> Video</span>` 
        : (item.image_path ? `<img src="${item.image_path}" style="width: 50px; height: 35px; object-fit: cover; border-radius: 4px;">` : '-');

      return `
        <tr style="border-bottom: 1px solid #f1f5f9;">
          <td style="padding: 12px 15px;">${mediaHtml}</td>
          <td style="padding: 12px 15px; font-weight: 600; color: #1e293b; max-width: 250px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${item.title}</td>
          <td style="padding: 12px 15px; color: #475569;">${item.author_name || item.doctor_name || '-'}</td>
          <td style="padding: 12px 15px; color: #64748b;">${date}</td>
          <td style="padding: 12px 15px; text-align: center;">
            <button onclick="deleteAdminBlog(${item.id})" style="background: #ef4444; color: white; border: none; padding: 6px 12px; border-radius: 6px; cursor: pointer; font-size: 1.2rem; display: inline-flex; align-items: center; gap: 4px;">
              <ion-icon name="trash-outline"></ion-icon> Sil
            </button>
          </td>
        </tr>
      `;
    }).join('');
  } catch (err) {
    console.error(err);
    tbody.innerHTML = '<tr><td colspan="5" style="text-align: center; padding: 20px; color: red;">Bloglar yüklenirken bir sorun oluştu.</td></tr>';
  }
}

// Add Blog Form Handler
document.addEventListener("DOMContentLoaded", () => {
  const addBlogForm = document.getElementById("addBlogForm");
  const blogTypeSelect = document.getElementById("blogType");
  const videoUploadGroup = document.getElementById("videoUploadGroup");
  const blogVideoInput = document.getElementById("blogVideo");
  const blogVideoUrlInput = document.getElementById("blogVideoUrl");

  function updateVideoFieldsVisibility() {
    if (!blogTypeSelect || !videoUploadGroup) return;
    if (blogTypeSelect.value === "video") {
      videoUploadGroup.style.display = "flex";
      if (blogVideoInput) blogVideoInput.disabled = false;
      if (blogVideoUrlInput) blogVideoUrlInput.disabled = false;
    } else {
      videoUploadGroup.style.display = "none";
      if (blogVideoInput) {
        blogVideoInput.value = "";
        blogVideoInput.disabled = true;
      }
      if (blogVideoUrlInput) {
        blogVideoUrlInput.value = "";
        blogVideoUrlInput.disabled = true;
      }
    }
  }

  if (blogTypeSelect) {
    blogTypeSelect.addEventListener("change", updateVideoFieldsVisibility);
    updateVideoFieldsVisibility();
  }

  if (addBlogForm) {
    addBlogForm.addEventListener("submit", async (e) => {
      e.preventDefault();

      const title = document.getElementById("blogTitle").value;
      const content = document.getElementById("blogContent").value;
      const video_url = document.getElementById("blogVideoUrl").value;
      const tags = document.getElementById("blogTags").value;
      const blogType = document.getElementById("blogType")?.value || "article";
      
      const blogImageInput = document.getElementById("blogImage");
      const blogVideoInput = document.getElementById("blogVideo");

      const imageFile = blogImageInput?.files && blogImageInput.files[0];
      const videoFile = blogVideoInput && !blogVideoInput.disabled && blogVideoInput.files && blogVideoInput.files[0];

      const formData = new FormData();
      formData.append("title", title);
      formData.append("content", content);
      formData.append("type", blogType);
      if (video_url && video_url.trim()) formData.append("video_url", video_url.trim());
      if (tags && tags.trim()) formData.append("tags", tags.trim());
      
      if (imageFile && imageFile.size > 0) {
        if (imageFile.size > 10 * 1024 * 1024) {
          Swal.fire("Hata", "Kapak görseli 10MB'dan büyük olamaz.", "error");
          return;
        }
        formData.append("image", imageFile);
      }
      
      if (videoFile && videoFile.size > 0) {
        if (videoFile.size > 300 * 1024 * 1024) {
          Swal.fire("Hata", "Video dosyası 300MB'dan büyük olamaz. Lütfen daha küçük boyutlu bir video seçin.", "error");
          return;
        }
        formData.append("video", videoFile);
      }

      const submitBtn = addBlogForm.querySelector('button[type="submit"]');
      if (submitBtn) submitBtn.disabled = true;

      Swal.fire({
        title: "Yükleniyor...",
        html: 'Paylaşımınız sunucuya aktarılıyor, lütfen bekleyin.<br><br><div style="width:100%;background:#e2e8f0;border-radius:4px;height:10px;"><div id="uploadProgress" style="width:0%;background:#0284c7;height:100%;border-radius:4px;transition:width 0.2s;"></div></div><p id="uploadText" style="margin-top:10px;font-size:1.2rem;">%0</p>',
        allowOutsideClick: false,
        showConfirmButton: false
      });

      const xhr = new XMLHttpRequest();
      xhr.open("POST", "/api/admin/blogs", true);
      xhr.setRequestHeader("Authorization", `Bearer ${localStorage.getItem("token")}`);
      // XHR handles Content-Type and boundary automatically for FormData

      xhr.upload.onprogress = function(e) {
        if (e.lengthComputable) {
          const percentComplete = Math.round((e.loaded / e.total) * 100);
          const progressBar = document.getElementById("uploadProgress");
          const progressText = document.getElementById("uploadText");
          if (progressBar) progressBar.style.width = percentComplete + "%";
          if (progressText) progressText.innerText = "%" + percentComplete + " (" + (e.loaded / (1024*1024)).toFixed(1) + " MB / " + (e.total / (1024*1024)).toFixed(1) + " MB)";
        }
      };

      xhr.onload = function() {
        if (submitBtn) submitBtn.disabled = false;
        if (xhr.status >= 200 && xhr.status < 300) {
          let data;
          try { data = JSON.parse(xhr.responseText); } catch(e) { data = {}; }
          Swal.fire("Başarılı", data.message || "Blog gönderisi yayınlandı.", "success");
          addBlogForm.reset();
          updateVideoFieldsVisibility();
          loadAdminBlogs();
        } else {
          let errorMsg = "Blog oluşturulamadı.";
          try {
            const data = JSON.parse(xhr.responseText);
            if (data.error) errorMsg = data.error;
          } catch(e) {}
          Swal.fire("Hata", errorMsg, "error");
        }
      };

      xhr.onerror = function() {
        if (submitBtn) submitBtn.disabled = false;
        console.error("XHR Upload Error");
        Swal.fire("Hata", "Sunucu ile iletişim kurulamadı veya bağlantı koptu.", "error");
      };

      xhr.send(formData);
    });
  }
});

// Delete Blog Handler
window.deleteAdminBlog = async function(id) {
  const result = await Swal.fire({
    title: "Blog Gönderisi Silinsin mi?",
    text: "Bu blog gönderisini silmek istediğinize emin misiniz?",
    icon: "warning",
    showCancelButton: true,
    confirmButtonText: "Evet, Sil",
    cancelButtonText: "İptal",
    confirmButtonColor: "#ef4444"
  });

  if (result.isConfirmed) {
    try {
      const res = await authFetch(`/api/admin/blogs/${id}`, {
        method: "DELETE"
      });

      if (res.ok) {
        Swal.fire("Silindi", "Blog gönderisi başarıyla silindi.", "success");
        loadAdminBlogs();
      } else {
        const data = await res.json();
        Swal.fire("Hata", data.error || "Silme işlemi yapılamadı.", "error");
      }
    } catch (err) {
      console.error(err);
      Swal.fire("Hata", "Sunucu hatası oluştu.", "error");
    }
  }
};
