/* ===================================
   BusGo - Admin Dashboard JS
   =================================== */

// ===== ADMIN AUTH CHECK =====
function checkAdminAuth() {
  const role = sessionStorage.getItem('busgo_role');
  if (role !== 'ADMIN') {
    window.location.href = 'admin-login.html';
    return false;
  }
  const user = JSON.parse(sessionStorage.getItem('busgo_user') || 'null');
  if (user) {
    document.getElementById('adminNameDisplay') && (document.getElementById('adminNameDisplay').textContent = user.fullName || 'Admin');
    document.getElementById('adminEmailDisplay') && (document.getElementById('adminEmailDisplay').textContent = user.email || '');
    document.getElementById('adminInitial') && (document.getElementById('adminInitial').textContent = (user.fullName || 'A').charAt(0).toUpperCase());
  }
  return true;
}

// ===== LOAD DASHBOARD STATS =====
async function loadDashboardStats() {
  try {
    const res = await apiFetch('/admin/dashboard');
    if (res.success && res.data) {
      const stats = res.data;
      animateNumber('statUsers', stats.totalUsers || 0);
      animateNumber('statBuses', stats.totalBuses || 0);
      animateNumber('statRoutes', stats.totalRoutes || 0);
      animateNumber('statBookings', stats.totalBookings || 0);
      animateRevenue('statRevenue', stats.totalRevenue || 0);
      animateNumber('statOffers', stats.activeOffers || 0);
    }
  } catch (err) {
    console.error('Failed to load dashboard stats:', err);
  }
}

function animateNumber(elementId, target) {
  const el = document.getElementById(elementId);
  if (!el) return;
  let current = 0;
  const steps = 50;
  const increment = target / steps;
  const timer = setInterval(() => {
    current += increment;
    if (current >= target) { el.textContent = target.toLocaleString('en-IN'); clearInterval(timer); }
    else { el.textContent = Math.floor(current).toLocaleString('en-IN'); }
  }, 24);
}

function animateRevenue(elementId, target) {
  const el = document.getElementById(elementId);
  if (!el) return;
  let current = 0;
  const steps = 50;
  const increment = target / steps;
  const timer = setInterval(() => {
    current += increment;
    if (current >= target) { el.textContent = '₹' + parseFloat(target).toLocaleString('en-IN', { minimumFractionDigits: 0 }); clearInterval(timer); }
    else { el.textContent = '₹' + Math.floor(current).toLocaleString('en-IN'); }
  }, 24);
}

// ===== LOAD USERS TABLE =====
async function loadUsersTable() {
  const tableBody = document.getElementById('usersTableBody');
  if (!tableBody) return;
  tableBody.innerHTML = '<tr><td colspan="6" class="text-center py-4"><div class="spinner-border spinner-border-sm text-primary"></div></td></tr>';

  try {
    const res = await apiFetch('/admin/users');
    if (res.success && res.data) {
      const users = res.data.map(normalizeUser).filter(u => u.role !== 'ADMIN');
      if (users.length === 0) {
        tableBody.innerHTML = '<tr><td colspan="6" class="text-center text-muted py-4">No users found</td></tr>';
        return;
      }
      tableBody.innerHTML = users.map((user, idx) => `
        <tr>
          <td>${idx + 1}</td>
          <td><div style="font-weight:600">${user.fullName}</div></td>
          <td>${user.email}</td>
          <td>${user.phoneNumber || '-'}</td>
          <td>${user.createdDate ? new Date(user.createdDate).toLocaleDateString('en-IN') : '-'}</td>
          <td>
            <div class="action-btns">
              <button class="action-btn delete" onclick="deleteUser(${user.userId})" title="Delete User">
                <i class="fas fa-trash"></i>
              </button>
            </div>
          </td>
        </tr>`).join('');
    }
  } catch (err) {
    tableBody.innerHTML = '<tr><td colspan="6" class="text-center text-danger py-4">Failed to load users</td></tr>';
  }
}

async function deleteUser(userId) {
  if (!confirm('Are you sure you want to delete this user? This action cannot be undone.')) return;
  try {
    const res = await apiFetch(`/admin/users/${userId}`, { method: 'DELETE' });
    if (res.success) { showToast('User deleted successfully', 'success'); loadUsersTable(); loadDashboardStats(); }
    else { showToast(res.message || 'Delete failed', 'error'); }
  } catch (err) { showToast('Failed to delete user', 'error'); }
}

