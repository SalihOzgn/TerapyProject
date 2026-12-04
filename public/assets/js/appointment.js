// appointment.js
 
document.addEventListener("DOMContentLoaded", async () => {
  const isSubdomain = await checkIsSubdomain();
  if (!isSubdomain) {
    window.location.replace("doctors.html");
    return;
  }
  await loadDynamicData(true);
  await initCalendar();
  autoFillUserData();
  updateAppointmentWhatsAppLink();
});

async function checkIsSubdomain() {
  const hostname = window.location.hostname;
  let isSub = false;
  if (hostname.includes('.localhost') && hostname !== 'localhost') {
    isSub = true;
  } else if (hostname.split('.').length >= 3 && hostname.split('.')[0] !== 'www') {
    isSub = true;
  }

  const urlParams = new URLSearchParams(window.location.search);
  if (urlParams.get('test_subdomain')) {
    isSub = true;
  }

  try {
    const res = await fetch("/api/site-content" + (window.location.search || ""));
    const data = await res.json();
    if (data && data.clinic_id && data.clinic_id !== 1) {
      isSub = true;
    }
  } catch (e) {
    console.error("Domain check error:", e);
  }

  return isSub;
}

function renderMainDomainAppointmentGuidance() {
  const container = document.querySelector(".appointment-section .container");
  if (!container) return;

  container.innerHTML = `
    <div style="max-width: 720px; margin: 40px auto; padding: 45px 30px; background: #fff; border-radius: 20px; box-shadow: 0 10px 30px rgba(0,0,0,0.06); text-align: center; border: 1px solid #e2e8f0;">
      <div style="width: 84px; height: 84px; border-radius: 50%; background: #e0f2fe; color: #0284c7; display: inline-flex; align-items: center; justify-content: center; font-size: 4.2rem; margin-bottom: 20px;">
        <ion-icon name="calendar-outline"></ion-icon>
      </div>
      <h2 style="font-size: 2.6rem; color: #0f172a; margin-bottom: 15px; font-weight: 700;">Uzman Kliniğinden Randevu Alın</h2>
      <p style="font-size: 1.55rem; color: #475569; line-height: 1.7; margin-bottom: 25px;">
        Online Fast Terapi platformunda tüm randevular ve seanslar, <strong>uzmanlarımızın (psikolog veya diyetisyen) kendi kişisel klinikleri ve randevu takvimleri</strong> üzerinden verilmektedir.
      </p>
      <div style="background: #f8fafc; border-radius: 12px; padding: 22px; text-align: left; margin-bottom: 30px; border-left: 4px solid #0284c7;">
        <h4 style="font-size: 1.5rem; color: #1e293b; margin-bottom: 10px; font-weight: 700;">3 Adımda Kolay Randevu</h4>
        <ul style="font-size: 1.4rem; color: #64748b; line-height: 1.7; padding-left: 20px; list-style-type: disc;">
          <li>Uzmanlarımız sayfasına giderek aradığınız branştaki uzmanı (Psikolog veya Diyetisyen) bulun.</li>
          <li>"Kliniği Ziyaret Et & Randevu" butonuna tıklayarak uzmanın özel web sitesine geçin.</li>
          <li>Uzmanın müsait olduğu gün ve saati takvimden seçerek randevunuzu kolayca oluşturun.</li>
        </ul>
      </div>
      <a href="doctors.html" class="btn btn-primary" style="display: inline-flex; align-items: center; justify-content: center; gap: 10px; width: 100%; padding: 15px; font-size: 1.6rem; border-radius: 10px;">
        <ion-icon name="people-outline" style="font-size: 2.2rem;"></ion-icon> Uzmanları İncele & Kliniğe Git
      </a>
    </div>
  `;
}

async function updateAppointmentWhatsAppLink() {
  try {
    const res = await fetch("/api/site-content" + (window.location.search || ""));
    const data = await res.json();
    if (data && data.whatsapp_number) {
      const link = document.getElementById("appointmentWhatsappBtn");
      if (link) {
        const lang = localStorage.getItem("preferredLanguage") || "tr";
        const text = lang === "en" ? "Hello, I would like to book an appointment." : "Merhaba, randevu oluşturmak istiyorum.";
        link.href = `https://wa.me/${data.whatsapp_number}?text=${encodeURIComponent(text)}`;
      }
    }
  } catch (err) { console.error("Appointment WA update error:", err); }
}

