document.addEventListener("DOMContentLoaded", async function () {
  const token = localStorage.getItem("token");
  if (!token) {
    Swal.fire({
      icon: "warning",
      title: "Giriş Yapılmalı",
      text: "Görüntülü seansa katılmak için lütfen giriş yapın.",
      confirmButtonText: "Giriş Yap"
    }).then(() => {
      window.location.href = "login.html";
    });
    return;
  }

  const urlParams = new URLSearchParams(window.location.search);
  const appointmentId = urlParams.get("id") || urlParams.get("appointmentId");

  if (!appointmentId) {
    Swal.fire("Hata", "Geçerli bir randevu ID bulunamadı.", "error").then(() => {
      window.location.href = "index.html";
    });
    return;
  }

  let jitsiApi = null;
  let meetingData = null;
  let timerInterval = null;
  let secondsElapsed = 0;

  // UI Elementleri
  const patientNameDisplay = document.getElementById("patientNameDisplay");
  const doctorNameDisplay = document.getElementById("doctorNameDisplay");
  const serviceNameDisplay = document.getElementById("serviceNameDisplay");
  const doctorNotes = document.getElementById("doctorNotes");
  const saveNotesBtn = document.getElementById("saveNotesBtn");
  const completeMeetingBtn = document.getElementById("completeMeetingBtn");
  const saveStatus = document.getElementById("saveStatus");
  const timerDisplay = document.getElementById("timer");
  const endCallBtn = document.getElementById("endCallBtn");
  const togglePanelBtn = document.getElementById("togglePanelBtn");
  const closePanelBtn = document.getElementById("closePanelBtn");
  const sidePanel = document.getElementById("sidePanel");
  const notesSection = document.getElementById("notesSection");
  const notesFooter = document.getElementById("notesFooter");

  // Seans Bilgilerini Sunucudan Çek
  try {
    const response = await fetch(`/api/appointments/${appointmentId}/meeting`, {
      headers: { "Authorization": `Bearer ${token}` }
    });

    if (!response.ok) {
      const err = await response.json();
      Swal.fire("Erişim Engellendi", err.error || "Bu seansa katılamazsınız.", "error").then(() => {
        window.history.back();
      });
      return;
    }

    meetingData = await response.json();
    initUI(meetingData);
    initJitsi(meetingData);

  } catch (err) {
    console.error("Meeting setup error:", err);
    Swal.fire("Hata", "Seans sunucusuna bağlanırken bir hata oluştu.", "error");
  }

  function initUI(data) {
    patientNameDisplay.textContent = data.patient_name || "Danışan";
    doctorNameDisplay.textContent = data.doctor_name || "Uzman Psikolog";
    
    if (data.is_preliminary) {
      serviceNameDisplay.innerHTML = `${data.service_name || "Ön Görüşme"} <span style="background: #10b981; color: white; padding: 2px 8px; border-radius: 12px; font-size: 0.75rem; font-weight: bold; margin-left: 6px;">Ön Görüşme (Maks. 20 Dk)</span>`;
    } else {
      serviceNameDisplay.textContent = data.service_name || "Online Görüşme";
    }

    if (data.is_doctor) {
      doctorNotes.value = data.meeting_notes || "";
      completeMeetingBtn.style.display = "inline-flex";

      // Geçmiş seans notları geçmişi varsa göster
      if (data.pastNotesHistory && data.pastNotesHistory.length > 0) {
        const historyContainer = document.createElement("div");
        historyContainer.style.marginTop = "15px";
        historyContainer.style.borderTop = "1px solid var(--border-color)";
        historyContainer.style.paddingTop = "12px";

        let historyHtml = `
          <h4 style="font-size: 0.85rem; color: var(--text-muted); text-transform: uppercase; margin-bottom: 10px;">
            <i class="fa-solid fa-history"></i> Danışanın Önceki Seans Notları (${data.pastNotesHistory.length})
          </h4>
          <div style="max-height: 200px; overflow-y: auto; display: flex; flex-direction: column; gap: 8px;">
        `;

        data.pastNotesHistory.forEach(item => {
          const itemDate = new Date(item.appointment_date).toLocaleDateString('tr-TR');
          historyHtml += `
            <div style="background: rgba(15, 23, 42, 0.6); border: 1px solid var(--border-color); padding: 10px; border-radius: 8px; font-size: 0.85rem;">
              <div style="display: flex; justify-content: space-between; color: var(--primary); font-weight: 600; margin-bottom: 4px;">
                <span>${item.service_name || 'Seans'}</span>
                <span>${itemDate}</span>
              </div>
              <div style="color: #cbd5e1; white-space: pre-wrap; font-size: 0.85rem;">${item.meeting_notes}</div>
            </div>
          `;
        });

        historyHtml += `</div>`;
        historyContainer.innerHTML = historyHtml;

        const panelBody = document.querySelector(".panel-body");
        if (panelBody) panelBody.appendChild(historyContainer);
      }
    } else {
      // Hasta görünümü: Not düzenleme gizlenir
      if (notesSection) notesSection.style.display = "none";
      if (saveNotesBtn) saveNotesBtn.style.display = "none";
      if (completeMeetingBtn) completeMeetingBtn.style.display = "none";
    }
  }

  function initJitsi(data) {
    const domain = "meet.jit.si";
    const options = {
      roomName: data.meeting_room,
      width: "100%",
      height: "100%",
      parentNode: document.getElementById("jitsi-container"),
      userInfo: {
        displayName: data.user_display_name || (data.is_doctor ? data.doctor_name : data.patient_name)
      },
      configOverwrite: {
        startWithAudioMuted: false,
        startWithVideoMuted: false,
        prejoinPageEnabled: false,
        disableDeepLinking: true,
        defaultLanguage: 'tr'
      },
      interfaceConfigOverwrite: {
        TOOLBAR_BUTTONS: [
          'microphone', 'camera', 'desktop', 'fullscreen',
          'fodeviceselection', 'hangup', 'chat', 'raisehand',
          'videoquality', 'tileview', 'settings'
        ],
        SHOW_JITSI_WATERMARK: false,
        SHOW_WATERMARK_FOR_GUESTS: false,
        MOBILE_APP_PROMO: false
      }
    };

    jitsiApi = new JitsiMeetExternalAPI(domain, options);

    jitsiApi.addEventListener("videoConferenceJoined", () => {
      startTimer();
    });

    jitsiApi.addEventListener("readyToClose", () => {
      handleExit();
    });
  }

  function startTimer() {
    if (timerInterval) clearInterval(timerInterval);
    const isPrelim = Boolean(meetingData && meetingData.is_preliminary);
    const maxSeconds = 20 * 60; // 20 dakika

    timerInterval = setInterval(() => {
      secondsElapsed++;
      const mins = String(Math.floor(secondsElapsed / 60)).padStart(2, '0');
      const secs = String(secondsElapsed % 60).padStart(2, '0');
      timerDisplay.textContent = `${mins}:${secs}`;

      if (isPrelim) {
        if (secondsElapsed === 18 * 60) {
          Swal.fire({
            toast: true,
            position: 'top-end',
            icon: 'warning',
            title: 'Ön görüşme süresinin bitmesine 2 dakika kaldı.',
            showConfirmButton: false,
            timer: 4000
          });
        } else if (secondsElapsed >= maxSeconds) {
          timerDisplay.style.color = '#ef4444';
          timerDisplay.style.fontWeight = 'bold';
        }
      }
    }, 1000);
  }

  // Seans Notlarını Kaydet
  async function saveNotes() {
    if (!meetingData || !meetingData.is_doctor) return;
    const notesText = doctorNotes.value;

    try {
      const response = await fetch(`/api/appointments/${appointmentId}/meeting/notes`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({ notes: notesText })
      });

      if (response.ok) {
        saveStatus.style.display = "inline-flex";
        setTimeout(() => {
          saveStatus.style.display = "none";
        }, 3000);
      }
    } catch (err) {
      console.error("Save notes error:", err);
    }
  }

  if (saveNotesBtn) {
    saveNotesBtn.addEventListener("click", saveNotes);
  }

  // Otomatik Not Kaydetme (Yazdıktan 2 saniye sonra)
  let autoSaveTimeout = null;
  if (doctorNotes) {
    doctorNotes.addEventListener("input", () => {
      clearTimeout(autoSaveTimeout);
      autoSaveTimeout = setTimeout(() => {
        saveNotes();
      }, 2000);
    });
  }

  // Seansı Tamamla (Doktor)
  if (completeMeetingBtn) {
    completeMeetingBtn.addEventListener("click", async () => {
      const result = await Swal.fire({
        title: "Seans Tamamlansın mı?",
        text: "Bu seansı tamamlandı olarak işaretlemek istediğinize emin misiniz?",
        icon: "question",
        showCancelButton: true,
        confirmButtonText: "Evet, Tamamla",
        cancelButtonText: "İptal",
        confirmButtonColor: "#10b981"
      });

      if (result.isConfirmed) {
        await saveNotes();

        try {
          const response = await fetch(`/api/appointments/${appointmentId}/meeting/complete`, {
            method: "POST",
            headers: {
              "Authorization": `Bearer ${token}`
            }
          });

          if (response.ok) {
            Swal.fire({
              icon: "success",
              title: "Seans Tamamlandı",
              text: "Seans başarıyla tamamlandı olarak kaydedildi.",
              timer: 2000,
              showConfirmButton: false
            }).then(() => {
              handleExit();
            });
          } else {
            Swal.fire("Hata", "İşlem gerçekleştirilemedi.", "error");
          }
        } catch (err) {
          console.error("Complete meeting error:", err);
          Swal.fire("Hata", "Sunucu hatası.", "error");
        }
      }
    });
  }

  // Çıkış ve Yönlendirme Mantığı
  function handleExit() {
    if (timerInterval) clearInterval(timerInterval);
    if (jitsiApi) jitsiApi.dispose();

    if (meetingData && meetingData.is_doctor) {
      window.location.href = "admin.html";
    } else {
      window.location.href = "profile.html";
    }
  }

  if (endCallBtn) {
    endCallBtn.addEventListener("click", async () => {
      const result = await Swal.fire({
        title: "Görüşmeden Çıkılsın mı?",
        text: "Canlı seans odasından ayrılmak üzeresiniz.",
        icon: "warning",
        showCancelButton: true,
        confirmButtonText: "Ayrıl",
        cancelButtonText: "Devam Et",
        confirmButtonColor: "#ef4444"
      });

      if (result.isConfirmed) {
        handleExit();
      }
    });
  }

  // Panel Aç / Kapat
  if (togglePanelBtn && sidePanel) {
    togglePanelBtn.addEventListener("click", () => {
      sidePanel.classList.toggle("active");
    });
  }

  if (closePanelBtn && sidePanel) {
    closePanelBtn.addEventListener("click", () => {
      sidePanel.classList.remove("active");
    });
  }
});