// ===== LOAD BUSES TABLE =====
let cachedBuses = [];

async function loadBusesTable() {
  const tableBody = document.getElementById('busesTableBody');
  if (!tableBody) return;
  tableBody.innerHTML = '<tr><td colspan="8" class="text-center py-4"><div class="spinner-border spinner-border-sm text-primary"></div></td></tr>';

  try {
    // Admin sees ALL buses (active + inactive), not just the public active list.
    const res = await apiFetch('/admin/buses');
    if (res.success && res.data) {
      cachedBuses = res.data.map(normalizeBus);
      if (cachedBuses.length === 0) {
        tableBody.innerHTML = '<tr><td colspan="8" class="text-center text-muted py-4">No buses found</td></tr>';
        return;
      }
      tableBody.innerHTML = cachedBuses.map((bus, idx) => `
        <tr>
          <td>${idx + 1}</td>
          <td><div style="font-weight:600">${bus.busName}</div><small class="text-muted">${bus.busNumber}</small></td>
          <td><span class="bus-type-badge ${getBadgeClass(bus.busType)}">${formatBusType(bus.busType)}</span></td>
          <td>${bus.source} → ${bus.destination}</td>
          <td>${bus.departureTime}</td>
          <td>${bus.availableSeats}/${bus.totalSeats}</td>
          <td>₹${bus.fare}</td>
          <td>
            <div class="action-btns">
              <button class="action-btn edit" onclick="openEditBusModal(${bus.busId})" title="Edit">
                <i class="fas fa-edit"></i>
              </button>
              <button class="action-btn delete" onclick="deleteBus(${bus.busId})" title="Delete">
                <i class="fas fa-trash"></i>
              </button>
            </div>
          </td>
        </tr>`).join('');
    }
  } catch (err) {
    tableBody.innerHTML = '<tr><td colspan="8" class="text-center text-danger py-4">Failed to load buses</td></tr>';
  }
}

// Tracks whether the Add Bus modal is currently in "edit" mode, and for which bus id.
let editingBusId = null;

async function addBus(e) {
  e.preventDefault();
  const form = document.getElementById('addBusForm');
  const formData = new FormData(form);
  const raw = Object.fromEntries(formData.entries());

  if (!editingBusId && (!raw.journeyDate || !raw.departureTime || !raw.arrivalTime)) {
    showToast('Please fill in journey date, departure and arrival time', 'warning');
    return;
  }

  let busPayload;
  if (!editingBusId) {
    // The backend's Bus entity stores full departure/arrival timestamps (a bus
    // is one scheduled trip on one date), while this form collects a date plus
    // two times. Combine them here. If arrival time is earlier than departure
    // time, assume the bus arrives the next day.
    const departureIso = `${raw.journeyDate}T${raw.departureTime}:00`;
    let arrivalDate = raw.journeyDate;
    if (raw.arrivalTime <= raw.departureTime) {
      const d = new Date(raw.journeyDate);
      d.setDate(d.getDate() + 1);
      arrivalDate = d.toISOString().split('T')[0];
    }
    const arrivalIso = `${arrivalDate}T${raw.arrivalTime}:00`;

    busPayload = {
      busName: raw.busName,
      busNumber: raw.busNumber,
      busType: raw.busType,
      operatorName: raw.operatorName,
      fromCity: raw.source,
      toCity: raw.destination,
      departureTime: departureIso,
      arrivalTime: arrivalIso,
      duration: raw.duration || null,
      totalSeats: parseInt(raw.totalSeats),
      pricePerSeat: parseFloat(raw.fare),
      imageUrl: raw.busImage || null,
      amenities: raw.amenities || null
    };
  }

  try {
    let res;
    if (editingBusId) {
      // Only mutable fields are sent for an edit (see BusService#updateBus).
      res = await apiFetch(`/admin/buses/${editingBusId}`, {
        method: 'PUT',
        body: JSON.stringify({
          busName: raw.busName,
          pricePerSeat: parseFloat(raw.fare),
          operatorName: raw.operatorName,
          amenities: raw.amenities || null,
          imageUrl: raw.busImage || null
        })
      });
    } else {
      res = await apiFetch('/admin/buses', { method: 'POST', body: JSON.stringify(busPayload) });
    }

    if (res.success) {
      showToast(editingBusId ? 'Bus updated successfully!' : 'Bus added successfully!', 'success');
      closeModal('addBusModal');
      form.reset();
      resetAddBusModalToCreateMode();
      loadBusesTable();
      loadDashboardStats();
    } else {
      showToast(res.message || 'Failed to save bus', 'error');
    }
  } catch (err) {
    showToast('Failed to save bus', 'error');
  }
}