async function autoFillUserData() {
  const token = localStorage.getItem("token");
  if (!token) return;

  try {
    const response = await fetch("/api/user/me", {
      headers: { "Authorization": `Bearer ${token}` }
    });
    
    if (response.ok) {
      const user = await response.json();
      const nameInput = document.getElementById("patientName");
      const phoneInput = document.getElementById("patientPhone");
      const emailInput = document.getElementById("patientEmail");
      
      if (nameInput && user.name) {
        nameInput.value = `${user.name} ${user.surname || ''}`.trim();
      }
      if (phoneInput && user.phone) {
        phoneInput.value = user.phone;
      }
      if (emailInput && user.email) {
        emailInput.value = user.email;
      }
    }
  } catch (err) {
    console.error("Kullanıcı bilgileri alınamadı:", err);
  }
}

let clinicDoctorId = null; // Hold the doctor ID for subdomains
let allServices = []; // Store all services to access price
let isDietitianClinic = false;
let isPreliminaryEligible = true;

async function initCalendar() {
  const calendarEl = document.getElementById("calendar");
  if (!calendarEl) return;

  // Diyetisyen alt domaininde 20 dakikalık slot aralıkları kullanılır
  const slotDuration = isDietitianClinic ? "00:20:00" : "01:00:00";
  const slotLabelInterval = isDietitianClinic ? "01:00:00" : "01:00:00";

  const calendar = new FullCalendar.Calendar(calendarEl, {
    initialView: "timeGridWeek",
    locale: currentLang,
    slotMinTime: "08:00:00",
    slotMaxTime: "22:00:00",
    slotDuration: slotDuration,
    slotLabelInterval: slotLabelInterval,
    selectable: true,
    allDaySlot: false,
    headerToolbar: {
      left: "prev,next today",
      center: "title",
      right: "timeGridWeek,timeGridDay",
    },
    buttonText: currentLang === 'tr' ? {
      today: "Bugün",
      week: "Hafta",
      day: "Gün"
    } : {
      today: "Today",
      week: "Week",
      day: "Day"
    },
    events: "/api/appointments/booked",
    selectOverlap: false,
    selectAllow: function(selectInfo) {
      const now = new Date();
      if (selectInfo.start < now) {
        return false;
      }
      return true;
    },
    select: async function (info) {
      const selectedDate = info.startStr;
      document.getElementById("selectedDateTime").value = selectedDate;

      const isPrelim = Boolean(document.getElementById("preliminaryCheck")?.checked);
      const durationMin = isPrelim ? 20 : 60;
      const end = new Date(info.start.getTime() + durationMin * 60 * 1000);

      const timeOpts = { hour: '2-digit', minute: '2-digit' };
      const startStr = info.start.toLocaleTimeString(currentLang === 'tr' ? "tr-TR" : "en-US", timeOpts);
      const endStr = end.toLocaleTimeString(currentLang === 'tr' ? "tr-TR" : "en-US", timeOpts);
      const dateStr = info.start.toLocaleDateString(currentLang === 'tr' ? "tr-TR" : "en-US", { day: 'numeric', month: 'long', year: 'numeric' });

      Swal.fire({
        icon: 'info',
        title: isPrelim ? "Ön Görüşme Randevusu (20 Dk)" : "Randevu Tarih ve Saati",
        html: `
          <div style="font-size: 1.5rem; line-height: 1.6; text-align: left; padding: 10px;">
            <div><strong>Tarih:</strong> ${dateStr}</div>
            <div><strong>Saat:</strong> ${startStr} - ${endStr} (${durationMin} Dakika)</div>
            ${isPrelim ? '<div style="color: #059669; font-weight: bold; margin-top: 8px;"><i class="fas fa-gift"></i> İlk Seansınıza Özel 20 Dk Ücretsiz Ön Görüşme</div>' : ''}
          </div>
        `,
        confirmButtonColor: 'var(--verdigris)',
        confirmButtonText: 'Onayla'
      });
    },
  });

  calendar.render();
  window.currentCalendar = calendar;
}

