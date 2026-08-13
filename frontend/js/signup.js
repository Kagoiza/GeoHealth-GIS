 /**
   * Toggle password visibility (show/hide)
   * @param {string} id - Input field ID
   * @param {HTMLElement} btn - The toggle button element
   */
  function togglePw(id, btn) {
    const input = document.getElementById(id);
    const isText = input.type === 'text';
    input.type = isText ? 'password' : 'text';
    // Update icon: show eye (visible) or eye-slash (hidden)
    btn.querySelector('svg').innerHTML = isText
      ? '<path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z"/><circle cx="12" cy="12" r="3"/>'
      : '<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/>';
  }

  /**
   * Configuration for each role - maps role value to display properties
   */
  const roleConfig = {
    public_health_official: {
      label: 'Public Health Official dashboard',
      cls: 'green',
      icon: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>'
    },
    epidemiologist: {
      label: 'Epidemiologist dashboard',
      cls: 'blue',
      icon: '<polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>'
    },
    policy_maker: {
      label: 'Policy Maker dashboard',
      cls: 'purple',
      icon: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>'
    }
  };

  /**
   * Handle role selection change
   * - Updates the role badge with relevant info
   * - Highlights the matching role card on the left panel
   * @param {string} val - Selected role value
   */
  function onRoleChange(val) {
    const badge = document.getElementById('roleBadge');
    const cfg = roleConfig[val];
    if (!cfg) {
      badge.className = 'role-badge';
      return;
    }

    // Update badge with role-specific styling and message
    badge.className = `role-badge show ${cfg.cls}`;
    badge.innerHTML = `
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
           stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${cfg.icon}</svg>
      You'll be directed to the <strong style="margin-left:.2rem">${cfg.label}</strong>
    `;

    // Highlight the matching preview card on the left panel
    ['previewPublic','previewEpi','previewPolicy'].forEach(id =>
      document.getElementById(id).classList.remove('active')
    );
    if (val === 'public_health_official') document.getElementById('previewPublic').classList.add('active');
    if (val === 'epidemiologist')         document.getElementById('previewEpi').classList.add('active');
    if (val === 'policy_maker')           document.getElementById('previewPolicy').classList.add('active');
  }

  /**
   * Evaluate password strength based on 4 criteria:
   * 1. Length >= 8 characters
   * 2. Contains uppercase letter
   * 3. Contains number
   * 4. Contains special character
   * Updates the strength meter bars and label
   * @param {string} pw - Password value
   */
  function checkStrength(pw) {
    let score = 0;
    if (pw.length >= 8) score++;
    if (/[A-Z]/.test(pw)) score++;
    if (/[0-9]/.test(pw)) score++;
    if (/[^A-Za-z0-9]/.test(pw)) score++;

    // Color and label mapping for each strength level
    const colors = ['', '#b74035', '#b16b22', '#256b55', '#246b91'];
    const labels = ['', 'Weak', 'Fair', 'Good', 'Strong'];

    // Update each strength bar
    for (let i = 1; i <= 4; i++) {
      document.getElementById(`sb${i}`).style.background = i <= score ? colors[score] : 'var(--line)';
    }
    // Update label text and color
    document.getElementById('strengthLabel').textContent = pw.length ? labels[score] : 'Enter a password';
    document.getElementById('strengthLabel').style.color = colors[score] || 'var(--muted)';
  }

  /**
   * Set error state on a field
   * @param {string} fieldId - Field container ID
   * @param {string} msg - Error message to display
   */
  function setError(fieldId, msg) {
    const f = document.getElementById(fieldId);
    f.classList.add('has-error');
    if (msg) f.querySelector('.field-error').textContent = msg;
  }

  /**
   * Clear error state from a field
   * @param {string} fieldId - Field container ID
   */
  function clearError(fieldId) {
    document.getElementById(fieldId).classList.remove('has-error');
  }

  /**
   * Show an alert message
   * @param {string} id - Alert element ID
   * @param {string} msg - Message text
   */
  function showAlert(id, msg) {
    const el = document.getElementById(id);
    el.textContent = msg;
    el.classList.add('show');
  }

  /**
   * Navigate from Step 1 to Step 2
   * Validates all Step 1 fields before proceeding
   */
  function goStep2() {
    let valid = true;
    // Clear any previous errors on Step 1 fields
    ['f-fullname','f-email','f-phone','f-role'].forEach(clearError);

    // Collect field values
    const fullName           = document.getElementById('fullName').value.trim();
    const email               = document.getElementById('email').value.trim();
    const phone               = document.getElementById('phone').value.trim();
    const role                = document.getElementById('role').value;
    const registrationNumber  = document.getElementById('registrationNumber').value.trim();
    const institution         = document.getElementById('institution').value.trim();
    const county              = document.getElementById('county').value;

    // Validate each field
    if (!fullName) {
      setError('f-fullname', 'Full name is required.');
      valid = false;
    }
    else if (!/^[A-Za-z\s'-]+$/.test(fullName)) {
      setError('f-fullname',
              'Full name may only contain letters, spaces, apostrophes and hyphens.');
      valid = false;
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError('f-email','Please enter a valid email.'); valid=false;
    }
   if (!phone) {
     setError('f-phone', 'Phone number is required.');
    valid = false;
   }
   else if (!/^\d{10,15}$/.test(phone)) {
     setError('f-phone',
             'Phone number must contain only numbers.');
     valid = false;
   }
   if (!registrationNumber) {
     setError('f-registration-number',
             'Registration number is required.');
     valid = false;
   }
   else if (!/^[A-Za-z0-9/-]+$/.test(registrationNumber)) {
     setError('f-registration-number',
        'Registration number contains invalid characters.');
     valid = false;
   }
   if (!institution) { setError('f-institution','Institution is required.'); valid=false; }
   if (!county) { setError('f-county','Please select a county.'); valid=false; }
   if (!role) { setError('f-role','Please select a role.'); valid=false; }
   if (!valid) return;

    // Hide Step 1, show Step 2, update progress bar
    document.getElementById('stepOne').style.display = 'none';
    document.getElementById('stepTwo').style.display = 'block';
    document.getElementById('step1bar').className = 'step done';
    document.getElementById('step2bar').className = 'step active';
    document.getElementById('progressLabel').textContent = 'Step 2 of 2 — Set your password';
  }

  /**
   * Navigate back from Step 2 to Step 1
   */
  function goStep1() {
    document.getElementById('stepTwo').style.display = 'none';
    document.getElementById('stepOne').style.display = 'block';
    document.getElementById('step1bar').className = 'step active';
    document.getElementById('step2bar').className = 'step';
    document.getElementById('progressLabel').textContent = 'Step 1 of 2 — Personal details';
  }

  /**
   * FORM SUBMISSION HANDLER
   * Validates all fields, sends data to API, handles response
   */
  document.getElementById('signupForm').addEventListener('submit', function(e) {
    e.preventDefault();
    let valid = true;

    // Collect all form data
    const fullName           = document.getElementById('fullName').value.trim();
    const email              = document.getElementById('email').value.trim();
    const phone              = document.getElementById('phone').value.trim();
    const registrationNumber = document.getElementById('registrationNumber').value.trim();
    const institution        = document.getElementById('institution').value.trim();
    const county             = document.getElementById('county').value;
    const role               = document.getElementById('role').value || null;
    const password           = document.getElementById('password').value;
    const confirmPassword    = document.getElementById('confirm').value;
    const termsCheckbox      = document.getElementById('terms').checked;

    // Clear all previous errors and alerts
    ['f-fullname','f-email','f-phone','f-registration-number',
     'f-institution','f-county','f-role','f-password','f-confirm'].forEach(clearError);
    const alertEl = document.getElementById('signupAlert');
    alertEl.className = 'alert';

    // --- Step 1 Validation ---
    if (!fullName) { setError('f-fullname', 'Full name is required.'); valid = false; }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError('f-email', 'Valid email required.'); valid = false;
    }
    if (!phone || phone.replace(/\D/g,'').length < 7) {
      setError('f-phone', 'Phone number is required.'); valid = false;
    }
    if (!registrationNumber) { setError('f-registration-number', 'Registration number is required.'); valid = false; }
    if (!institution)        { setError('f-institution', 'Institution is required.'); valid = false; }
    if (!county)             { setError('f-county', 'Please select a county.'); valid = false; }
    if (!role)               { setError('f-role', 'Please select a role.'); valid = false; }

    // --- Password Validation ---
    const passwordRegex = /^(?=.*[A-Z])(?=.*[^A-Za-z0-9]).{8,}$/;
    if (!password) {
      setError('f-password', 'Password is required.');
      valid = false;
    }

    else if (password.length < 8) {
      setError('f-password', 'Password must be at least 8 characters.');
      valid = false;
    }

     else if (!passwordRegex.test(password)) {
      setError(
              'f-password',
              'Password must contain at least one uppercase letter and one special character.'
      );
      valid = false;
    }

    if (password !== confirmPassword) {
      setError('f-confirm', 'Passwords do not match.'); valid = false;
    }
    if (!termsCheckbox) {
      setError('f-terms', 'You must agree to the terms.'); valid = false;
    }

    if (!valid) return;

    // --- Submit to API ---
    const submitBtn = document.querySelector('#stepTwo .btn-primary[type="submit"]');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Creating account...';

    fetch('/api/auth/signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName,
        email,
        phone,
        registrationNumber,
        institution,
        county,
        role,
        password
      })
    })
      .then(async response => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || 'Unable to create account.');
        return data;
      })
      .then(() => {
        // Show success message and redirect
        const successEl = document.getElementById('signupSuccess');
        successEl.textContent = 'Account created! Redirecting to sign in…';
        successEl.className = 'alert success show';
        setTimeout(() => { window.location.href = 'signin.html'; }, 1500);
      })
      .catch(error => {
        // Show error message
        alertEl.textContent = error.message || 'Unable to create account.';
        alertEl.className = 'alert error show';
      })
      .finally(() => {
        // Restore button state
        submitBtn.disabled = false;
        submitBtn.textContent = 'Create Account';
      });
  });