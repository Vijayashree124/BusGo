/* ===================================
   BusGo - Booking JS
   =================================== */

let selectedSeat = null;   // real Seat.id from the backend (not the display label)
let selectedSeatLabel = null;
let currentBus = null;
let currentSeats = [];
let appliedDiscount = 0;
let pendingBookingId = null;

// ===== LOAD BOOKING PAGE =====
async function loadBookingPage() {
  if (!requireLogin()) return;

  const params = new URLSearchParams(window.location.search);
  const busId = params.get('busId');
  const date = params.get('date');

  if (!busId) { window.location.href = 'buses.html'; return; }

  const dateInput = document.getElementById('travelDate');
  if (dateInput) {
    const today = new Date().toISOString().split('T')[0];
    dateInput.min = today;
    dateInput.value = date || today;
  }

  await loadBusInfo(busId);
}

async function loadBusInfo(busId) {
  try {
    const busRes = await apiFetch(`/buses/${busId}`);
    if (!busRes.success) { showToast(busRes.message || 'Failed to load bus', 'error'); return; }
    currentBus = normalizeBus(busRes.data);
    renderBusSummary(currentBus);
    await loadSeats(busId);
  } catch (err) {
    showToast('Failed to load bus information', 'error');
  }
}

function renderBusSummary(bus) {
  const el = document.getElementById('busSummary');
  if (!el) return;
  el.innerHTML = `
    <div class="d-flex justify-content-between align-items-start mb-3">
      <div>
        <h5 style="font-weight:700;margin-bottom:4px">${bus.busName}</h5>
        <span class="bus-type-badge ${getBadgeClass(bus.busType)}">${formatBusType(bus.busType)}</span>
      </div>
      <div class="text-end">
        <div style="font-size:22px;font-weight:800;color:var(--primary)">₹${bus.fare}</div>
        <small class="text-muted">per seat</small>
      </div>
    </div>
    <div class="d-flex justify-content-between text-muted" style="font-size:14px">
      <div><i class="fas fa-map-marker-alt me-1 text-primary"></i>${bus.source}</div>
      <div><i class="fas fa-arrow-right mx-2"></i></div>
      <div><i class="fas fa-map-marker me-1 text-secondary"></i>${bus.destination}</div>
    </div>
    <div class="d-flex justify-content-between mt-2" style="font-size:14px;color:var(--gray)">
      <span><i class="fas fa-clock me-1"></i>${bus.departureTime}</span>
      <span>${bus.duration}</span>
      <span><i class="fas fa-clock me-1"></i>${bus.arrivalTime}</span>
    </div>`;
}

// ===== SEAT MAP (real data from the backend, not mocked) =====
async function loadSeats(busId) {
  const seatMapEl = document.getElementById('seatMap');
  if (!seatMapEl) return;
  seatMapEl.innerHTML = `<div class="text-center py-4"><div class="spinner-border text-primary"></div></div>`;

  try {
    const res = await apiFetch(`/buses/${busId}/seats`);
    if (!res.success) { showToast(res.message || 'Failed to load seats', 'error'); return; }
    currentSeats = res.data || [];
    renderSeatMap();
  } catch (err) {
    seatMapEl.innerHTML = `<div class="text-center text-danger py-4">Failed to load seat map</div>`;
  }
}

function renderSeatMap() {
  const seatMapEl = document.getElementById('seatMap');
  if (!seatMapEl || !currentBus) return;

  const perRow = 4;
  const rows = Math.ceil(currentSeats.length / perRow);

  let html = `
    <div class="seat-legend">
      <div class="legend-item"><div class="legend-box legend-available"></div> Available</div>
      <div class="legend-item"><div class="legend-box legend-booked"></div> Booked</div>
      <div class="legend-item"><div class="legend-box legend-selected" style="background:var(--primary)"></div> Your Seat</div>
    </div>
    <div class="bus-layout">
      <div class="bus-front">🚌 Front (Driver)</div>`;

  for (let row = 0; row < rows; row++) {
    html += `<div class="seat-row">`;
    for (let col = 0; col < perRow; col++) {
      const idx = row * perRow + col;
      if (col === 2) html += `<div class="seat-gap"></div>`;
      if (idx >= currentSeats.length) { html += `<div class="seat" style="visibility:hidden"></div>`; continue; }

      const seat = currentSeats[idx];
      const isBooked = seat.status !== 'AVAILABLE';
      const isSelected = selectedSeat === seat.id;
      const cls = isBooked ? 'booked' : (isSelected ? 'selected' : 'available');
      html += `<div class="seat ${cls}" id="seat-${seat.id}"
        onclick="${isBooked ? '' : `selectSeat(${seat.id}, '${seat.seatNumber}')`}"
        title="Seat ${seat.seatNumber}">${seat.seatNumber.replace(/^S/, '')}</div>`;
    }
    html += `</div>`;
  }
  html += `</div>`;
  seatMapEl.innerHTML = html;
}