async function loadDynamicData() {
  const serviceSelect = document.getElementById("service");
  const therapistSelect = document.getElementById("therapist");
  const therapistBox = document.getElementById("therapist-selection-box");

  if (!serviceSelect || !therapistSelect || !therapistBox) return;

  // Check if we are on a subdomain
  const hostname = window.location.hostname;
  let isSubdomain = false;
  if (hostname.includes('.localhost') && hostname !== 'localhost') {
    isSubdomain = true;
  } else if (hostname.split('.').length >= 3 && hostname.split('.')[0] !== 'www') {
    isSubdomain = true;
  }

  const urlParams = new URLSearchParams(window.location.search);
  if (urlParams.get('test_subdomain')) {
    isSubdomain = true;
  }

  try {
    const qStr = window.location.search ? window.location.search + `&t=${Date.now()}` : `?t=${Date.now()}`;
    const siteContentRes = await fetch("/api/site-content" + (window.location.search || ""));
    const siteContent = await siteContentRes.json();
    isDietitianClinic = Boolean(siteContent && siteContent.specialist_type === 'dietitian');

    const prelimBox = document.getElementById("dietitianPreliminaryBox");
    if (isDietitianClinic && isSubdomain) {
      if (prelimBox) prelimBox.style.display = "block";
      setupPreliminaryConsultation();
    } else {
      if (prelimBox) prelimBox.style.display = "none";
    }

    const servicesRes = await fetch(`/api/services${qStr}`);
    allServices = await servicesRes.json(); // Store services globally
    
    serviceSelect.innerHTML = `<option value="">${await window.i18n.t("select_service")}</option>`;
    for (const service of allServices) {
      const option = document.createElement("option");
      option.value = service.id;
      const prelimLabel = service.is_preliminary ? " 🎁 [İlk Sefer - 20 Dk Ücretsiz]" : "";
      option.textContent = (await window.i18n.t(service.title)) + prelimLabel;
      serviceSelect.appendChild(option);
    }
    const doctorsRes = await fetch(`/api/doctors${qStr}`);
    const doctors = await doctorsRes.json();

    if (isSubdomain && doctors.length > 0) {
      // Alt domaindeyiz: Seçim kutusunu gizle ve zorunluluğu kaldır
      therapistBox.style.display = 'none';
      therapistSelect.removeAttribute('required');
      clinicDoctorId = doctors[0].id;

      // Select kutusuna da değerini atayalım (garanti olsun)
      const opt = document.createElement("option");
      opt.value = clinicDoctorId;
      opt.textContent = doctors[0].full_name;
      opt.selected = true;
      therapistSelect.appendChild(opt);
    } else {
      // Ana domaindeyiz: Seçim kutusunu göster ve içini doldur
      therapistBox.style.display = 'block';
      therapistSelect.setAttribute('required', 'required');
      therapistSelect.innerHTML = `<option value="">${await window.i18n.t("select_therapist")}</option>`;
      for (const doc of doctors) {
        if (doc.is_active !== false) {
          const option = document.createElement("option");
          option.value = doc.id;
          const translatedTitle = await window.i18n.t(doc.title || "Terapist");
          option.textContent = doc.full_name + " (" + translatedTitle + ")";
          therapistSelect.appendChild(option);
        }
      }
    }
  } catch (err) {
    console.error("Dinamik veriler yüklenemedi:", err);
  }
}

