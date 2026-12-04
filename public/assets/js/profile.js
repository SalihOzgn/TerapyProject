document.addEventListener("DOMContentLoaded", async function () {
  const token = localStorage.getItem("token");
  if (!token) {
    window.location.href = "login.html";
    return;
  }

  const profileForm = document.getElementById("profileForm");
  const appointmentsList = document.getElementById("appointmentsList");

  // Fetch and display profile info
  async function fetchProfile() {
    try {
      const response = await fetch("/api/user/me", {
        headers: { "Authorization": `Bearer ${token}` }
      });
      if (response.ok) {
        const user = await response.json();
        document.getElementById("name").value = user.name || "";
        document.getElementById("surname").value = user.surname || "";
        document.getElementById("email").value = user.email || "";
        document.getElementById("phone").value = user.phone || "";

        // Doktor resmi bölümü
        if (user.role === 'admin' && user.clinic_id !== 1) {
          const docSection = document.getElementById("doctorImageSection");
          const preview = document.getElementById("doctorProfilePreview");
          if (docSection) docSection.style.display = "block";
          if (user.doctor_image_path && preview) preview.src = user.doctor_image_path;
        }

      } else if (response.status === 403) {
        // Token expired or invalid
        localStorage.clear();
        window.location.href = "login.html";
      }
    } catch (err) {
      console.error("Profile fetch error:", err);
    }
  }

  // Doktor resmi yükleme işlemi
  const uploadDocBtn = document.getElementById("uploadDoctorImageBtn");
  if (uploadDocBtn) {
    uploadDocBtn.addEventListener("click", async () => {
      const fileInput = document.getElementById("doctorImageInput");
      if (!fileInput.files[0]) {
        return Swal.fire("Uyarı", "Lütfen önce bir resim seçin.", "warning");
      }

      const formData = new FormData();
      formData.append("image", fileInput.files[0]);

      uploadDocBtn.disabled = true;
      uploadDocBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Yükleniyor...';

      try {
        const res = await fetch("/api/user/me/doctor-image", {
          method: "PUT",
          headers: { "Authorization": `Bearer ${token}` },
          body: formData
        });

        const data = await res.json();
        if (res.ok) {
          Swal.fire("Başarılı", "Profil fotoğrafınız güncellendi.", "success");
          document.getElementById("doctorProfilePreview").src = data.image_path;
          fileInput.value = "";
        } else {
          Swal.fire("Hata", data.error || "Fotoğraf yüklenemedi.", "error");
        }
      } catch (err) {
        console.error("Image upload error:", err);
        Swal.fire("Hata", "Sunucuya bağlanılamadı.", "error");
      } finally {
        uploadDocBtn.disabled = false;
        uploadDocBtn.innerHTML = '<i class="fa-solid fa-cloud-arrow-up"></i> Yeni Resim Yükle';
      }
    });
  }

  // Fetch and display appointment history
  async function fetchAppointments() {
    try {
      const response = await fetch("/api/user/appointments", {
        headers: { "Authorization": `Bearer ${token}` }
      });
      if (response.ok) {
        const appointments = await response.json();
        if (appointments.length === 0) {
          appointmentsList.innerHTML = "<p>Henüz randevunuz bulunmamaktadır.</p>";
          return;
        }

        let html = `
          <table class="appointment-table">
            <thead>
              <tr>
                <th>Hizmet</th>
                <th>Doktor</th>
                <th>Tarih</th>
                <th>Durum</th>
                <th>Online Görüşme</th>
                <th>Değerlendirme</th>
              </tr>
            </thead>
            <tbody>
        `;

        appointments.forEach(app => {
          const date = new Date(app.appointment_date).toLocaleString('tr-TR');
          let statusClass = "status-pending";
          if (app.status === "Tamamlandı") statusClass = "status-completed";
          if (app.status === "İptal Edildi") statusClass = "status-cancelled";

          let joinMeetingHtml = "-";
          if (app.status === "Bekliyor" || app.status === "Onaylandı") {
            joinMeetingHtml = `<a href="video-call.html?id=${app.id}" target="_blank" style="background-color: #0284c7; color: white; padding: 6px 12px; border-radius: 6px; text-decoration: none; font-size: 1.2rem; font-weight: bold; display: inline-flex; align-items: center; gap: 4px; box-shadow: 0 2px 4px rgba(2,132,199,0.3); transition: background-color 0.2s;"><i class="fa-solid fa-video" style="font-size: 1.1rem;"></i> Görüşmeye Katıl</a>`;
          }

          let reviewHtml = "-";
          if (app.status === "Tamamlandı") {
            if (app.review_rating) {
              const stars = "★".repeat(app.review_rating) + "☆".repeat(5 - app.review_rating);
              reviewHtml = `<span style="color: #f59e0b; font-size: 1.5rem; font-weight: bold;">${stars}</span>`;
            } else {
              reviewHtml = `<button onclick="openReviewModal(${app.id}, '${app.doctor_name}')" style="background-color: #3b82f6; color: white; padding: 4px 10px; border-radius: 6px; border: none; font-size: 1.2rem; cursor: pointer; font-weight: bold;">Değerlendir</button>`;
            }
          }

          html += `
            <tr>
              <td>
                ${app.service_name || '-'}
                ${app.is_preliminary ? '<span style="background: #e0f2fe; color: #0284c7; padding: 2px 6px; border-radius: 4px; font-size: 1.1rem; font-weight: 600; margin-left: 4px; display: inline-block;">Ön Görüşme (20 Dk)</span>' : ''}
              </td>
              <td>${app.doctor_name || '-'}</td>
              <td>${date}</td>
              <td><span class="status-badge ${statusClass}">${app.status}</span></td>
              <td style="padding: 12px; text-align: center; vertical-align: middle;">${joinMeetingHtml}</td>
              <td style="padding: 12px; text-align: left; vertical-align: middle;">${reviewHtml}</td>
            </tr>
          `;
        });

        html += "</tbody></table>";
        appointmentsList.innerHTML = html;
      }
    } catch (err) {
      console.error("Appointments fetch error:", err);
      appointmentsList.innerHTML = "<p>Randevular yüklenirken bir hata oluştu.</p>";
    }
  }

  // Handle profile update
  profileForm.addEventListener("submit", async function (e) {
    e.preventDefault();
    const updatedData = {
      name: document.getElementById("name").value,
      surname: document.getElementById("surname").value,
      email: document.getElementById("email").value,
      phone: document.getElementById("phone").value
    };

    try {
      const response = await fetch("/api/user/me", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify(updatedData)
      });

      const result = await response.json();
      if (response.ok) {
        alert("Profil başarıyla güncellendi.");
        // Update local name if changed
        localStorage.setItem("name", updatedData.name);
      } else {
        alert(result.error || "Güncelleme sırasında bir hata oluştu.");
      }
    } catch (err) {
      console.error("Profile update error:", err);
      alert("Bir hata oluştu.");
    }
  });

  const deleteBtn = document.getElementById("deleteAccountBtn");
  if (deleteBtn) {
    deleteBtn.addEventListener("click", async function() {
      if (confirm("Hesabınızı ve WhatsApp otomatik tanıma kaydınızı tamamen silmek istediğinize emin misiniz? (Geçmiş randevu kayıtlarınız isimsiz olarak kliniğin arşivinde kalmaya devam edecektir.)")) {
        try {
          const response = await fetch("/api/user/me", {
            method: "DELETE",
            headers: { "Authorization": `Bearer ${token}` }
          });
          const result = await response.json();
          if (response.ok) {
            alert(result.message || "Hesabınız başarıyla silindi.");
            localStorage.clear();
            window.location.href = "index.html";
          } else {
            alert(result.error || "Silme işlemi sırasında bir hata oluştu.");
          }
        } catch (err) {
          console.error("Profile Delete Error:", err);
          alert("Bir hata oluştu.");
        }
      }
    });
  }

  // Diyetisyen Beslenme & Diyet Listesini Getir
  let allDietPlans = [];

  async function fetchDietPlan() {
    const dietSection = document.getElementById("patientDietPlanSection");
    if (!dietSection) return;

    try {
      const response = await fetch("/api/user/diet-plan", {
        headers: { "Authorization": `Bearer ${token}` }
      });

      if (!response.ok) return;

      const data = await response.json();
      allDietPlans = data.allPlans || [];
      const activePlan = data.activePlan;

      if (!activePlan) {
        // Eğer kullanıcı bir diyetisyen kliniğine kayıtlıysa bilgi kartı göster
        if (data.specialist_type === 'dietitian') {
          dietSection.style.display = "block";
          dietSection.innerHTML = `
            <div style="text-align: center; padding: 25px 20px; background: #f0fdf4; border-radius: 12px; border: 1px dashed #86efac;">
              <span style="font-size: 3.2rem; display: block; margin-bottom: 10px;">🥗</span>
              <h3 style="color: #065f46; font-size: 1.8rem; margin-bottom: 8px;">Kişiye Özel Beslenme Programınız Hazırlanıyor</h3>
              <p style="color: #475569; font-size: 1.35rem; max-width: 550px; margin: 0 auto;">
                Diyetisyeniniz görüşmeniz sonrasında sağlık verilerinize ve hedeflerinize uygun beslenme listenizi hazırladığında burada görüntülenecektir.
              </p>
            </div>
          `;
        }
        return;
      }

      renderDietPlan(activePlan);
      dietSection.style.display = "block";

    } catch (err) {
      console.error("Fetch diet plan error:", err);
    }
  }

  function renderDietPlan(plan) {
    const dietSection = document.getElementById("patientDietPlanSection");
    if (!dietSection || !plan) return;

    let p = {};
    try {
      if (plan.diet_notes && plan.diet_notes.startsWith("{")) {
        p = JSON.parse(plan.diet_notes);
      } else {
        p = { title: plan.title || "Kişiye Özel Beslenme Programı", notes: plan.diet_notes };
      }
    } catch (e) {
      p = { title: plan.title || "Kişiye Özel Beslenme Programı", notes: plan.diet_notes };
    }

    const title = p.title || plan.title || "Haftalık Dengeli Beslenme Programı";
    const water = p.water || plan.water_target || "2.5 - 3.0 Litre";
    const targetCal = plan.target_calories ? Number(plan.target_calories).toLocaleString('tr-TR') + ' kcal' : '-';
    const dateStr = plan.measurement_date ? new Date(plan.measurement_date).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' }) : 'Aktif Program';
    
    // WhatsApp iletişim linki
    const docPhone = plan.doctor_phone || plan.clinic_phone || '';
    let waUrl = '';
    if (docPhone) {
      let cleanPhone = docPhone.replace(/\D/g, '');
      if (!cleanPhone.startsWith('90') && cleanPhone.startsWith('0')) cleanPhone = '9' + cleanPhone;
      else if (!cleanPhone.startsWith('90') && !cleanPhone.startsWith('+')) cleanPhone = '90' + cleanPhone;
      const waMsg = encodeURIComponent(`Merhaba ${plan.doctor_name || 'Diyetisyenim'}, profilimdeki beslenme programımla ilgili bir soru sormak istiyorum.`);
      waUrl = `https://wa.me/${cleanPhone}?text=${waMsg}`;
    }

    // Geçmiş planlar seçicisi (varsa)
    let historySelectHtml = '';
    if (allDietPlans.length > 1) {
      historySelectHtml = `
        <div style="margin-bottom: 20px; display: flex; align-items: center; gap: 10px; flex-wrap: wrap; background: #f8fafc; padding: 10px 14px; border-radius: 8px; border: 1px solid #e2e8f0;">
          <label style="font-size: 1.3rem; font-weight: 600; color: #475569; display: flex; align-items: center; gap: 6px;">
            <ion-icon name="time-outline" style="color: #10b981; font-size: 1.6rem;"></ion-icon> Plan Arşivi:
          </label>
          <select id="dietPlanHistorySelect" style="padding: 6px 12px; border-radius: 6px; border: 1px solid #cbd5e1; font-size: 1.3rem; background: white; cursor: pointer;">
            ${allDietPlans.map(item => {
              const itemDate = item.measurement_date ? new Date(item.measurement_date).toLocaleDateString('tr-TR') : 'Kayıt';
              const isSelected = item.id === plan.id ? 'selected' : '';
              return `<option value="${item.id}" ${isSelected}>${itemDate} - ${item.title || 'Beslenme Programı'}</option>`;
            }).join('')}
          </select>
        </div>
      `;
    }

    const meals = [
      { name: "Kahvaltı", time: "08:00 - 09:30", icon: "🍳", content: p.breakfast, color: "#fef3c7", border: "#fde68a" },
      { name: "1. Ara Öğün (Kuşluk)", time: "11:00", icon: "☕", content: p.snack1, color: "#ecfdf5", border: "#a7f3d0" },
      { name: "Öğle Yemeği", time: "12:30 - 14:00", icon: "🥗", content: p.lunch, color: "#eff6ff", border: "#bfdbfe" },
      { name: "2. Ara Öğün (İkindi)", time: "16:30", icon: "🍏", content: p.snack2, color: "#fdf2f8", border: "#fbcfe8" },
      { name: "Akşam Yemeği", time: "19:00 - 20:00", icon: "🍲", content: p.dinner, color: "#fefce8", border: "#fef08a" },
      { name: "Gece Ara Öğünü", time: "21:30", icon: "🌙", content: p.night, color: "#f5f3ff", border: "#ddd6fe" }
    ].filter(m => m.content && m.content.trim() !== "");

    dietSection.innerHTML = `
      <div class="diet-plan-header">
        <div class="diet-plan-title-wrap">
          <h2>
            <span style="font-size: 2.6rem;">🥗</span> Kişiye Özel Beslenme & Diyet Listem
          </h2>
          <div class="diet-plan-subtitle">
            Diyetisyeniniz <strong>${plan.doctor_name || plan.clinic_name}</strong> tarafından size özel hazırlanmış aktif beslenme programınız.
          </div>
        </div>
        <div class="diet-header-actions">
          <button type="button" onclick="window.print()" class="btn-diet-action btn-diet-print" title="Yazdır veya PDF Kaydet">
            <ion-icon name="print-outline"></ion-icon> Yazdır / PDF İndir
          </button>
          ${waUrl ? `
            <a href="${waUrl}" target="_blank" class="btn-diet-action btn-diet-wa" title="WhatsApp üzerinden diyetisyeninize danışın">
              <ion-icon name="logo-whatsapp"></ion-icon> Diyetisyene Danış
            </a>
          ` : ''}
        </div>
      </div>

      ${historySelectHtml}

      <!-- Hedefler ve Ölçümler Şeridi -->
      <div class="diet-meta-grid">
        <div class="diet-meta-item">
          <div class="diet-meta-icon" style="background: #ecfdf5; color: #059669;">🔥</div>
          <div>
            <div class="diet-meta-label">Günlük Kalori Hedefi</div>
            <div class="diet-meta-val" style="color: #059669;">${targetCal}</div>
          </div>
        </div>

        <div class="diet-meta-item">
          <div class="diet-meta-icon" style="background: #eff6ff; color: #2563eb;">💧</div>
          <div>
            <div class="diet-meta-label">Günlük Su Hedefi</div>
            <div class="diet-meta-val" style="color: #2563eb;">${water}</div>
          </div>
        </div>

        <div class="diet-meta-item">
          <div class="diet-meta-icon" style="background: #fefce8; color: #ca8a04;">⚖️</div>
          <div>
            <div class="diet-meta-label">Kilo / Boy Ölçümü</div>
            <div class="diet-meta-val">${plan.weight ? plan.weight + ' kg' : '-'} ${plan.height ? ' / ' + plan.height + ' cm' : ''}</div>
          </div>
        </div>

        <div class="diet-meta-item">
          <div class="diet-meta-icon" style="background: #fdf2f8; color: #db2777;">📊</div>
          <div>
            <div class="diet-meta-label">VKİ (Vücut Kitle İndeksi)</div>
            <div class="diet-meta-val" style="color: #065f46;">${plan.bmi || '-'} <small style="font-size: 1.2rem; font-weight: 500; color: #64748b;">kg/m²</small></div>
          </div>
        </div>
      </div>

      <!-- Program Başlığı -->
      <div style="background: linear-gradient(90deg, #ecfdf5, #f0fdf4); border: 1px solid #bbf7d0; border-radius: 10px; padding: 12px 18px; margin-bottom: 22px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;">
        <div style="font-size: 1.5rem; font-weight: 700; color: #065f46; display: flex; align-items: center; gap: 8px;">
          <ion-icon name="nutrition-outline" style="font-size: 2rem; color: #10b981;"></ion-icon>
          ${title}
        </div>
        <div style="font-size: 1.25rem; color: #047857; font-weight: 600;">
          <ion-icon name="calendar-outline"></ion-icon> Düzenleme Tarihi: ${dateStr}
        </div>
      </div>

      <!-- Öğünler Kart Tablosu -->
      <div class="diet-meals-grid">
        ${meals.map(m => `
          <div class="diet-meal-card" style="border-top: 3px solid ${m.border};">
            <div>
              <div class="diet-meal-top">
                <div class="diet-meal-name">
                  <span style="font-size: 1.8rem;">${m.icon}</span> ${m.name}
                </div>
                <div class="diet-meal-time">${m.time}</div>
              </div>
              <div class="diet-meal-content">${m.content}</div>
            </div>
          </div>
        `).join('')}
      </div>

      <!-- Özel Notlar ve Kurallar -->
      ${p.notes ? `
        <div class="diet-notes-box">
          <div class="diet-notes-title">
            <ion-icon name="information-circle-outline" style="font-size: 2rem;"></ion-icon>
            Diyetisyeninizin Notları & Tavsiyeleri
          </div>
          <div class="diet-notes-content">${p.notes}</div>
        </div>
      ` : ''}

      <!-- Diyetisyen İletişim & Güven Şeridi -->
      <div class="diet-doctor-banner">
        <div style="display: flex; align-items: center; gap: 14px;">
          ${plan.doctor_image ? `
            <img src="${plan.doctor_image}" alt="${plan.doctor_name}" style="width: 50px; height: 50px; border-radius: 50%; object-fit: cover; border: 2px solid #10b981;" />
          ` : `
            <div style="width: 50px; height: 50px; border-radius: 50%; background: #10b981; color: white; display: flex; align-items: center; justify-content: center; font-size: 2.2rem;">
              🥗
            </div>
          `}
          <div>
            <div style="font-weight: 700; color: #065f46; font-size: 1.45rem;">
              ${plan.doctor_title || 'Uzman Diyetisyen'} ${plan.doctor_name || ''}
            </div>
            <div style="font-size: 1.25rem; color: #047857;">
              ${plan.clinic_name} | Sağlıklı Yaşam ve Beslenme Danışmanlığı
            </div>
          </div>
        </div>

        ${waUrl ? `
          <a href="${waUrl}" target="_blank" class="btn-diet-action btn-diet-wa" style="padding: 8px 16px; font-size: 1.25rem;">
            <ion-icon name="chatbubbles-outline"></ion-icon> Sorularınız İçin Yazın
          </a>
        ` : ''}
      </div>
    `;

    // Geçmiş plan değişimi dinleyicisi
    const histSelect = document.getElementById("dietPlanHistorySelect");
    if (histSelect) {
      histSelect.addEventListener("change", (e) => {
        const selectedId = parseInt(e.target.value);
        const targetPlan = allDietPlans.find(x => x.id === selectedId);
        if (targetPlan) {
          renderDietPlan(targetPlan);
        }
      });
    }
  }

  fetchProfile();
  fetchDietPlan();
  fetchAppointments();
});


