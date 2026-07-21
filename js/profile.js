/* ===================================
   BusGo - Profile JS
   =================================== */

async function loadProfile() {
  if (!requireLogin()) return;
  const user = getSession();
  if (!user) return;

  const nameEl = document.getElementById('profileName');
  const emailEl = document.getElementById('profileEmail');
  const avatarEl = document.getElementById('profileAvatar');
  const editNameEl = document.getElementById('editName');
  const editEmailEl = document.getElementById('editEmail');
  const editPhoneEl = document.getElementById('editPhone');

  if (nameEl) nameEl.textContent = user.fullName;
  if (emailEl) emailEl.textContent = user.email;
  if (avatarEl) avatarEl.textContent = (user.fullName || 'U').charAt(0).toUpperCase();
  if (editNameEl) editNameEl.value = user.fullName || '';
  if (editEmailEl) editEmailEl.value = user.email || '';
  if (editPhoneEl) editPhoneEl.value = user.phoneNumber || '';

  // Refresh from server in case it changed elsewhere
  try {
    const res = await apiFetch('/users/me');
    if (res.success && res.data) {
      const fresh = normalizeUser(res.data);
      sessionStorage.setItem('busgo_user', JSON.stringify(fresh));
      if (nameEl) nameEl.textContent = fresh.fullName;
      if (editNameEl) editNameEl.value = fresh.fullName || '';
      if (editPhoneEl) editPhoneEl.value = fresh.phoneNumber || '';
      if (avatarEl) avatarEl.textContent = (fresh.fullName || 'U').charAt(0).toUpperCase();
    }
  } catch (err) { /* keep cached session data */ }
}

async function handleUpdateProfile(e) {
  e.preventDefault();
  const name = document.getElementById('editName').value.trim();
  const phone = document.getElementById('editPhone').value.trim();

  if (!name || name.length < 2) { showToast('Please enter a valid name', 'warning'); return; }
  if (!validatePhone(phone)) { showToast('Please enter a valid 10-digit phone number', 'warning'); return; }

  const btn = document.getElementById('updateProfileBtn');
  btn.disabled = true;
  btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Saving...';

  try {
    const res = await apiFetch('/users/profile', {
      method: 'PUT',
      body: JSON.stringify({ name, phone })
    });
    if (res.success) {
      const current = getSession();
      current.fullName = name;
      current.phoneNumber = phone;
      sessionStorage.setItem('busgo_user', JSON.stringify(current));
      showToast('Profile updated successfully', 'success');
      const nameEl = document.getElementById('profileName');
      if (nameEl) nameEl.textContent = name;
      updateNavbar();
    } else {
      showToast(res.message || 'Update failed', 'error');
    }
  } catch (err) {
    showToast('Failed to update profile', 'error');
  } finally {
    btn.disabled = false;
    btn.innerHTML = '<i class="fas fa-save"></i> Save Changes';
  }
}

async function handleChangePassword(e) {
  e.preventDefault();
  const oldPassword = document.getElementById('oldPassword').value;
  const newPassword = document.getElementById('newPassword').value;
  const confirmNewPassword = document.getElementById('confirmNewPassword').value;

  if (!oldPassword) { showToast('Enter your current password', 'warning'); return; }
  const pwError = validatePassword(newPassword);
  if (pwError) { showToast(pwError, 'warning'); return; }
  if (newPassword !== confirmNewPassword) { showToast('New passwords do not match', 'warning'); return; }

  const btn = document.getElementById('changePasswordForm').querySelector('button[type="submit"]');
  btn.disabled = true;
  btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Updating...';

  try {
    const res = await apiFetch('/users/change-password', {
      method: 'POST',
      body: JSON.stringify({ oldPassword, newPassword })
    });
    if (res.success) {
      showToast('Password changed successfully', 'success');
      document.getElementById('changePasswordForm').reset();
    } else {
      showToast(res.message || 'Password change failed', 'error');
    }
  } catch (err) {
    showToast('Failed to change password', 'error');
  } finally {
    btn.disabled = false;
    btn.innerHTML = '<i class="fas fa-key"></i> Update Password';
  }
}

function switchTab(tabName, btnEl) {
  const map = { editProfile: 'tabEditProfile', changePassword: 'tabChangePassword' };
  Object.values(map).forEach(id => {
    const el = document.getElementById(id);
    if (el) el.style.display = 'none';
  });
  const target = document.getElementById(map[tabName]);
  if (target) target.style.display = 'block';

  document.querySelectorAll('.section-tab-btn').forEach(btn => btn.classList.remove('active'));
  if (btnEl) btnEl.classList.add('active');
}

document.addEventListener('DOMContentLoaded', () => {
  if (document.getElementById('profileName')) loadProfile();

  const updateForm = document.getElementById('updateProfileForm');
  if (updateForm) updateForm.addEventListener('submit', handleUpdateProfile);

  const pwForm = document.getElementById('changePasswordForm');
  if (pwForm) pwForm.addEventListener('submit', handleChangePassword);
});