function selectSeat(seatId, seatLabel) {
  if (selectedSeat === seatId) {
    selectedSeat = null;
    selectedSeatLabel = null;
    renderSeatMap();
    updateBookingSummary(null, currentBus.fare);
    return;
  }
  selectedSeat = seatId;
  selectedSeatLabel = seatLabel;
  renderSeatMap();
  document.getElementById('selectedSeatDisplay') && (document.getElementById('selectedSeatDisplay').textContent = seatLabel);
  updateBookingSummary(seatLabel, currentBus.fare);
}

function updateBookingSummary(seat, baseFare) {
  const seatEl = document.getElementById('summarySelectedSeat');
  const fareEl = document.getElementById('summaryBaseFare');
  const discountEl = document.getElementById('summaryDiscount');
  const totalEl = document.getElementById('summaryTotal');
  const proceedBtn = document.getElementById('proceedBtn');

  if (seatEl) seatEl.textContent = seat || 'Not selected';
  if (fareEl) fareEl.textContent = `₹${baseFare}`;

  const discount = appliedDiscount;
  const discountAmount = (baseFare * discount) / 100;
  const total = baseFare - discountAmount;

  if (discountEl) discountEl.textContent = discount > 0 ? `-₹${discountAmount.toFixed(2)} (${discount}%)` : '₹0';
  if (totalEl) totalEl.textContent = `₹${total.toFixed(2)}`;
  if (proceedBtn) proceedBtn.disabled = !seat;
}

// ===== OFFER CODE =====
async function applyOfferCode() {
  const code = document.getElementById('offerCodeInput')?.value?.trim();
  if (!code) { showToast('Please enter an offer code', 'warning'); return; }

  try {
    const res = await apiFetch('/offers/validate', {
      method: 'POST',
      body: JSON.stringify({ code })
    });
    if (res.success) {
      appliedDiscount = res.data.discount;
      showToast(`Offer applied! ${appliedDiscount}% discount`, 'success');
      if (currentBus && selectedSeat) updateBookingSummary(selectedSeatLabel, currentBus.fare);
      const applyBtn = document.getElementById('applyOfferBtn');
      if (applyBtn) applyBtn.textContent = '✓ Applied';
    } else {
      showToast(res.message || 'Invalid offer code', 'error');
    }
  } catch (err) {
    showToast('Failed to validate offer', 'error');
  }
}

// ===== SUBMIT BOOKING (creates a PENDING booking, then opens the payment modal) =====
async function submitBooking() {
  if (!selectedSeat) { showToast('Please select a seat', 'warning'); return; }

  const name = document.getElementById('passengerName')?.value?.trim();
  const age = document.getElementById('passengerAge')?.value;
  const gender = document.getElementById('passengerGender')?.value;
  const date = document.getElementById('travelDate')?.value;

  if (!name) { showToast('Please enter passenger name', 'warning'); return; }
  if (!age || age < 1 || age > 120) { showToast('Please enter a valid age', 'warning'); return; }
  if (!gender) { showToast('Please select gender', 'warning'); return; }
  if (!date) { showToast('Please select travel date', 'warning'); return; }

  const btn = document.getElementById('proceedBtn');
  btn.disabled = true;
  btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Creating booking...';

  try {
    // Backend expects arrays (it supports multi-seat bookings); this UI
    // collects a single seat/passenger, so we send single-element arrays.
    const res = await apiFetch('/bookings', {
      method: 'POST',
      body: JSON.stringify({
        busId: currentBus.busId,
        seatIds: [selectedSeat],
        passengerNames: [name],
        passengerAges: [parseInt(age)],
        journeyDate: date
      })
    });

    if (res.success) {
      pendingBookingId = res.data.id;
      showToast('Seat reserved! Complete payment to confirm.', 'success');
      await openPaymentModal(res.data);
    } else {
      showToast(res.message || 'Booking failed', 'error');
    }
  } catch (err) {
    showToast('Booking failed. Please try again.', 'error');
  } finally {
    btn.disabled = false;
    btn.innerHTML = '<i class="fas fa-check-circle"></i> Confirm Booking';
  }
}