function openEditBusModal(busId) {
  const bus = cachedBuses.find(b => b.busId === busId);
  if (!bus) { showToast('Bus not found', 'error'); return; }

  editingBusId = busId;
  const form = document.getElementById('addBusForm');
  form.busName.value = bus.busName;
  form.busNumber.value = bus.busNumber;
  form.busNumber.disabled = true;
  form.busType.value = bus.busType;
  form.busType.disabled = true;
  form.operatorName.value = bus.operatorName || '';
  form.source.value = bus.source;
  form.source.disabled = true;
  form.destination.value = bus.destination;
  form.destination.disabled = true;
  if (form.journeyDate) { form.journeyDate.value = (bus.departureTimeRaw || '').split('T')[0]; form.journeyDate.disabled = true; }
  if (form.departureTime) { form.departureTime.value = bus.departureTimeRaw ? bus.departureTimeRaw.split('T')[1]?.slice(0, 5) : ''; form.departureTime.disabled = true; }
  if (form.arrivalTime) { form.arrivalTime.value = bus.arrivalTimeRaw ? bus.arrivalTimeRaw.split('T')[1]?.slice(0, 5) : ''; form.arrivalTime.disabled = true; }
  form.duration.value = bus.duration || '';
  form.duration.disabled = true;
  form.totalSeats.value = bus.totalSeats;
  form.totalSeats.disabled = true;
  form.fare.value = bus.fare;
  form.busImage.value = bus.busImage || '';
  form.amenities.value = bus.amenities || '';

  const modalTitle = document.querySelector('#addBusModal .modal-title, #addBusModal h4, #addBusModal h5');
  if (modalTitle) modalTitle.textContent = 'Edit Bus (Price, Operator, Amenities & Image only)';
  const submitBtn = document.querySelector('#addBusForm button[type="submit"]');
  if (submitBtn) submitBtn.textContent = 'Update Bus';

  openModal('addBusModal');
}

function resetAddBusModalToCreateMode() {
  editingBusId = null;
  const form = document.getElementById('addBusForm');
  ['busNumber', 'busType', 'source', 'destination', 'journeyDate', 'departureTime', 'arrivalTime', 'duration', 'totalSeats']
    .forEach(name => { if (form[name]) form[name].disabled = false; });
  const modalTitle = document.querySelector('#addBusModal .modal-title, #addBusModal h4, #addBusModal h5');
  if (modalTitle) modalTitle.textContent = 'Add New Bus';
  const submitBtn = document.querySelector('#addBusForm button[type="submit"]');
  if (submitBtn) submitBtn.textContent = 'Add Bus';
}

async function deleteBus(busId) {
  if (!confirm('Delete this bus? This will also remove its seat map.')) return;
  try {
    const res = await apiFetch(`/admin/buses/${busId}`, { method: 'DELETE' });
    if (res.success) { showToast('Bus deleted', 'success'); loadBusesTable(); loadDashboardStats(); }
    else { showToast(res.message || 'Delete failed', 'error'); }
  } catch (err) { showToast('Failed to delete bus', 'error'); }
}

