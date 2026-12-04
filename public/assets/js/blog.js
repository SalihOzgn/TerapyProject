document.addEventListener("DOMContentLoaded", async function () {
  const isSubdomain = await checkIsSubdomain();
  if (!isSubdomain) {
    window.location.replace("index.html");
    return;
  }

  const blogGrid = document.getElementById("blog-grid");
  const blogSearchInput = document.getElementById("blogSearchInput");
  const tabButtons = document.querySelectorAll(".blog-tab-btn");

  let allBlogs = [];
  let currentTab = "all";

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

  // Fetch blogs from API
  async function fetchBlogs() {
    try {
      const response = await fetch("/api/blogs");
      if (response.ok) {
        allBlogs = await response.json();
        applyFilters();
      } else {
        blogGrid.innerHTML = `
          <div style="grid-column: 1/-1; text-align: center; padding: 40px; color: #ef4444; font-size: 1.6rem;">
            Blog içerikleri yüklenirken bir sorun oluştu.
          </div>
        `;
      }
    } catch (err) {
      console.error("Fetch blogs error:", err);
      blogGrid.innerHTML = `
        <div style="grid-column: 1/-1; text-align: center; padding: 40px; color: #ef4444; font-size: 1.6rem;">
          Bağlantı hatası oluştu.
        </div>
      `;
    }
  }

  function applyFilters() {
    const searchTerm = blogSearchInput ? blogSearchInput.value.toLowerCase().trim() : "";

    const filtered = allBlogs.filter(item => {
      const isVideo = item.type === 'video' || !!item.video_url;
      const isArticle = !isVideo || item.type === 'article';

      // Tab filtresi
      if (currentTab === "video" && !isVideo) return false;
      if (currentTab === "article" && isVideo) return false;

      // Arama filtresi
      if (searchTerm) {
        const matchesTitle = item.title && item.title.toLowerCase().includes(searchTerm);
        const matchesContent = item.content && item.content.toLowerCase().includes(searchTerm);
        const matchesTags = item.tags && item.tags.toLowerCase().includes(searchTerm);
        const matchesAuthor = item.author_name && item.author_name.toLowerCase().includes(searchTerm);
        return matchesTitle || matchesContent || matchesTags || matchesAuthor;
      }

      return true;
    });

    renderBlogs(filtered);
  }

  function renderBlogs(blogs) {
    if (blogs.length === 0) {
      blogGrid.innerHTML = `
        <div style="grid-column: 1/-1; text-align: center; padding: 60px; color: #64748b; font-size: 1.6rem;">
          <i class="fa-solid fa-folder-open" style="font-size: 3rem; margin-bottom: 12px; color: #cbd5e1;"></i>
          <p data-i18n="blog_empty">Seçilen kategoride henüz yayınlanmış bir içerik bulunmuyor.</p>
        </div>
      `;
      return;
    }

    let html = "";
    blogs.forEach(item => {
      const formattedDate = new Date(item.created_at).toLocaleDateString('tr-TR', {
        day: 'numeric',
        month: 'long',
        year: 'numeric'
      });

      const coverImg = item.image_path || './assets/images/blog-card.jpg';
      const doctorImg = item.doctor_image || './assets/images/pic-1.png';
      const isVideo = item.type === 'video' || !!item.video_url;

      const typeBadge = isVideo 
        ? `<span class="blog-tag" style="background:#e0f2fe; color:#0369a1;"><i class="fa-solid fa-circle-play"></i> <span data-i18n="blog_badge_video">Video</span></span>` 
        : `<span class="blog-tag" style="background:#e6fffa; color:#0d9488;"><i class="fa-solid fa-file-lines"></i> <span data-i18n="blog_badge_article">Makale</span></span>`;

      html += `
        <article class="blog-card">
          <div class="blog-card-media">
            <img src="${coverImg}" alt="${item.title}" onerror="this.src='./assets/images/blog-card.jpg'">
            ${isVideo ? `
              <div class="video-play-overlay" onclick="openBlogModal(${item.id})">
                <i class="fa-solid fa-circle-play play-btn-icon"></i>
              </div>
            ` : ''}
          </div>

          <div class="blog-card-body">
            <div style="display: flex; gap: 6px; align-items: center; margin-bottom: 10px;">
              ${typeBadge}
              ${item.tags ? `<span class="blog-tag" style="background:#f1f5f9; color:#475569;">${item.tags}</span>` : ''}
            </div>
            
            <h3 class="blog-card-title">${item.title}</h3>
            <p class="blog-card-excerpt">${item.content.length > 130 ? item.content.substring(0, 130) + '...' : item.content}</p>

            <div class="blog-card-footer">
              <div class="blog-author">
                <img src="${doctorImg}" alt="${item.author_name || 'Doktor'}" class="author-img" onerror="this.src='./assets/images/pic-1.png'">
                <div class="author-info">
                  <span class="author-name">${item.author_name || 'Uzman Terapist'}</span>
                  <span class="blog-date">${formattedDate}</span>
                </div>
              </div>

              <button class="read-more-btn" onclick="openBlogModal(${item.id})">
                ${isVideo ? '<i class="fa-solid fa-play"></i> <span data-i18n="blog_watch">İzle</span>' : '<i class="fa-solid fa-book-open"></i> <span data-i18n="blog_read">Oku</span>'}
              </button>
            </div>
          </div>
        </article>
      `;
    });

    blogGrid.innerHTML = html;

    // Apply translations to dynamically added elements
    if (typeof window.applyTranslations === 'function') {
      window.applyTranslations();
    }
  }

  // Tab tıklama olayları
  tabButtons.forEach(btn => {
    btn.addEventListener("click", () => {
      tabButtons.forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      currentTab = btn.getAttribute("data-type") || "all";
      applyFilters();
    });
  });

  // Search filter
  if (blogSearchInput) {
    blogSearchInput.addEventListener("input", () => {
      applyFilters();
    });
  }

  // Open Blog & Video Modal
  window.openBlogModal = function(id) {
    const item = allBlogs.find(b => b.id === id);
    if (!item) return;

    const formattedDate = new Date(item.created_at).toLocaleDateString('tr-TR', {
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    });

    let videoHtml = "";
    if (item.video_url) {
      const isDirectVideo = item.video_url.includes('/uploads/') || /\.(mp4|webm|ogg|mov|avi|mkv)$/i.test(item.video_url);
      if (isDirectVideo) {
        videoHtml = `
          <div style="width: 100%; background: #000; border-radius: 12px; margin-bottom: 20px; overflow: hidden; box-shadow: 0 4px 15px rgba(0,0,0,0.2);">
            <video controls width="100%" style="max-height: 420px; display: block; outline: none;" src="${item.video_url}"></video>
          </div>
        `;
      } else {
        videoHtml = `
          <div style="position: relative; padding-bottom: 56.25%; height: 0; overflow: hidden; max-width: 100%; background: #000; border-radius: 12px; margin-bottom: 20px; box-shadow: 0 4px 15px rgba(0,0,0,0.2);">
            <iframe src="${item.video_url}" style="position: absolute; top: 0; left: 0; width: 100%; height: 100%; border:0;" allowfullscreen allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"></iframe>
          </div>
        `;
      }
    } else if (item.image_path) {
      videoHtml = `
        <img src="${item.image_path}" style="width: 100%; max-height: 350px; object-fit: cover; border-radius: 12px; margin-bottom: 20px;" onerror="this.style.display='none'">
      `;
    }

    Swal.fire({
      title: item.title,
      html: `
        <div style="text-align: left; font-size: 1.4rem;">
          ${videoHtml}
          <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 15px; border-bottom: 1px solid #e2e8f0; padding-bottom: 10px;">
            <div style="display: flex; align-items: center; gap: 10px;">
              <img src="${item.doctor_image || './assets/images/pic-1.png'}" style="width: 40px; height: 40px; border-radius: 50%; object-fit: cover; border: 2px solid #0284c7;" onerror="this.src='./assets/images/pic-1.png'">
              <div>
                <strong style="color: #1e293b; display: block; font-size: 1.3rem;">${item.author_name || 'Uzman Terapist'}</strong>
                <span style="color: #94a3b8; font-size: 1.1rem;">${formattedDate}</span>
              </div>
            </div>
            ${item.tags ? `<span style="background: #e0f2fe; color: #0369a1; padding: 4px 10px; border-radius: 15px; font-weight: 600; font-size: 1.1rem;">${item.tags}</span>` : ''}
          </div>
          <div style="color: #334155; line-height: 1.7; font-size: 1.4rem; white-space: pre-wrap;">${item.content}</div>
        </div>
      `,
      width: "750px",
      showCloseButton: true,
      showConfirmButton: false,
      background: "#ffffff"
    });
  };

  fetchBlogs();
});
