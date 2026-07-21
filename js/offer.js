/* ===================================
   BusGo - Offers JS
   =================================== */

async function loadOffers() {
  const offerListEl = document.getElementById('offersList');
  if (!offerListEl) return;

  offerListEl.innerHTML = '<div class="text-center py-4"><div class="spinner-border text-primary"></div></div>';

  try {
    const res = await apiFetch('/offers');

    if (res.success && res.data && res.data.length > 0) {
      offerListEl.innerHTML = `<div class="row g-4">${res.data.map(offer => createOfferCard(offer)).join('')}</div>`;
    } else {
      offerListEl.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">🎁</div>
          <div class="empty-title">No active offers</div>
          <div class="empty-desc">Check back later for exciting deals</div>
        </div>`;
    }
  } catch (err) {
    offerListEl.innerHTML = `<div class="empty-state"><div class="empty-icon">😕</div><div class="empty-title">Failed to load offers</div></div>`;
  }
}

function createOfferCard(offer) {
  const expiry = offer.validTill ? new Date(offer.validTill).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }) : 'N/A';
  return `
    <div class="col-lg-4 col-md-6">
      <div class="offer-card">
        <div class="offer-header">
          <div class="offer-code">${offer.offerCode}</div>
          <div class="offer-discount">${offer.discountPercentage}% OFF</div>
        </div>
        <div class="offer-body">
          <div class="offer-title">${offer.offerTitle}</div>
          <div class="offer-validity"><i class="fas fa-calendar-alt me-1 text-primary"></i>Valid till ${expiry}</div>
          ${offer.description ? `<p class="mt-2 text-muted" style="font-size:13px">${offer.description}</p>` : ''}
          <button class="btn-outline-custom w-100 mt-3" onclick="copyCode('${offer.offerCode}')" style="padding:10px;font-size:13px">
            <i class="fas fa-copy"></i> Copy Code
          </button>
        </div>
      </div>
    </div>`;
}

function copyCode(code) {
  navigator.clipboard.writeText(code).then(() => showToast(`Code "${code}" copied to clipboard!`, 'success'));
}

document.addEventListener('DOMContentLoaded', () => {
  if (document.getElementById('offersList')) loadOffers();
});


/* ===================================
   BusGo - Reviews JS
   =================================== */

let selectedRating = 0;

async function loadReviews() {
  const reviewListEl = document.getElementById('reviewsList');
  if (!reviewListEl) return;

  try {
    const res = await apiFetch('/reviews');

    if (res.success && res.data && res.data.length > 0) {
      reviewListEl.innerHTML = `<div class="row g-4">${res.data.map(r => createReviewCard(r)).join('')}</div>`;
    } else {
      reviewListEl.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">⭐</div>
          <div class="empty-title">No reviews yet</div>
          <div class="empty-desc">Be the first to share your experience!</div>
        </div>`;
    }
  } catch (err) {
    reviewListEl.innerHTML = `<div class="text-center text-muted py-4">Failed to load reviews</div>`;
  }
}

function createReviewCard(review) {
  const stars = '⭐'.repeat(review.rating) + '☆'.repeat(5 - review.rating);
  const date = review.reviewedAt ? new Date(review.reviewedAt).toLocaleDateString('en-IN') : '';
  const initial = (review.userName || 'A').charAt(0).toUpperCase();
  return `
    <div class="col-lg-4 col-md-6">
      <div class="testimonial-card">
        <div class="stars">${stars}</div>
        <p class="testimonial-text">"${review.comments || 'Great experience!'}"</p>
        <div class="testimonial-author">
          <div class="author-avatar">${initial}</div>
          <div>
            <div class="author-name">${review.userName}</div>
            <div class="author-trip"><i class="fas fa-bus me-1"></i>${review.busName || ''} &bull; ${date}</div>
          </div>
        </div>
      </div>
    </div>`;
}

function setupRatingStars() {
  const stars = document.querySelectorAll('.rating-star');
  stars.forEach((star, idx) => {
    star.addEventListener('click', () => {
      selectedRating = idx + 1;
      stars.forEach((s, i) => s.classList.toggle('active', i < selectedRating));
      const ratingInput = document.getElementById('ratingValue');
      if (ratingInput) ratingInput.value = selectedRating;
    });
    star.addEventListener('mouseenter', () => {
      stars.forEach((s, i) => s.classList.toggle('active', i <= idx));
    });
    star.addEventListener('mouseleave', () => {
      stars.forEach((s, i) => s.classList.toggle('active', i < selectedRating));
    });
  });
}