// ===== PAYMENT MODAL (send-otp + process, wired to the real payment endpoints) =====
async function openPaymentModal(booking) {
  let modal = document.getElementById('paymentModal');
  if (modal) modal.remove();

  modal = document.createElement('div');
  modal.id = 'paymentModal';
  modal.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,.55);z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px;';
  modal.innerHTML = `
    <div style="background:#fff;border-radius:16px;max-width:420px;width:100%;padding:28px;box-shadow:0 20px 60px rgba(0,0,0,.3)">
      <div style="font-size:38px;text-align:center;margin-bottom:8px">💳</div>
      <h4 style="text-align:center;font-weight:800;margin-bottom:4px">Complete Payment</h4>
      <p style="text-align:center;color:#64748b;font-size:14px;margin-bottom:18px">
        Amount due: <strong>₹${booking.totalAmount.toFixed(2)}</strong>
      </p>
      <label style="font-size:13px;font-weight:600;color:#475569">Payment Method</label>
      <select id="paymentMethodSelect" class="input-custom" style="margin-bottom:14px">
        <option value="UPI">UPI</option>
        <option value="CARD">Card</option>
        <option value="NET_BANKING">Net Banking</option>
        <option value="WALLET">Wallet</option>
      </select>
      <button id="sendPaymentOtpBtn" class="btn-outline-custom" style="width:100%;justify-content:center;padding:10px;margin-bottom:14px">
        <i class="fas fa-paper-plane"></i> Send OTP to my email
      </button>
      <div id="paymentOtpSection" style="display:none">
        <input id="paymentOtpInput" maxlength="6" inputmode="numeric" placeholder="Enter OTP"
          style="width:100%;padding:12px 14px;border:1.5px solid #e2e8f0;border-radius:10px;font-size:18px;text-align:center;letter-spacing:6px;margin-bottom:14px"/>
        <button id="confirmPaymentBtn" class="btn-primary-custom" style="width:100%;justify-content:center;padding:12px">
          <i class="fas fa-lock"></i> Pay & Confirm Booking
        </button>
      </div>
      <div style="text-align:center;margin-top:14px">
        <a href="#" id="paymentCancelLink" style="color:#94a3b8;font-size:13px;text-decoration:none">Cancel (booking stays pending)</a>
      </div>
    </div>`;
  document.body.appendChild(modal);

  document.getElementById('sendPaymentOtpBtn').addEventListener('click', async () => {
    const b = document.getElementById('sendPaymentOtpBtn');
    b.disabled = true;
    const res = await apiFetch('/payments/send-otp', { method: 'POST' });
    b.disabled = false;
    if (res.success) {
      showToast('OTP sent to your email (also logged on the server console in local dev)', 'success');
      document.getElementById('paymentOtpSection').style.display = 'block';
    } else {
      showToast(res.message || 'Failed to send payment OTP', 'error');
    }
  });

  document.getElementById('confirmPaymentBtn').addEventListener('click', async () => {
    const otp = document.getElementById('paymentOtpInput').value.trim();
    const method = document.getElementById('paymentMethodSelect').value;
    if (!otp || otp.length !== 6) { showToast('Enter the 6-digit OTP', 'warning'); return; }

    const confirmBtn = document.getElementById('confirmPaymentBtn');
    confirmBtn.disabled = true;
    confirmBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Processing...';

    const res = await apiFetch('/payments/process', {
      method: 'POST',
      body: JSON.stringify({ bookingId: pendingBookingId, paymentMethod: method, otp })
    });

    if (res.success) {
      showToast('Payment successful! Booking confirmed 🎉 (confirmation email sent)', 'success');
      modal.remove();
      setTimeout(() => window.location.href = 'bookings.html', 1500);
    } else {
      showToast(res.message || 'Payment failed', 'error');
      confirmBtn.disabled = false;
      confirmBtn.innerHTML = '<i class="fas fa-lock"></i> Pay & Confirm Booking';
    }
  });

  document.getElementById('paymentCancelLink').addEventListener('click', (e) => {
    e.preventDefault();
    modal.remove();
    showToast('Your seat is reserved but unpaid. Finish payment from My Bookings.', 'info');
    setTimeout(() => window.location.href = 'bookings.html', 1200);
  });
}

