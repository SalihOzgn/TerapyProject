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
              <td>${app.service_name || '-'}</td>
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

  fetchProfile();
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