async function submitReview(e) {
  e.preventDefault();
  const user = getSession();
  if (!user) { showToast('Please login to add a review', 'warning'); return; }

  const busName = document.getElementById('reviewBusName')?.value?.trim();
  const comments = document.getElementById('reviewComment')?.value?.trim();
  const rating = parseInt(document.getElementById('ratingValue')?.value || '0');

  if (!busName) { showToast('Please enter bus name', 'warning'); return; }
  if (!rating || rating < 1) { showToast('Please select a rating', 'warning'); return; }
  if (!comments) { showToast('Please write your review', 'warning'); return; }

  try {
    // Requires authentication (see SecurityConfig) to reduce spam - apiFetch
    // automatically attaches the Bearer token.
    const res = await apiFetch('/reviews', {
      method: 'POST',
      body: JSON.stringify({ userName: user.fullName, busName, rating, comments })
    });
    if (res.success) {
      showToast('Review submitted! Thank you 🌟', 'success');
      document.getElementById('reviewForm')?.reset();
      selectedRating = 0;
      document.querySelectorAll('.rating-star').forEach(s => s.classList.remove('active'));
      loadReviews();
    } else {
      showToast(res.message || 'Failed to submit review', 'error');
    }
  } catch (err) {
    showToast('Failed to submit review', 'error');
  }
}

document.addEventListener('DOMContentLoaded', () => {
  if (document.getElementById('reviewsList')) loadReviews();
  setupRatingStars();
  document.getElementById('reviewForm')?.addEventListener('submit', submitReview);
});


/* ===================================
   BusGo - Contact JS
   =================================== */

async function submitContact(e) {
  e.preventDefault();
  const name = document.getElementById('contactName')?.value?.trim();
  const email = document.getElementById('contactEmail')?.value?.trim();
  const subject = document.getElementById('contactSubject')?.value?.trim();
  const message = document.getElementById('contactMessage')?.value?.trim();

  if (!name || !email || !subject || !message) {
    showToast('Please fill in all fields', 'warning'); return;
  }

  if (!validateEmail(email)) { showToast('Please enter a valid email', 'warning'); return; }

  const btn = document.getElementById('submitContactBtn');
  if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Sending...'; }

  try {
    // Public endpoint - no login required to contact support.
    const res = await apiFetch('/contact', {
      method: 'POST',
      body: JSON.stringify({ name, email, subject, message })
    });
    if (res.success) {
      showToast('Message sent! We\'ll get back to you soon.', 'success');
      document.getElementById('contactForm')?.reset();
    } else {
      showToast(res.message || 'Failed to send message', 'error');
    }
  } catch (err) {
    showToast('Failed to send message', 'error');
  } finally {
    if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fas fa-paper-plane"></i> Send Message'; }
  }
}

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('contactForm')?.addEventListener('submit', submitContact);
});


/* ===================================
   BusGo - Theme Toggle JS
   =================================== */

function initTheme() {
  const savedTheme = localStorage.getItem('busgo_theme') || 'light';
  if (savedTheme === 'dark') {
    document.body.classList.add('dark');
    const toggle = document.getElementById('themeToggle');
    if (toggle) toggle.classList.add('dark');
  }
}

function toggleTheme() {
  document.body.classList.toggle('dark');
  const isDark = document.body.classList.contains('dark');
  localStorage.setItem('busgo_theme', isDark ? 'dark' : 'light');
  const toggle = document.getElementById('themeToggle');
  if (toggle) toggle.classList.toggle('dark', isDark);
  const icon = document.getElementById('themeIcon');
  if (icon) { icon.className = isDark ? 'fas fa-sun' : 'fas fa-moon'; }
}

document.addEventListener('DOMContentLoaded', () => {
  initTheme();
  document.getElementById('themeToggle')?.addEventListener('click', toggleTheme);
  document.getElementById('themeBtn')?.addEventListener('click', toggleTheme);
});