// ===== MY BOOKINGS PAGE =====
async function loadMyBookings() {
  if (!requireLogin()) return;

  const bookingsEl = document.getElementById('bookingsList');
  if (!bookingsEl) return;

  bookingsEl.innerHTML = `<div class="text-center py-5"><div class="spinner-border text-primary"></div><p class="mt-3">Loading bookings...</p></div>`;

  try {
    const res = await apiFetch('/bookings/my');
    if (res.success && res.data && res.data.length > 0) {
      bookingsEl.innerHTML = res.data.map(b => createBookingCard(normalizeBooking(b))).join('');
    } else {
      bookingsEl.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">🎫</div>
          <div class="empty-title">No bookings yet</div>
          <div class="empty-desc">Your travel history will appear here</div>
          <a href="buses.html" class="btn-primary-custom"><i class="fas fa-search"></i> Search Buses</a>
        </div>`;
    }
  } catch (err) {
    bookingsEl.innerHTML = `<div class="empty-state"><div class="empty-icon">😕</div><div class="empty-title">Failed to load bookings</div></div>`;
  }
}

function createBookingCard(booking) {
  const statusClass = { CONFIRMED: 'status-confirmed', CANCELLED: 'status-cancelled', PENDING: 'status-completed' }[booking.bookingStatus] || 'status-confirmed';
  const canCancel = booking.bookingStatus !== 'CANCELLED';
  const bus = booking.bus || {};

  return `
    <div class="bus-card mb-3">
      <div class="bus-card-header">
        <div>
          <div style="font-size:11px;color:var(--gray);text-transform:uppercase;letter-spacing:1px;margin-bottom:4px">Booking Reference</div>
          <div style="font-size:18px;font-weight:800;font-family:'Poppins',sans-serif;color:var(--primary)">${booking.bookingNumber}</div>
          <span class="status-badge ${statusClass}">${booking.bookingStatus}</span>
        </div>
        <div style="text-align:right">
          <div style="font-size:22px;font-weight:800;color:var(--dark)">₹${booking.amount}</div>
          <div style="font-size:12px;color:var(--gray)">${booking.bookingDate ? new Date(booking.bookingDate).toLocaleDateString('en-IN') : ''}</div>
        </div>
      </div>
      <div class="bus-journey">
        <div class="journey-point">
          <div class="journey-time">${bus.departureTime || ''}</div>
          <div class="journey-city">${booking.fromCity || bus.source || ''}</div>
        </div>
        <div class="journey-line">
          <div class="journey-duration">${bus.duration || ''}</div>
          <div class="journey-track"></div>
        </div>
        <div class="journey-point" style="text-align:right">
          <div class="journey-time">${bus.arrivalTime || ''}</div>
          <div class="journey-city">${booking.toCity || bus.destination || ''}</div>
        </div>
      </div>
      <div style="padding:12px 20px;border-top:1px solid var(--border);background:var(--lighter);display:flex;gap:20px;flex-wrap:wrap;font-size:13px;color:var(--gray)">
        <span><i class="fas fa-user me-1 text-primary"></i>${booking.passengerName}</span>
        <span><i class="fas fa-chair me-1 text-primary"></i>Seat ${booking.seatNumber}</span>
        <span><i class="fas fa-calendar me-1 text-primary"></i>${booking.travelDate ? new Date(booking.travelDate).toLocaleDateString('en-IN') : ''}</span>
        <span><i class="fas fa-bus me-1 text-primary"></i>${bus.busName || ''}</span>
      </div>
      <div class="bus-card-footer">
        <div></div>
        <div style="display:flex;gap:8px">
          <button class="btn-outline-custom" style="padding:8px 16px;font-size:13px"
            onclick="downloadTicket(${booking.bookingId})">
            <i class="fas fa-download"></i> Download Ticket
          </button>
          ${canCancel ? `<button class="btn-danger-custom" onclick="cancelBooking(${booking.bookingId})">
            <i class="fas fa-times"></i> Cancel
          </button>` : ''}
        </div>
      </div>
    </div>`;
}

async function cancelBooking(bookingId) {
  if (!confirm('Are you sure you want to cancel this booking?')) return;
  try {
    const res = await apiFetch(`/bookings/${bookingId}/cancel`, { method: 'PUT' });
    if (res.success) {
      showToast('Booking cancelled. A cancellation email has been sent.', 'success');
      loadMyBookings();
    } else {
      showToast(res.message || 'Cancellation failed', 'error');
    }
  } catch (err) {
    showToast('Failed to cancel booking', 'error');
  }
}

// ===== TICKET DOWNLOAD =====
// NOTE: the backend has no PDF generation endpoint, so this renders a clean
// printable ticket in a new tab; the user can use the browser's "Print >
// Save as PDF" to download it. This keeps the feature working without adding
// a PDF-generation dependency to the backend.
async function downloadTicket(bookingId) {
  try {
    const res = await apiFetch('/bookings/my');
    if (!res.success) { showToast('Failed to load ticket', 'error'); return; }
    const raw = (res.data || []).find(b => b.id === bookingId);
    if (!raw) { showToast('Booking not found', 'error'); return; }
    const b = normalizeBooking(raw);
    const bus = b.bus || {};

    const win = window.open('', '_blank');
    win.document.write(`
      <html><head><title>BusGo Ticket - ${b.bookingNumber}</title>
      <style>
        body{font-family:Arial,sans-serif;padding:32px;color:#1e293b}
        .ticket{max-width:560px;margin:0 auto;border:2px dashed #4f46e5;border-radius:12px;padding:24px}
        h1{color:#4f46e5;font-size:22px;margin-bottom:4px}
        .row{display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid #f1f5f9;font-size:14px}
        .label{color:#64748b}
        .status{display:inline-block;padding:4px 10px;border-radius:999px;background:#dcfce7;color:#166534;font-weight:600;font-size:12px}
      </style></head>
      <body onload="window.print()">
        <div class="ticket">
          <h1>🚌 BusGo E-Ticket</h1>
          <p class="status">${b.bookingStatus}</p>
          <div class="row"><span class="label">Booking Ref</span><strong>${b.bookingNumber}</strong></div>
          <div class="row"><span class="label">Bus</span><strong>${bus.busName || ''} (${bus.busNumber || ''})</strong></div>
          <div class="row"><span class="label">Route</span><strong>${b.fromCity} → ${b.toCity}</strong></div>
          <div class="row"><span class="label">Journey Date</span><strong>${b.travelDate ? new Date(b.travelDate).toLocaleDateString('en-IN') : ''}</strong></div>
          <div class="row"><span class="label">Departure</span><strong>${bus.departureTime || ''}</strong></div>
          <div class="row"><span class="label">Passenger</span><strong>${b.passengerName}</strong></div>
          <div class="row"><span class="label">Seat</span><strong>${b.seatNumber}</strong></div>
          <div class="row"><span class="label">Amount Paid</span><strong>₹${b.amount}</strong></div>
          <p style="margin-top:20px;font-size:12px;color:#94a3b8">Please carry a valid photo ID during travel. Have a safe journey!</p>
        </div>
      </body></html>`);
    win.document.close();
  } catch (err) {
    showToast('Failed to generate ticket', 'error');
  }
}

// ===== HELPER FUNCTIONS (shared with bus.js) =====
function getBadgeClass(busType) {
  if (!busType) return 'badge-non-ac';
  const type = busType.toString().toUpperCase();
  if (type.includes('VOLVO')) return 'badge-volvo';
  if (type.includes('SLEEPER')) return 'badge-sleeper';
  if (type.includes('NON_AC')) return 'badge-non-ac';
  if (type.includes('AC')) return 'badge-ac';
  return 'badge-non-ac';
}

function formatBusType(busType) {
  if (!busType) return 'Standard';
  return busType.toString().replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
}

// ===== INIT =====
document.addEventListener('DOMContentLoaded', () => {
  if (document.getElementById('seatMap')) loadBookingPage();
  if (document.getElementById('bookingsList')) loadMyBookings();

  const applyOfferBtn = document.getElementById('applyOfferBtn');
  if (applyOfferBtn) applyOfferBtn.addEventListener('click', applyOfferCode);

  const proceedBtn = document.getElementById('proceedBtn');
  if (proceedBtn) proceedBtn.addEventListener('click', submitBooking);

  const dateInput = document.getElementById('travelDate');
  if (dateInput) {
    dateInput.addEventListener('change', () => { if (currentBus) loadSeats(currentBus.busId); });
  }
});
