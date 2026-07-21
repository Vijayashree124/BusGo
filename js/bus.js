/* ===================================
   BusGo - Bus Search & Listing JS
   =================================== */

// ===== POPULAR CITIES =====
const popularCities = [
  'Chennai', 'Mumbai', 'Delhi', 'Bangalore', 'Hyderabad',
  'Kolkata', 'Pune', 'Ahmedabad', 'Jaipur', 'Lucknow',
  'Coimbatore', 'Madurai', 'Trichy', 'Salem', 'Tirunelveli',
  'Kochi', 'Thiruvananthapuram', 'Calicut', 'Mysore', 'Hubli',
  'Nashik', 'Nagpur', 'Indore', 'Bhopal', 'Surat',
  'Visakhapatnam', 'Vijayawada', 'Tirupati', 'Guntur'
];

// ===== SEARCH SUGGESTIONS =====
function setupSearchSuggestions(inputId, suggestionsId) {
  const input = document.getElementById(inputId);
  const suggestionsEl = document.getElementById(suggestionsId);
  if (!input || !suggestionsEl) return;

  input.addEventListener('input', () => {
    const query = input.value.trim().toLowerCase();
    if (query.length < 1) { suggestionsEl.innerHTML = ''; suggestionsEl.style.display = 'none'; return; }

    const matches = popularCities.filter(c => c.toLowerCase().startsWith(query)).slice(0, 6);
    if (matches.length === 0) { suggestionsEl.style.display = 'none'; return; }

    suggestionsEl.innerHTML = matches.map(city =>
      `<div class="suggestion-item" onclick="selectCity('${inputId}', '${suggestionsId}', '${city}')">
        <i class="fas fa-map-marker-alt"></i> ${city}
      </div>`
    ).join('');
    suggestionsEl.style.display = 'block';
  });

  document.addEventListener('click', (e) => {
    if (!input.contains(e.target) && !suggestionsEl.contains(e.target)) {
      suggestionsEl.style.display = 'none';
    }
  });
}

function selectCity(inputId, suggestionsId, city) {
  const input = document.getElementById(inputId);
  const suggestions = document.getElementById(suggestionsId);
  if (input) input.value = city;
  if (suggestions) suggestions.style.display = 'none';
}

// ===== SEARCH BUSES =====
function setupHomeSearch() {
  const searchForm = document.getElementById('busSearchForm');
  if (!searchForm) return;

  const dateInput = document.getElementById('journeyDate');
  if (dateInput) {
    const today = new Date().toISOString().split('T')[0];
    dateInput.min = today;
    dateInput.value = today;
  }

  setupSearchSuggestions('fromCity', 'fromSuggestions');
  setupSearchSuggestions('toCity', 'toSuggestions');

  const swapBtn = document.getElementById('swapCitiesBtn');
  if (swapBtn) {
    swapBtn.addEventListener('click', () => {
      const from = document.getElementById('fromCity');
      const to = document.getElementById('toCity');
      if (from && to) {
        const temp = from.value;
        from.value = to.value;
        to.value = temp;
        swapBtn.style.transform = 'rotate(180deg)';
        setTimeout(() => swapBtn.style.transform = '', 300);
      }
    });
  }

  searchForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const from = document.getElementById('fromCity').value.trim();
    const to = document.getElementById('toCity').value.trim();
    const date = document.getElementById('journeyDate').value;

    if (!from) { showToast('Please enter departure city', 'warning'); return; }
    if (!to) { showToast('Please enter destination city', 'warning'); return; }
    if (from.toLowerCase() === to.toLowerCase()) { showToast('From and To cities cannot be same', 'warning'); return; }
    if (!date) { showToast('Please select a travel date', 'warning'); return; }

    const params = new URLSearchParams({ source: from, destination: to, date });
    window.location.href = `buses.html?${params}`;
  });
}

// ===== LOAD BUSES PAGE =====
let allBuses = [];
let filteredBuses = [];
let currentPage = 1;
const BUSES_PER_PAGE = 8;

async function loadBusesPage() {
  const params = new URLSearchParams(window.location.search);
  const source = params.get('source') || '';
  const destination = params.get('destination') || '';
  const date = params.get('date') || '';

  if (source && destination) {
    const headerEl = document.getElementById('searchHeader');
    const dateEl = document.getElementById('searchDate');
    if (headerEl) headerEl.textContent = `${source} → ${destination}`;
    if (dateEl) dateEl.textContent = date ? new Date(date).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : '';
  }

  if (document.getElementById('fromCity')) document.getElementById('fromCity').value = source;
  if (document.getElementById('toCity')) document.getElementById('toCity').value = destination;
  if (document.getElementById('journeyDate')) document.getElementById('journeyDate').value = date;

  await fetchBuses(source, destination, date);
  setupFilters();

  const busType = params.get('busType');
  if (busType) {
    const checkbox = document.querySelector(`.filter-type[value="${busType}"]`);
    if (checkbox) { checkbox.checked = true; applyFilters(); }
  }
}

