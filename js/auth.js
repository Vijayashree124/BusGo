/* ===================================
   BusGo - Authentication & Shared API Helpers
   =================================== */

const API_BASE = window.API_BASE || 'http://localhost:8080/api';

// ===== TOAST NOTIFICATIONS =====
function showToast(message, type = 'info') {
  let container = document.getElementById('toastContainer');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toastContainer';
    container.className = 'toast-container';
    document.body.appendChild(container);
  }
  const icons = { success: '✅', error: '❌', warning: '⚠️', info: 'ℹ️' };
  const toast = document.createElement('div');
  toast.className = `toast-msg toast-${type}`;
  toast.innerHTML = `<span class="toast-icon">${icons[type] || icons.info}</span><span>${message}</span>`;
  container.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateX(120%)';
    setTimeout(() => toast.remove(), 300);
  }, 3500);
}

/* ===================================================================
   SESSION MANAGEMENT
   The backend issues a JWT on login. It must be sent as
   "Authorization: Bearer <token>" on every authenticated request -
   the original frontend never did this, so every protected endpoint
   (bookings, payments, admin actions, profile) silently failed.
   =================================================================== */
function saveSession(token, rawUser, role) {
  sessionStorage.setItem('busgo_token', token);
  sessionStorage.setItem('busgo_user', JSON.stringify(normalizeUser(rawUser)));
  sessionStorage.setItem('busgo_role', role || rawUser.role || 'USER');
}

function getSession() {
  const user = sessionStorage.getItem('busgo_user');
  return user ? JSON.parse(user) : null;
}

function getToken() {
  return sessionStorage.getItem('busgo_token');
}

function clearSession() {
  sessionStorage.removeItem('busgo_token');
  sessionStorage.removeItem('busgo_user');
  sessionStorage.removeItem('busgo_role');
}

function isLoggedIn() {
  return getSession() !== null && !!getToken();
}

function isAdmin() {
  return sessionStorage.getItem('busgo_role') === 'ADMIN';
}

function requireLogin(redirectUrl = 'login.html') {
  if (!isLoggedIn()) {
    showToast('Please login to continue', 'warning');
    setTimeout(() => window.location.href = redirectUrl, 1000);
    return false;
  }
  return true;
}

function requireAdmin(redirectUrl = 'admin-login.html') {
  if (!isAdmin()) {
    showToast('Admin access required', 'error');
    setTimeout(() => window.location.href = redirectUrl, 1000);
    return false;
  }
  return true;
}

/* ===================================================================
   NORMALIZATION HELPERS
   The backend's entity field names (id, name, phone, fromCity, toCity,
   pricePerSeat, bookingRef, status, journeyDate, totalAmount, ...) differ
   from what the original frontend markup/JS expected (busId, fullName,
   phoneNumber, source, destination, fare, bookingNumber, bookingStatus,
   travelDate, amount, ...). Rather than rename backend entity/DB fields
   (risky - repository derived-query names and JPA mappings depend on
   them), every place data comes back from the API it is normalized here
   into the shape the rest of the frontend code already expects.
   =================================================================== */
function normalizeUser(u) {
  if (!u) return null;
  return {
    userId: u.id ?? u.userId,
    fullName: u.name ?? u.fullName,
    email: u.email,
    phoneNumber: u.phone ?? u.phoneNumber,
    role: u.role,
    createdDate: u.createdAt ?? u.createdDate
  };
}

function formatClockTime(isoDateTime) {
  if (!isoDateTime) return '';
  const d = new Date(isoDateTime);
  if (isNaN(d.getTime())) return isoDateTime;
  return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
}

function computeDuration(depIso, arrIso) {
  if (!depIso || !arrIso) return '';
  const dep = new Date(depIso), arr = new Date(arrIso);
  const mins = Math.round((arr - dep) / 60000);
  if (isNaN(mins) || mins < 0) return '';
  return `${Math.floor(mins / 60)}h ${mins % 60}m`;
}

function normalizeBus(b) {
  if (!b) return null;
  return {
    busId: b.id,
    busName: b.busName,
    busNumber: b.busNumber,
    busType: b.busType,
    operatorName: b.operatorName || b.busName,
    source: b.fromCity,
    destination: b.toCity,
    departureTimeRaw: b.departureTime,
    arrivalTimeRaw: b.arrivalTime,
    departureTime: formatClockTime(b.departureTime),
    arrivalTime: formatClockTime(b.arrivalTime),
    duration: b.duration || computeDuration(b.departureTime, b.arrivalTime),
    fare: b.pricePerSeat,
    totalSeats: b.totalSeats,
    availableSeats: b.availableSeats,
    amenities: b.amenities || '',
    busImage: b.imageUrl || '',
    status: b.status
  };
}