function setupPreliminaryConsultation() {
  const prelimCheck = document.getElementById("preliminaryCheck");
  const serviceSelect = document.getElementById("service");
  const phoneInput = document.getElementById("patientPhone");
  const emailInput = document.getElementById("patientEmail");
  const priceDisplay = document.getElementById("price-display");
  const priceSpan = document.getElementById("service-price");
  const note = document.getElementById("preliminaryEligibilityNote");

  let checkTimer = null;
  async function performCheck() {
    const phone = phoneInput ? phoneInput.value.trim() : "";
    const email = emailInput ? emailInput.value.trim() : "";
    const userId = localStorage.getItem("userId");

    const q = new URLSearchParams(window.location.search);
    if (phone) q.set("phone", phone);
    if (email) q.set("email", email);
    if (userId) q.set("userId", userId);

    try {
      const res = await fetch(`/api/appointments/check-eligibility?${q.toString()}`);
      const data = await res.json();

      if (!data.eligible) {
        isPreliminaryEligible = false;
        if (prelimCheck) {
          prelimCheck.checked = false;
          prelimCheck.disabled = true;
        }
        if (serviceSelect) {
          serviceSelect.disabled = false;
          Array.from(serviceSelect.options).forEach(opt => {
            const s = allServices.find(srv => srv.id == opt.value);
            if (s && s.is_preliminary) {
              opt.disabled = true;
              if (!opt.textContent.includes("Yeni Danışanlar")) {
                opt.textContent += " (Yalnızca Yeni Danışanlar)";
              }
            }
          });
          const curr = allServices.find(s => s.id == serviceSelect.value);
          if (curr && curr.is_preliminary) {
            const regular = allServices.find(s => !s.is_preliminary);
            serviceSelect.value = regular ? regular.id : "";
            serviceSelect.dispatchEvent(new Event("change"));
          }
        }
        if (note) {
          note.style.display = "block";
          note.innerHTML = `<span style="color: #b91c1c; font-size: 1.25rem;"><i class="fas fa-exclamation-triangle"></i> Bu klinikten daha önce randevunuz bulunduğu tespit edildi. İlk sefere özel 20 dakikalık ön görüşme hakkı yalnızca yeni danışanlar içindir. Standart paketlerimizden randevu alabilirsiniz.</span>`;
        }
      } else {
        isPreliminaryEligible = true;
        if (prelimCheck) {
          prelimCheck.disabled = false;
        }
        if (serviceSelect) {
          Array.from(serviceSelect.options).forEach(opt => {
            const s = allServices.find(srv => srv.id == opt.value);
            if (s && s.is_preliminary) {
              opt.disabled = false;
            }
          });
        }
        if (note && (phone || email || userId)) {
          note.style.display = "block";
          note.innerHTML = `<span style="color: #047857; font-size: 1.25rem;"><i class="fas fa-check-circle"></i> İlk defa randevu alacak yeni danışan olarak <strong>20 dakikalık ücretsiz ön görüşme</strong> hakkınız tanımlandı.</span>`;
        }
      }
    } catch (err) {
      console.error("Eligibility check error:", err);
    }
  }

  function debouncedCheck() {
    clearTimeout(checkTimer);
    checkTimer = setTimeout(performCheck, 500);
  }

  if (phoneInput) {
    phoneInput.addEventListener("input", debouncedCheck);
    phoneInput.addEventListener("blur", performCheck);
  }
  if (emailInput) {
    emailInput.addEventListener("input", debouncedCheck);
    emailInput.addEventListener("blur", performCheck);
  }

  if (prelimCheck) {
    prelimCheck.addEventListener("change", function() {
      if (!isPreliminaryEligible && this.checked) {
        this.checked = false;
        Swal.fire({
          icon: 'warning',
          title: 'Ön Görüşmeye Uygun Değil',
          text: '20 dakikalık ön görüşme hakkı yalnızca diyetisyenimizden ilk kez randevu alacak yeni danışanlara mahsustur.'
        });
        return;
      }

      const prelimService = allServices.find(s => s.is_preliminary === true);
      if (this.checked) {
        if (prelimService) {
          serviceSelect.value = prelimService.id;
          serviceSelect.disabled = true;
        }
        if (priceDisplay && priceSpan) {
          priceSpan.textContent = "0.00 (Ücretsiz Ön Görüşme - 20 Dk)";
          priceDisplay.style.display = "block";
        }
      } else {
        serviceSelect.disabled = false;
        const regService = allServices.find(s => !s.is_preliminary);
        if (regService) {
          serviceSelect.value = regService.id;
          serviceSelect.dispatchEvent(new Event("change"));
        } else {
          serviceSelect.value = "";
          if (priceDisplay) priceDisplay.style.display = "none";
        }
      }
    });
  }

  if (serviceSelect) {
    serviceSelect.addEventListener("change", function() {
      const selected = allServices.find(s => s.id == this.value);
      if (selected && selected.is_preliminary) {
        if (!isPreliminaryEligible) {
          this.value = "";
          if (prelimCheck) prelimCheck.checked = false;
          Swal.fire({
            icon: 'warning',
            title: 'Ön Görüşmeye Uygun Değil',
            text: '20 dakikalık ön görüşme hakkı yalnızca diyetisyenimizden ilk kez randevu alacak yeni danışanlara mahsustur.'
          });
          return;
        }
        if (prelimCheck) prelimCheck.checked = true;
        this.disabled = true;
        if (priceDisplay && priceSpan) {
          priceSpan.textContent = "0.00 (Ücretsiz Ön Görüşme - 20 Dk)";
          priceDisplay.style.display = "block";
        }
      } else {
        if (prelimCheck) prelimCheck.checked = false;
      }
    });
  }

  setTimeout(performCheck, 600);
}