async function fetchBuses(source, destination, date) {
  const busListEl = document.getElementById('busList');
  if (!busListEl) return;

  busListEl.innerHTML = `
    <div class="text-center py-5">
      <div class="spinner-border text-primary" role="status"></div>
      <p class="mt-3 text-muted">Searching buses...</p>
    </div>`;

  try {
    let res;
    if (source && destination && date) {
      // Backend expects from/to/date query params (see BusController#searchBuses)
      const qs = new URLSearchParams({ from: source, to: destination, date });
      res = await apiFetch(`/buses/search?${qs}`);
    } else {
      res = await apiFetch('/buses');
    }

    if (res.success && Array.isArray(res.data)) {
      allBuses = res.data.map(normalizeBus);
      filteredBuses = [...allBuses];
      renderBuses();
      updateResultCount();
    } else {
      showNoBuses();
    }
  } catch (err) {
    busListEl.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">😕</div>
        <div class="empty-title">Unable to load buses</div>
        <div class="empty-desc">Please check your connection and try again</div>
      </div>`;
  }
}

function renderBuses() {
  const busListEl = document.getElementById('busList');
  if (!busListEl) return;

  const startIdx = (currentPage - 1) * BUSES_PER_PAGE;
  const endIdx = startIdx + BUSES_PER_PAGE;
  const pageBuses = filteredBuses.slice(startIdx, endIdx);

  if (pageBuses.length === 0) { showNoBuses(); return; }

  busListEl.innerHTML = pageBuses.map(bus => createBusCard(bus)).join('');
  renderPagination();
}

function createBusCard(bus) {
  const badgeClass = getBadgeClass(bus.busType);
  const busTypeName = formatBusType(bus.busType);
  const amenitiesArr = bus.amenities ? bus.amenities.split(',').map(a => a.trim()).filter(Boolean) : [];
  const amenitiesHtml = amenitiesArr.slice(0, 5).map(a =>
    `<span class="amenity-tag"><i class="fas fa-check-circle"></i> ${a}</span>`
  ).join('');

  const seatsColor = bus.availableSeats > 10 ? 'var(--success)' : bus.availableSeats > 0 ? 'var(--warning)' : 'var(--danger)';

  return `
    <div class="bus-card" data-bus-id="${bus.busId}">
      <div class="bus-card-header">
        <div class="bus-name-type">
          <div class="bus-name">${bus.busName}</div>
          <div class="mt-1">
            <span class="bus-type-badge ${badgeClass}">${busTypeName}</span>
            <span class="ms-2 text-muted" style="font-size:13px">${bus.operatorName}</span>
          </div>
        </div>
        <div class="bus-fare">
          <div class="price">₹${bus.fare}</div>
          <div class="per-seat">per seat</div>
        </div>
      </div>

      <div class="bus-journey">
        <div class="journey-point">
          <div class="journey-time">${bus.departureTime || 'N/A'}</div>
          <div class="journey-city">${bus.source}</div>
        </div>
        <div class="journey-line">
          <div class="journey-duration">${bus.duration || ''}</div>
          <div class="journey-track"></div>
          <div class="journey-duration">${busTypeName}</div>
        </div>
        <div class="journey-point" style="text-align:right">
          <div class="journey-time">${bus.arrivalTime || 'N/A'}</div>
          <div class="journey-city">${bus.destination}</div>
        </div>
      </div>

      ${amenitiesHtml ? `<div class="bus-amenities">${amenitiesHtml}</div>` : ''}

      <div class="bus-card-footer">
        <div class="seats-info">
          <i class="fas fa-chair me-1"></i>
          <span class="seats-count" style="color:${seatsColor}">${bus.availableSeats}</span>
          seats available
        </div>
        <div style="display:flex; gap:10px">
          <button class="btn-outline-custom" onclick="viewBusDetails(${bus.busId})" style="padding:8px 16px; font-size:13px">
            <i class="fas fa-info-circle"></i> Details
          </button>
          <button class="btn-primary-custom" onclick="bookBus(${bus.busId})"
            style="padding:8px 16px; font-size:13px" ${bus.availableSeats === 0 ? 'disabled' : ''}>
            <i class="fas fa-ticket-alt"></i> ${bus.availableSeats === 0 ? 'Sold Out' : 'Book Now'}
          </button>
        </div>
      </div>
    </div>`;
}

function getBadgeClass(busType) {
  if (!busType) return 'badge-non-ac';
  const type = busType.toString().toUpperCase();
  if (type.includes('VOLVO')) return 'badge-volvo';
  if (type.includes('SLEEPER')) return 'badge-sleeper';
  if (type.includes('NON_AC') || type.includes('NON-AC')) return 'badge-non-ac';
  if (type.includes('AC')) return 'badge-ac';
  return 'badge-non-ac';
}

function formatBusType(busType) {
  if (!busType) return 'Standard';
  return busType.toString().replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
}

function showNoBuses() {
  const busListEl = document.getElementById('busList');
  if (!busListEl) return;
  busListEl.innerHTML = `
    <div class="empty-state">
      <div class="empty-icon">🚌</div>
      <div class="empty-title">No buses found</div>
      <div class="empty-desc">Try different cities or travel dates</div>
      <button class="btn-primary-custom" onclick="window.location.href='buses.html'">
        <i class="fas fa-search"></i> Search Again
      </button>
    </div>`;
  const paginationEl = document.getElementById('pagination');
  if (paginationEl) paginationEl.innerHTML = '';
}

function updateResultCount() {
  const countEl = document.getElementById('resultCount');
  if (countEl) countEl.textContent = `${filteredBuses.length} buses found`;
}

function renderPagination() {
  const paginationEl = document.getElementById('pagination');
  if (!paginationEl) return;
  const totalPages = Math.ceil(filteredBuses.length / BUSES_PER_PAGE);
  if (totalPages <= 1) { paginationEl.innerHTML = ''; return; }

  let html = '<div class="pagination-custom">';
  if (currentPage > 1) html += `<button class="page-btn" onclick="goToPage(${currentPage - 1})"><i class="fas fa-chevron-left"></i></button>`;
  for (let i = 1; i <= totalPages; i++) {
    html += `<button class="page-btn ${i === currentPage ? 'active' : ''}" onclick="goToPage(${i})">${i}</button>`;
  }
  if (currentPage < totalPages) html += `<button class="page-btn" onclick="goToPage(${currentPage + 1})"><i class="fas fa-chevron-right"></i></button>`;
  html += '</div>';
  paginationEl.innerHTML = html;
}

function goToPage(page) {
  currentPage = page;
  renderBuses();
  document.getElementById('busList')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ===== FILTERS =====
function setupFilters() {
  const applyBtn = document.getElementById('applyFiltersBtn');
  const clearBtn = document.getElementById('clearFiltersBtn');
  if (applyBtn) applyBtn.addEventListener('click', applyFilters);
  if (clearBtn) clearBtn.addEventListener('click', clearFilters);

  const sortSelect = document.getElementById('sortSelect');
  if (sortSelect) sortSelect.addEventListener('change', applyFilters);
}

function applyFilters() {
  const selectedTypes = Array.from(document.querySelectorAll('.filter-type:checked')).map(cb => cb.value);
  const minFare = parseFloat(document.getElementById('minFare')?.value || '0') || 0;
  const maxFare = parseFloat(document.getElementById('maxFare')?.value || '99999') || 99999;
  const sortValue = document.getElementById('sortSelect')?.value || 'fare-asc';

  filteredBuses = allBuses.filter(bus => {
    const typeMatch = selectedTypes.length === 0 || selectedTypes.some(t => bus.busType && bus.busType.includes(t));
    const fareMatch = bus.fare >= minFare && bus.fare <= maxFare;
    return typeMatch && fareMatch;
  });

  filteredBuses.sort((a, b) => {
    switch (sortValue) {
      case 'fare-asc': return a.fare - b.fare;
      case 'fare-desc': return b.fare - a.fare;
      case 'departure-asc': return (a.departureTimeRaw || '').localeCompare(b.departureTimeRaw || '');
      case 'departure-desc': return (b.departureTimeRaw || '').localeCompare(a.departureTimeRaw || '');
      case 'seats-desc': return b.availableSeats - a.availableSeats;
      default: return 0;
    }
  });

  currentPage = 1;
  renderBuses();
  updateResultCount();
}

function clearFilters() {
  document.querySelectorAll('.filter-type').forEach(cb => cb.checked = false);
  const minFareEl = document.getElementById('minFare');
  const maxFareEl = document.getElementById('maxFare');
  if (minFareEl) minFareEl.value = '';
  if (maxFareEl) maxFareEl.value = '';
  const sortEl = document.getElementById('sortSelect');
  if (sortEl) sortEl.value = 'fare-asc';
  filteredBuses = [...allBuses];
  currentPage = 1;
  renderBuses();
  updateResultCount();
}

// ===== NAVIGATION =====
function viewBusDetails(busId) {
  window.location.href = `bus-details.html?busId=${busId}`;
}

function bookBus(busId) {
  const user = getSession();
  if (!user) {
    showToast('Please login to book a ticket', 'warning');
    const params = new URLSearchParams(window.location.search);
    setTimeout(() => window.location.href = `login.html?redirect=booking.html%3FbusId%3D${busId}%26${params}`, 1000);
    return;
  }
  const params = new URLSearchParams(window.location.search);
  params.set('busId', busId);
  window.location.href = `booking.html?${params}`;
}

// ===== BUS DETAILS PAGE =====
async function loadBusDetails() {
  const params = new URLSearchParams(window.location.search);
  const busId = params.get('busId');
  if (!busId) { window.location.href = 'buses.html'; return; }

  try {
    const res = await apiFetch(`/buses/${busId}`);
    if (res.success && res.data) {
      renderBusDetails(normalizeBus(res.data));
    } else {
      showToast(res.message || 'Bus not found', 'error');
    }
  } catch (err) {
    showToast('Failed to load bus details', 'error');
  }
}

function renderBusDetails(bus) {
  const el = document.getElementById('busDetails');
  if (!el) return;
  const amenities = bus.amenities ? bus.amenities.split(',').map(a => a.trim()).filter(Boolean) : [];

  el.innerHTML = `
    <div class="row g-4">
      <div class="col-lg-8">
        <div class="bus-card">
          <div class="bus-card-header">
            <div>
              <h2 class="bus-name">${bus.busName}</h2>
              <span class="bus-type-badge ${getBadgeClass(bus.busType)}">${formatBusType(bus.busType)}</span>
              <span class="ms-2 text-muted">${bus.operatorName}</span>
            </div>
            <div class="bus-fare">
              <div class="price">₹${bus.fare}</div>
              <div class="per-seat">per seat</div>
            </div>
          </div>
          <div class="bus-journey" style="padding: 28px 24px;">
            <div class="journey-point">
              <div class="journey-time" style="font-size:26px">${bus.departureTime}</div>
              <div class="journey-city" style="font-size:16px;font-weight:700">${bus.source}</div>
            </div>
            <div class="journey-line">
              <div class="journey-duration">${bus.duration}</div>
              <div class="journey-track"></div>
            </div>
            <div class="journey-point" style="text-align:right">
              <div class="journey-time" style="font-size:26px">${bus.arrivalTime}</div>
              <div class="journey-city" style="font-size:16px;font-weight:700">${bus.destination}</div>
            </div>
          </div>
          <div style="padding:20px 24px;border-top:1px solid var(--border)">
            <h5 style="margin-bottom:16px;font-weight:700">Amenities</h5>
            <div class="bus-amenities" style="padding:0">
              ${amenities.map(a => `<span class="amenity-tag"><i class="fas fa-check-circle" style="color:var(--success)"></i> ${a}</span>`).join('') || '<span class="text-muted">No amenities listed</span>'}
            </div>
          </div>
          <div class="bus-card-footer">
            <div class="seats-info"><i class="fas fa-chair me-1"></i> <strong>${bus.availableSeats}</strong> / ${bus.totalSeats} seats available</div>
            <button class="btn-primary-custom" onclick="bookBus(${bus.busId})">
              <i class="fas fa-ticket-alt"></i> Book Now
            </button>
          </div>
        </div>
      </div>
      <div class="col-lg-4">
        <div class="booking-summary">
          <h5 class="summary-title">Bus Information</h5>
          <div class="summary-row"><span class="summary-label">Bus Number</span><span class="summary-value">${bus.busNumber}</span></div>
          <div class="summary-row"><span class="summary-label">Bus Type</span><span class="summary-value">${formatBusType(bus.busType)}</span></div>
          <div class="summary-row"><span class="summary-label">Total Seats</span><span class="summary-value">${bus.totalSeats}</span></div>
          <div class="summary-row"><span class="summary-label">Available</span><span class="summary-value" style="color:var(--success)">${bus.availableSeats}</span></div>
          <div class="summary-row summary-total">
            <span class="summary-label">Fare</span>
            <span class="summary-value">₹${bus.fare}</span>
          </div>
          <button class="btn-primary-custom w-100 mt-3" onclick="bookBus(${bus.busId})">
            <i class="fas fa-ticket-alt"></i> Book Ticket
          </button>
        </div>
      </div>
    </div>`;
}

// ===== INIT =====
document.addEventListener('DOMContentLoaded', () => {
  setupHomeSearch();
  if (document.getElementById('busList')) loadBusesPage();
  if (document.getElementById('busDetails')) loadBusDetails();
});