function normalizeBooking(bk) {
  if (!bk) return null;
  const seatIds = (bk.seatIds || '').split(',').filter(Boolean);
  const passengerNames = (bk.passengerNames || '').split(',').filter(Boolean);
  return {
    bookingId: bk.id,
    bookingNumber: bk.bookingRef,
    bookingStatus: bk.status,
    amount: bk.totalAmount,
    bookingDate: bk.createdAt,
    travelDate: bk.journeyDate,
    passengerName: passengerNames.join(', '),
    seatNumber: seatIds.join(', '),
    seatIds,
    user: bk.user ? normalizeUser(bk.user) : null,
    bus: bk.bus ? normalizeBus(bk.bus) : null,
    fromCity: bk.fromCity,
    toCity: bk.toCity
  };
}

/* ===================================================================
   AUTHENTICATED FETCH HELPER
   Attaches the JWT bearer token automatically, and unwraps the
   { success, message, data } envelope every backend endpoint now returns.
   =================================================================== */
async function apiFetch(path, options = {}) {
  const headers = Object.assign({}, options.headers);
  if (options.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
  const token = getToken();
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}${path}`, Object.assign({}, options, { headers }));
  let data;
  try { data = await res.json(); } catch (e) { data = null; }

  if (!res.ok || !data) {
    const message = (data && data.message) || `Request failed (${res.status})`;
    return { success: false, message, data: null, status: res.status };
  }
  return data;
}

// ===== UPDATE NAVBAR FOR AUTH STATE =====
function updateNavbar() {
  const user = getSession();
  const loginBtn = document.getElementById('navLoginBtn');
  const signupBtn = document.getElementById('navSignupBtn');
  const userMenu = document.getElementById('navUserMenu');
  const userName = document.getElementById('navUserName');

  if (user && loginBtn && signupBtn) {
    loginBtn.style.display = 'none';
    signupBtn.style.display = 'none';
    if (userMenu) {
      userMenu.style.display = 'block';
      if (userName) userName.textContent = user.fullName || user.email;
    }
  }
}

// ===== FORM VALIDATION =====
function validateEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function validatePhone(phone) {
  return /^[6-9]\d{9}$/.test(phone);
}

function validatePassword(password) {
  if (password.length < 8) return 'Password must be at least 8 characters';
  if (!/[A-Z]/.test(password)) return 'Password must contain an uppercase letter';
  if (!/[a-z]/.test(password)) return 'Password must contain a lowercase letter';
  if (!/\d/.test(password)) return 'Password must contain a digit';
  if (!/[!@#$%^&*()_+\-=\[\]|,.?/:;<>{}]/.test(password)) return 'Password must contain a special character';
  return null;
}

function showFieldError(fieldId, message) {
  const field = document.getElementById(fieldId);
  const errorEl = document.getElementById(fieldId + 'Error');
  if (field) field.classList.add('error');
  if (errorEl) { errorEl.textContent = message; errorEl.classList.add('show'); }
}

function clearFieldError(fieldId) {
  const field = document.getElementById(fieldId);
  const errorEl = document.getElementById(fieldId + 'Error');
  if (field) field.classList.remove('error');
  if (errorEl) errorEl.classList.remove('show');
}

function clearAllErrors() {
  document.querySelectorAll('.input-custom.error').forEach(el => el.classList.remove('error'));
  document.querySelectorAll('.input-error.show').forEach(el => el.classList.remove('show'));
}

/* ===================================================================
   OTP VERIFICATION MODAL
   The backend requires email OTP verification before a new account can
   log in, but the original frontend had no UI for this step at all -
   registration would "succeed" and then login would always fail with
   "Please verify your email first". This lightweight modal (built at
   runtime, no HTML changes needed) closes that gap.
   =================================================================== */
function showOtpModal(email, onVerified) {
  let modal = document.getElementById('otpVerifyModal');
  if (modal) modal.remove();

  modal = document.createElement('div');
  modal.id = 'otpVerifyModal';
  modal.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,.55);z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px;';
  modal.innerHTML = `
    <div style="background:#fff;border-radius:16px;max-width:380px;width:100%;padding:28px;box-shadow:0 20px 60px rgba(0,0,0,.3)">
      <div style="font-size:38px;text-align:center;margin-bottom:8px">📧</div>
      <h4 style="text-align:center;font-weight:800;margin-bottom:6px">Verify your email</h4>
      <p style="text-align:center;color:#64748b;font-size:14px;margin-bottom:18px">
        We sent a 6-digit code to <strong>${email}</strong>.<br/>
        (If mail isn't configured locally, check the backend console log for the code.)
      </p>
      <input id="otpVerifyInput" maxlength="6" inputmode="numeric" placeholder="Enter OTP"
        style="width:100%;padding:12px 14px;border:1.5px solid #e2e8f0;border-radius:10px;font-size:18px;text-align:center;letter-spacing:6px;margin-bottom:14px"/>
      <button id="otpVerifyBtn" class="btn-primary-custom" style="width:100%;justify-content:center;padding:12px;margin-bottom:10px">Verify & Continue</button>
      <div style="display:flex;justify-content:space-between;font-size:13px">
        <a href="#" id="otpResendLink" style="color:var(--primary,#4f46e5);text-decoration:none">Resend code</a>
        <a href="#" id="otpCancelLink" style="color:#94a3b8;text-decoration:none">Cancel</a>
      </div>
    </div>`;
  document.body.appendChild(modal);

  document.getElementById('otpVerifyBtn').addEventListener('click', async () => {
    const otp = document.getElementById('otpVerifyInput').value.trim();
    if (!otp || otp.length !== 6) { showToast('Enter the 6-digit OTP', 'warning'); return; }
    const res = await apiFetch('/auth/verify-otp', { method: 'POST', body: JSON.stringify({ email, otp }) });
    if (res.success) {
      showToast('Email verified! You can now log in.', 'success');
      modal.remove();
      if (onVerified) onVerified();
    } else {
      showToast(res.message || 'Invalid or expired OTP', 'error');
    }
  });

  document.getElementById('otpResendLink').addEventListener('click', async (e) => {
    e.preventDefault();
    const res = await apiFetch('/auth/resend-otp', { method: 'POST', body: JSON.stringify({ email }) });
    showToast(res.success ? 'OTP resent' : (res.message || 'Failed to resend OTP'), res.success ? 'success' : 'error');
  });

  document.getElementById('otpCancelLink').addEventListener('click', (e) => {
    e.preventDefault();
    modal.remove();
  });
}

// ===== REGISTER FORM =====
async function handleRegister(e) {
  e.preventDefault();
  clearAllErrors();
  let valid = true;

  const fullName = document.getElementById('regName').value.trim();
  const email = document.getElementById('regEmail').value.trim();
  const phone = document.getElementById('regPhone').value.trim();
  const password = document.getElementById('regPassword').value;
  const confirmPassword = document.getElementById('regConfirmPassword').value;

  if (!fullName || fullName.length < 2) { showFieldError('regName', 'Full name must be at least 2 characters'); valid = false; }
  if (!validateEmail(email)) { showFieldError('regEmail', 'Please enter a valid email'); valid = false; }
  if (!validatePhone(phone)) { showFieldError('regPhone', 'Enter a valid 10-digit mobile number'); valid = false; }
  const pwError = validatePassword(password);
  if (pwError) { showFieldError('regPassword', pwError); valid = false; }
  if (password !== confirmPassword) { showFieldError('regConfirmPassword', 'Passwords do not match'); valid = false; }
  if (!document.getElementById('agreeTerms').checked) { showToast('Please agree to terms & conditions', 'warning'); valid = false; }

  if (!valid) return;

  const btn = document.getElementById('registerBtn');
  btn.disabled = true;
  btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Creating Account...';

  try {
    const res = await apiFetch('/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ name: fullName, email, phone, password })
    });
    if (res.success) {
      showToast('Account created! Please verify your email.', 'success');
      showOtpModal(email, () => {
        setTimeout(() => window.location.href = 'login.html', 600);
      });
    } else {
      showToast(res.message || 'Registration failed', 'error');
    }
  } catch (err) {
    showToast('Unable to connect to server. Please try again.', 'error');
  } finally {
    btn.disabled = false;
    btn.innerHTML = '<i class="fas fa-user-plus"></i> Create Account';
  }
}

// ===== LOGIN FORM =====
async function handleLogin(e) {
  e.preventDefault();
  clearAllErrors();
  let valid = true;

  const email = document.getElementById('loginEmail').value.trim();
  const password = document.getElementById('loginPassword').value;

  if (!validateEmail(email)) { showFieldError('loginEmail', 'Enter a valid email'); valid = false; }
  if (!password) { showFieldError('loginPassword', 'Password is required'); valid = false; }
  if (!valid) return;

  const btn = document.getElementById('loginBtn');
  btn.disabled = true;
  btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Logging in...';

  try {
    const res = await apiFetch('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password })
    });
    if (res.success) {
      const { token, user } = res.data;
      saveSession(token, user, user.role);
      showToast(`Welcome back, ${user.name}! 👋`, 'success');
      const redirect = new URLSearchParams(window.location.search).get('redirect') || 'index.html';
      setTimeout(() => window.location.href = redirect, 1000);
    } else if (/verify your email/i.test(res.message || '')) {
      showToast(res.message, 'warning');
      showOtpModal(email, () => {});
    } else {
      showToast(res.message || 'Login failed', 'error');
    }
  } catch (err) {
    showToast('Unable to connect. Please try again.', 'error');
  } finally {
    btn.disabled = false;
    btn.innerHTML = '<i class="fas fa-sign-in-alt"></i> Login';
  }
}

// ===== ADMIN LOGIN =====
async function handleAdminLogin(e) {
  e.preventDefault();
  const email = document.getElementById('adminEmail').value.trim();
  const password = document.getElementById('adminPassword').value;

  if (!email || !password) { showToast('Please enter admin credentials', 'warning'); return; }

  const btn = document.getElementById('adminLoginBtn');
  btn.disabled = true;
  btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Authenticating...';

  try {
    const res = await apiFetch('/admin/login', {
      method: 'POST',
      body: JSON.stringify({ email, password })
    });
    if (res.success) {
      const { token, user } = res.data;
      saveSession(token, user, 'ADMIN');
      showToast('Admin login successful! 🔐', 'success');
      setTimeout(() => window.location.href = 'dashboard.html', 1000);
    } else {
      showToast(res.message || 'Invalid admin credentials', 'error');
    }
  } catch (err) {
    showToast('Unable to connect. Please try again.', 'error');
  } finally {
    btn.disabled = false;
    btn.innerHTML = '<i class="fas fa-shield-alt"></i> Admin Login';
  }
}

// ===== LOGOUT =====
// JWTs are stateless - there is no server-side session to invalidate, so
// logout is purely a client-side action (clear the stored token/user).
function handleLogout() {
  clearSession();
  showToast('Logged out successfully', 'info');
  setTimeout(() => window.location.href = 'index.html', 800);
}

function handleAdminLogout() {
  clearSession();
  window.location.href = 'admin-login.html';
}

// ===== TOGGLE PASSWORD VISIBILITY =====
function togglePasswordVisibility(inputId, iconId) {
  const input = document.getElementById(inputId);
  const icon = document.getElementById(iconId);
  if (!input) return;
  if (input.type === 'password') {
    input.type = 'text';
    if (icon) { icon.classList.remove('fa-eye'); icon.classList.add('fa-eye-slash'); }
  } else {
    input.type = 'password';
    if (icon) { icon.classList.remove('fa-eye-slash'); icon.classList.add('fa-eye'); }
  }
}

// ===== INIT PAGE =====
document.addEventListener('DOMContentLoaded', () => {
  // Hide loader
  setTimeout(() => {
    const loader = document.getElementById('pageLoader');
    if (loader) { loader.classList.add('hidden'); setTimeout(() => loader.remove(), 500); }
  }, 800);

  // Navbar scroll effect
  window.addEventListener('scroll', () => {
    const navbar = document.querySelector('.busgo-navbar');
    if (navbar) navbar.classList.toggle('scrolled', window.scrollY > 50);
  });

  // Update navbar auth state
  updateNavbar();

  // Register form
  const regForm = document.getElementById('registerForm');
  if (regForm) regForm.addEventListener('submit', handleRegister);

  // Login form
  const loginForm = document.getElementById('loginForm');
  if (loginForm) loginForm.addEventListener('submit', handleLogin);

  // Admin login form
  const adminLoginForm = document.getElementById('adminLoginForm');
  if (adminLoginForm) adminLoginForm.addEventListener('submit', handleAdminLogin);

  // Logout buttons
  document.querySelectorAll('[data-action="logout"]').forEach(btn => btn.addEventListener('click', handleLogout));
  document.querySelectorAll('[data-action="admin-logout"]').forEach(btn => btn.addEventListener('click', handleAdminLogout));
});