window.openReviewModal = async function(appointmentId, doctorName) {
  const { value: formValues } = await Swal.fire({
    title: "Seansı Değerlendir",
    html: `
      <style>
        .star-rating-container { display: flex; justify-content: center; gap: 10px; margin-bottom: 20px; font-size: 3rem; cursor: pointer; }
        .star-rating-container span { color: #ccc; transition: color 0.2s; }
        .star-rating-container span:hover, .star-rating-container span.active { color: #f59e0b; }
        .review-textarea { width: 100%; height: 100px; padding: 10px; border: 1px solid #ddd; border-radius: 8px; font-size: 1.4rem; resize: none; box-sizing: border-box; }
      </style>
      <div style="font-size: 1.4rem; color: #666; margin-bottom: 15px;"><strong>${doctorName}</strong> ile gerçekleştirdiğiniz seansı değerlendirin:</div>
      <div class="star-rating-container" id="star-rating">
        <span data-val="1">★</span>
        <span data-val="2">★</span>
        <span data-val="3">★</span>
        <span data-val="4">★</span>
        <span data-val="5">★</span>
      </div>
      <input type="hidden" id="selected-rating" value="0">
      <textarea class="review-textarea" id="review-comment" placeholder="Seans hakkındaki yorumlarınızı buraya yazabilirsiniz (isteğe bağlı)..."></textarea>
    `,
    didOpen: () => {
      const stars = document.querySelectorAll("#star-rating span");
      const hiddenInput = document.getElementById("selected-rating");
      stars.forEach(star => {
        star.addEventListener("click", () => {
          const val = parseInt(star.getAttribute("data-val"));
          hiddenInput.value = val;
          stars.forEach(s => {
            const sVal = parseInt(s.getAttribute("data-val"));
            s.classList.toggle("active", sVal <= val);
          });
        });
      });
    },
    preConfirm: () => {
      const rating = parseInt(document.getElementById("selected-rating").value);
      const comment = document.getElementById("review-comment").value;
      if (rating === 0) {
        Swal.showValidationMessage("Lütfen en az 1 yıldız seçin!");
        return false;
      }
      return { rating, comment };
    },
    showCancelButton: true,
    confirmButtonText: "Gönder",
    cancelButtonText: "Vazgeç",
    confirmButtonColor: "#3b82f6"
  });

  if (formValues) {
    try {
      const res = await fetch("/api/user/reviews", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${localStorage.getItem("token")}`
        },
        body: JSON.stringify({
          appointmentId,
          rating: formValues.rating,
          comment: formValues.comment
        })
      });

      const data = await res.json();
      if (res.ok) {
        Swal.fire("Teşekkürler", data.message, "success").then(() => {
          location.reload();
        });
      } else {
        Swal.fire("Hata", data.error || "Geri bildirim gönderilemedi", "error");
      }
    } catch (err) {
      console.error(err);
      Swal.fire("Hata", "Bağlantı hatası oluştu", "error");
    }
  }
};