// ===== LOAD BOOKINGS TABLE =====
async function loadBookingsTable() {
  const tableBody = document.getElementById('bookingsTableBody');
  if (!tableBody) return;
  tableBody.innerHTML = '<tr><td colspan="8" class="text-center py-4"><div class="spinner-border spinner-border-sm text-primary"></div></td></tr>';

  try {
    const res = await apiFetch('/admin/bookings');
    if (res.success && res.data) {
      if (res.data.length === 0) {
        tableBody.innerHTML = '<tr><td colspan="8" class="text-center text-muted py-4">No bookings found</td></tr>';
        return;
      }
      tableBody.innerHTML = res.data.map(normalizeBooking).map((b, idx) => {
        const statusClass = { CONFIRMED: 'status-confirmed', CANCELLED: 'status-cancelled', PENDING: 'status-completed' }[b.bookingStatus] || 'status-confirmed';
        return `
          <tr>
            <td>${idx + 1}</td>
            <td style="font-weight:700;color:var(--primary)">${b.bookingNumber}</td>
            <td>${b.user?.fullName || '-'}</td>
            <td>${b.bus?.busName || '-'}</td>
            <td>${b.passengerName}</td>
            <td>${b.travelDate ? new Date(b.travelDate).toLocaleDateString('en-IN') : '-'}</td>
            <td>₹${b.amount}</td>
            <td><span class="status-badge ${statusClass}">${b.bookingStatus}</span></td>
          </tr>`;
      }).join('');
    }
  } catch (err) {
    tableBody.innerHTML = '<tr><td colspan="8" class="text-center text-danger py-4">Failed to load bookings</td></tr>';
  }
}

// ===== LOAD ROUTES TABLE =====
async function loadRoutesTable() {
  const tableBody = document.getElementById('routesTableBody');
  if (!tableBody) return;
  try {
    const res = await apiFetch('/routes');
    if (res.success && res.data) {
      tableBody.innerHTML = res.data.map((r, idx) => `
        <tr>
          <td>${idx + 1}</td>
          <td>${r.sourceCity}</td>
          <td>${r.destinationCity}</td>
          <td>${r.distance} km</td>
          <td>${r.estimatedDuration}</td>
          <td>
            <div class="action-btns">
              <button class="action-btn delete" onclick="deleteRoute(${r.routeId})"><i class="fas fa-trash"></i></button>
            </div>
          </td>
        </tr>`).join('');
    }
  } catch (err) {}
}

async function addRoute(e) {
  e.preventDefault();
  const formData = new FormData(document.getElementById('addRouteForm'));
  const routeData = {
    sourceCity: formData.get('sourceCity'),
    destinationCity: formData.get('destinationCity'),
    distance: parseFloat(formData.get('distance')),
    estimatedDuration: formData.get('estimatedDuration')
  };
  try {
    const res = await apiFetch('/routes', { method: 'POST', body: JSON.stringify(routeData) });
    if (res.success) { showToast('Route added!', 'success'); closeModal('addRouteModal'); document.getElementById('addRouteForm').reset(); loadRoutesTable(); loadDashboardStats(); }
    else { showToast(res.message || 'Failed', 'error'); }
  } catch (err) { showToast('Failed to add route', 'error'); }
}

async function deleteRoute(routeId) {
  if (!confirm('Delete this route?')) return;
  try {
    const res = await apiFetch(`/routes/${routeId}`, { method: 'DELETE' });
    if (res.success) { showToast('Route deleted', 'success'); loadRoutesTable(); loadDashboardStats(); }
  } catch (err) {}
}

// ===== LOAD OFFERS TABLE =====
async function loadOffersTable() {
  const tableBody = document.getElementById('offersTableBody');
  if (!tableBody) return;
  try {
    const res = await apiFetch('/offers/all');
    if (res.success && res.data) {
      tableBody.innerHTML = res.data.map((o, idx) => `
        <tr>
          <td>${idx + 1}</td>
          <td>${o.offerTitle}</td>
          <td><code style="background:#f1f5f9;padding:3px 8px;border-radius:6px">${o.offerCode}</code></td>
          <td><strong>${o.discountPercentage}%</strong></td>
          <td>${o.validTill ? new Date(o.validTill).toLocaleDateString('en-IN') : '-'}</td>
          <td><span class="status-badge ${o.active ? 'status-confirmed' : 'status-cancelled'}">${o.active ? 'Active' : 'Inactive'}</span></td>
          <td>
            <button class="action-btn delete" onclick="deleteOffer(${o.offerId})"><i class="fas fa-trash"></i></button>
          </td>
        </tr>`).join('');
    }
  } catch (err) {}
}