// Hizmet seçimi değiştiğinde fiyatı göster
document.getElementById("service")?.addEventListener("change", function() {
  const serviceId = this.value;
  const priceDisplay = document.getElementById("price-display");
  const priceSpan = document.getElementById("service-price");
  
  if (serviceId && allServices.length > 0) {
    const selectedService = allServices.find(s => s.id == serviceId);
    if (selectedService && selectedService.is_preliminary) {
      priceSpan.textContent = "0.00 (Ücretsiz Ön Görüşme - 20 Dk)";
      priceDisplay.style.display = 'block';
    } else if (selectedService && selectedService.price > 0) {
      priceSpan.textContent = selectedService.price;
      priceDisplay.style.display = 'block';
    } else {
      priceDisplay.style.display = 'none';
    }
  } else {
    priceDisplay.style.display = 'none';
  }
});

// Re-render when language changes
window.addEventListener('languageChanged', async () => {
  if (window.currentCalendar) {
    window.currentCalendar.destroy();
  }
  await loadDynamicData();
  await initCalendar();
});

// Form Gönderim İşlemi (Randevu Kaydı)
document.getElementById("appointmentForm")?.addEventListener("submit", async function(e) {
  e.preventDefault();

  const patientName = document.getElementById("patientName").value.trim();
  const patientPhone = document.getElementById("patientPhone").value.trim();
  const patientEmail = document.getElementById("patientEmail").value.trim();
  const serviceSelect = document.getElementById("service");
  let serviceId = serviceSelect.value;
  const selectedDateTime = document.getElementById("selectedDateTime").value;
  const therapistId = clinicDoctorId || document.getElementById("therapist").value;

  const prelimCheck = document.getElementById("preliminaryCheck");
  const isPrelim = Boolean(prelimCheck?.checked);

  // Ön görüşme seçiliyse ve serviceSelect disabled olduğu için value boş kalmışsa
  if (isPrelim && (!serviceId || serviceId === "")) {
    const prelimService = allServices.find(s => s.is_preliminary === true);
    if (prelimService) {
      serviceId = prelimService.id;
    }
  }

  if (!serviceId) {
     Swal.fire({ icon: 'warning', text: await window.i18n.t("select_service") });
     return;
  }
  if (!therapistId) {
     Swal.fire({ icon: 'warning', text: await window.i18n.t("appointment_error_therapist") });
     return;
  }
  if (!selectedDateTime) {
    Swal.fire({ icon: 'warning', text: await window.i18n.t("appointment_error_date") });
    return;
  }

  const selectedService = allServices.find(s => s.id == serviceId);
  if (!selectedService) {
    Swal.fire({ icon: 'error', text: "Seçilen hizmet bulunamadı!" });
    return;
  }

  const isFinalPrelim = isPrelim || Boolean(selectedService.is_preliminary);
  const finalDuration = isFinalPrelim ? 20 : (selectedService.duration || 60);
  const finalPrice = isFinalPrelim ? 0 : parseFloat(selectedService.price || 0);
  const finalServiceName = isFinalPrelim ? (selectedService.title || "İlk Seans Ön Görüşmesi (20 Dk)") : selectedService.title;

  const d = new Date(selectedDateTime);
  const localDateTime = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:00`;

  const userId = localStorage.getItem("userId");
  const therapistSelect = document.getElementById("therapist");
  let therapistText = "Klinik Terapisti";
  if (therapistSelect.selectedIndex > 0) {
      therapistText = therapistSelect.options[therapistSelect.selectedIndex].text;
  }
  
  const data = {
    userId,
    patientName,
    patientPhone,
    patientEmail,
    service: serviceId,
    service_name: finalServiceName,
    service_price: finalPrice,
    therapist: therapistId,
    doctor_name: therapistText,
    selectedDateTime: localDateTime,
    is_preliminary: isFinalPrelim,
    duration: finalDuration
  };

  sessionStorage.setItem('pending_appointment', JSON.stringify(data));
  window.location.href = "payment.html";
});

async function showRegistrationPrompt(name, email, phone, appointmentId) {
  const title = await window.i18n.t("appointment_register_prompt_title");
  const text = await window.i18n.t("appointment_register_prompt_text");
  const confirmBtn = await window.i18n.t("appointment_register_confirm_btn");
  const cancelBtn = await window.i18n.t("appointment_register_cancel_btn");
  const passwordLabel = await window.i18n.t("appointment_register_password_label");
  const passwordPlaceholder = await window.i18n.t("appointment_register_password_placeholder");

  const result = await Swal.fire({
    title: title,
    text: text,
    icon: 'question',
    showCancelButton: true,
    confirmButtonText: confirmBtn,
    cancelButtonText: cancelBtn,
    confirmButtonColor: 'var(--verdigris)',
    cancelButtonColor: '#aaa',
  });

  if (result.isConfirmed) {
    const { value: password } = await Swal.fire({
      title: passwordLabel,
      input: 'password',
      inputPlaceholder: passwordPlaceholder,
      inputAttributes: {
        autocapitalize: 'off',
        autocorrect: 'off'
      },
      showCancelButton: true,
      confirmButtonColor: 'var(--verdigris)',
      cancelButtonText: cancelBtn,
      inputValidator: (value) => {
        if (!value) {
          return 'Şifre gereklidir!';
        }
        if (value.length < 6) {
          return 'Şifre en az 6 karakter olmalıdır!';
        }
      }
    });

    if (password) {
      try {
        // İsim ve soyisimi ayırmaya çalış (backend surname bekliyor olabilir)
        const nameParts = name.trim().split(" ");
        const firstName = nameParts[0];
        const surname = nameParts.length > 1 ? nameParts.slice(1).join(" ") : "";

        // Kayıt Ol (Randevu ID'sini de gönderiyoruz)
        const signupRes = await fetch("/api/signup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: firstName,
            surname: surname,
            email: email,
            phone: phone,
            password: password,
            appointmentId: appointmentId
          })
        });

        if (signupRes.ok) {
          // Otomatik Giriş Yap
          const loginRes = await fetch("/api/login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email, password })
          });

          if (loginRes.ok) {
            const loginData = await loginRes.json();
            localStorage.setItem("token", loginData.token);
            localStorage.setItem("role", loginData.role);
            localStorage.setItem("name", loginData.name);
            localStorage.setItem("userId", loginData.userId);

            const successMsg = await window.i18n.t("appointment_register_success");
            await Swal.fire({
              icon: 'success',
              title: successMsg,
              confirmButtonColor: 'var(--verdigris)'
            });
            
            // Profil sayfasına yönlendir veya sayfayı yenile
            window.location.reload();
          }
        } else {
          const errorData = await signupRes.json();
          throw new Error(errorData.error || "Kayıt hatası");
        }
      } catch (err) {
        console.error(err);
        const errorMsg = await window.i18n.t("appointment_register_error");
        Swal.fire({
          icon: 'error',
          title: 'Hata',
          text: err.message || errorMsg,
          confirmButtonColor: 'var(--verdigris)'
        });
      }
    }
  } else {
    // Kayıt olmak istemedi, sadece randevu başarı mesajını göster
    const successMsg = await window.i18n.t("appointment_success");
    Swal.fire({
      icon: 'success',
      title: successMsg,
      confirmButtonColor: 'var(--verdigris)'
    });
  }
}
