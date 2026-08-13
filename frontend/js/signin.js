 function togglePw(id, btn) {
    const input = document.getElementById(id);
    const isText = input.type === 'text';
    input.type = isText ? 'password' : 'text';
    btn.querySelector('svg').innerHTML = isText
      ? '<path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z"/><circle cx="12" cy="12" r="3"/>'
      : '<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/>';
  }

  function setError(fieldId, msg) {
    const f = document.getElementById(fieldId);
    f.classList.add('has-error');
    if (msg) f.querySelector('.field-error').textContent = msg;
  }

  function clearError(fieldId) {
    document.getElementById(fieldId).classList.remove('has-error');
  }

  function showAlert(msg, type='error') {
    const el = document.getElementById('loginAlert');
    el.textContent = msg;
    el.className = `alert ${type} show`;
  }

  document.getElementById('signinForm').addEventListener('submit', function(e) {
    e.preventDefault();
    let valid = true;

    const email = document.getElementById('email').value.trim();
    const password = document.getElementById('password').value;

    clearError('f-email'); clearError('f-password');
    document.getElementById('loginAlert').className = 'alert';

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError('f-email', 'Please enter a valid email address.'); valid = false;
    }
    if (!password) {
      setError('f-password', 'Password is required.'); valid = false;
    }

    if (!valid) return;

    const submitBtn = this.querySelector('.btn-primary');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Signing in...';

    fetch('/api/auth/signin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    })
      .then(async response => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || 'Unable to sign in.');
        return data;
      })
      .then(data => {
        localStorage.setItem('geohealthAuth', JSON.stringify({
          token: data.token,
          user: data.user
        }));

        const redirectMap = {
          public_health_official: 'public_health_off.html',
          epidemiologist: 'epidemiologist.html',
          policy_maker: 'decision_maker.html'
        };

        showAlert('Signed in successfully. Redirecting...', 'success');
        const targetPage = redirectMap[data.user?.role] || 'index.html';
        setTimeout(() => {
          window.location.href = targetPage;
        }, 1000);
      })
      .catch(error => {
        showAlert(error.message || 'Unable to sign in.');
      })
      .finally(() => {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Sign In';
      });
  });