async function addOffer(e) {
  e.preventDefault();
  const formData = new FormData(document.getElementById('addOfferForm'));
  const offerData = {
    offerTitle: formData.get('offerTitle'),
    offerCode: formData.get('offerCode').toUpperCase(),
    discountPercentage: parseInt(formData.get('discountPercentage')),
    validTill: formData.get('validTill'),
    description: formData.get('description')
  };
  try {
    const res = await apiFetch('/offers', { method: 'POST', body: JSON.stringify(offerData) });
    if (res.success) { showToast('Offer added!', 'success'); closeModal('addOfferModal'); document.getElementById('addOfferForm').reset(); loadOffersTable(); loadDashboardStats(); }
    else { showToast(res.message || 'Failed', 'error'); }
  } catch (err) { showToast('Failed to add offer', 'error'); }
}

async function deleteOffer(offerId) {
  if (!confirm('Delete this offer?')) return;
  try {
    const res = await apiFetch(`/offers/${offerId}`, { method: 'DELETE' });
    if (res.success) { showToast('Offer deleted', 'success'); loadOffersTable(); loadDashboardStats(); }
  } catch (err) {}
}

// ===== LOAD CONTACTS TABLE =====
async function loadContactsTable() {
  const tableBody = document.getElementById('contactsTableBody');
  if (!tableBody) return;
  try {
    const res = await apiFetch('/contact');
    if (res.success && res.data) {
      tableBody.innerHTML = res.data.map((c, idx) => `
        <tr>
          <td>${idx + 1}</td>
          <td>${c.name}</td>
          <td>${c.email}</td>
          <td>${c.subject || '-'}</td>
          <td style="max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${c.message || ''}</td>
          <td>${c.submittedAt ? new Date(c.submittedAt).toLocaleDateString('en-IN') : '-'}</td>
          <td><span class="status-badge ${c.resolved ? 'status-confirmed' : 'status-cancelled'}">${c.resolved ? 'Resolved' : 'Pending'}</span></td>
          <td>
            <div class="action-btns">
              ${!c.resolved ? `<button class="action-btn resolve" onclick="resolveContact(${c.contactId})"><i class="fas fa-check"></i></button>` : ''}
              <button class="action-btn delete" onclick="deleteContact(${c.contactId})"><i class="fas fa-trash"></i></button>
            </div>
          </td>
        </tr>`).join('');
    }
  } catch (err) {}
}

async function resolveContact(contactId) {
  try {
    const res = await apiFetch(`/contact/${contactId}/resolve`, { method: 'PUT' });
    if (res.success) { showToast('Query resolved!', 'success'); loadContactsTable(); }
  } catch (err) {}
}

async function deleteContact(contactId) {
  if (!confirm('Delete this query?')) return;
  try {
    const res = await apiFetch(`/contact/${contactId}`, { method: 'DELETE' });
    if (res.success) { showToast('Query deleted', 'success'); loadContactsTable(); }
  } catch (err) {}
}

// ===== LOAD REVIEWS TABLE =====
async function loadReviewsTable() {
  const tableBody = document.getElementById('reviewsTableBody');
  if (!tableBody) return;
  try {
    const res = await apiFetch('/reviews');
    if (res.success && res.data) {
      tableBody.innerHTML = res.data.map((r, idx) => `
        <tr>
          <td>${idx + 1}</td>
          <td>${r.userName}</td>
          <td>${r.busName || '-'}</td>
          <td>${'⭐'.repeat(r.rating)}</td>
          <td style="max-width:200px">${r.comments || '-'}</td>
          <td>${r.reviewedAt ? new Date(r.reviewedAt).toLocaleDateString('en-IN') : '-'}</td>
          <td><button class="action-btn delete" onclick="deleteReview(${r.reviewId})"><i class="fas fa-trash"></i></button></td>
        </tr>`).join('');
    }
  } catch (err) {}
}

async function deleteReview(reviewId) {
  if (!confirm('Delete this review?')) return;
  try {
    const res = await apiFetch(`/reviews/${reviewId}`, { method: 'DELETE' });
    if (res.success) { showToast('Review deleted', 'success'); loadReviewsTable(); }
  } catch (err) {}
}

// ===== MODAL HELPERS =====
function openModal(modalId) {
  const modal = document.getElementById(modalId);
  if (modal) { modal.classList.add('show'); document.body.style.overflow = 'hidden'; }
}

function closeModal(modalId) {
  const modal = document.getElementById(modalId);
  if (modal) { modal.classList.remove('show'); document.body.style.overflow = ''; }
  if (modalId === 'addBusModal') resetAddBusModalToCreateMode();
}

document.addEventListener('click', (e) => {
  if (e.target.classList.contains('modal-overlay')) closeModal(e.target.id);
});

// ===== SIDEBAR TOGGLE =====
function toggleSidebar() {
  const sidebar = document.getElementById('adminSidebar');
  const overlay = document.getElementById('sidebarOverlay');
  if (sidebar) sidebar.classList.toggle('open');
  if (overlay) overlay.classList.toggle('show');
}

// ===== TABLE SEARCH =====
function setupTableSearch(searchId, tableBodyId) {
  const searchEl = document.getElementById(searchId);
  if (!searchEl) return;
  searchEl.addEventListener('input', () => {
    const query = searchEl.value.toLowerCase();
    const rows = document.querySelectorAll(`#${tableBodyId} tr`);
    rows.forEach(row => {
      row.style.display = row.textContent.toLowerCase().includes(query) ? '' : 'none';
    });
  });
}

// ===== SECTION NAVIGATION =====
function showSection(sectionName) {
  document.querySelectorAll('.dashboard-section').forEach(s => s.style.display = 'none');
  const section = document.getElementById(`section-${sectionName}`);
  if (section) section.style.display = 'block';

  document.querySelectorAll('.sidebar-nav-link').forEach(l => l.classList.remove('active'));
  document.querySelector(`[data-section="${sectionName}"]`)?.classList.add('active');

  const loaders = {
    'users': loadUsersTable,
    'buses': loadBusesTable,
    'bookings': loadBookingsTable,
    'routes': loadRoutesTable,
    'offers': loadOffersTable,
    'contacts': loadContactsTable,
    'reviews': loadReviewsTable,
    'dashboard': loadDashboardStats
  };
  if (loaders[sectionName]) loaders[sectionName]();

  const topbarTitle = document.getElementById('topbarTitle');
  if (topbarTitle) topbarTitle.textContent = sectionName.charAt(0).toUpperCase() + sectionName.slice(1);
}

// ===== HELPERS =====
function getBadgeClass(busType) {
  if (!busType) return 'badge-non-ac';
  const type = busType.toString().toUpperCase();
  if (type.includes('SLEEPER')) return 'badge-sleeper';
  if (type.includes('NON_AC')) return 'badge-non-ac';
  if (type.includes('AC')) return 'badge-ac';
  return 'badge-non-ac';
}

function formatBusType(busType) {
  if (!busType) return 'Standard';
  return busType.toString().replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
}

// ===== INIT DASHBOARD =====
document.addEventListener('DOMContentLoaded', () => {
  if (!document.getElementById('adminSidebar')) return;
  if (!checkAdminAuth()) return;

  loadDashboardStats();

  document.querySelectorAll('.sidebar-nav-link[data-section]').forEach(link => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      showSection(link.getAttribute('data-section'));
    });
  });

  showSection('dashboard');

  document.getElementById('sidebarToggle')?.addEventListener('click', toggleSidebar);
  document.getElementById('sidebarOverlay')?.addEventListener('click', toggleSidebar);

  setupTableSearch('usersSearch', 'usersTableBody');
  setupTableSearch('busesSearch', 'busesTableBody');
  setupTableSearch('bookingsSearch', 'bookingsTableBody');

  document.getElementById('addBusForm')?.addEventListener('submit', addBus);
  document.getElementById('addRouteForm')?.addEventListener('submit', addRoute);
  document.getElementById('addOfferForm')?.addEventListener('submit', addOffer);

  // JWTs are stateless - logout is a client-side session clear only.
  document.getElementById('adminLogoutBtn')?.addEventListener('click', () => {
    clearSession();
    window.location.href = 'admin-login.html';
  });

  const dateEl = document.getElementById('currentDate');
  if (dateEl) {
    dateEl.textContent = new Date().toLocaleDateString('en-IN', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
  }
});
