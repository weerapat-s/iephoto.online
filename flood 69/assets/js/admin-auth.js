/**
 * Pathum Thani Smart Water Level Monitoring System
 * Admin Session Helper
 *
 * - Talks to /api/admin-auth.php (PHP session cookie, same-origin only)
 * - Sends the session's CSRF token with requests that change data on the server
 * - Opens the admin password dialog when such a request is answered with 401
 */

const AdminAuth = (function() {
    const apiPath = window.location.pathname.includes('/admin/') ? '../api/admin-auth.php' : './api/admin-auth.php';

    let checked = false;       // asked the server at least once
    let authenticated = false;
    let configured = true;     // an admin password exists on the server
    let csrfToken = '';
    let dialog = null;

    function applyStatus(data) {
        checked = true;
        authenticated = !!(data && data.authenticated);
        configured = !data || data.configured !== false;
        csrfToken = authenticated ? (data.csrfToken || '') : '';
        renderStatus();
    }

    async function refresh() {
        try {
            const res = await fetch(apiPath, { credentials: 'same-origin', cache: 'no-store' });
            applyStatus(res.ok ? await res.json() : null);
        } catch (e) {
            applyStatus(null);
        }
        return authenticated;
    }

    async function login(password) {
        const res = await fetch(apiPath, {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'login', password: password })
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data || !data.authenticated) {
            if (data && data.error === 'not_configured') configured = false;
            throw new Error((data && data.message) || 'เข้าสู่ระบบไม่สำเร็จ (HTTP ' + res.status + ')');
        }
        applyStatus(data);
        return true;
    }

    async function logout() {
        try {
            await fetch(apiPath, {
                method: 'POST',
                credentials: 'same-origin',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'logout' })
            });
        } catch (e) {}
        applyStatus({ authenticated: false, configured: configured });
    }

    function buildDialog() {
        const el = document.createElement('div');
        el.className = 'glass-modal-backdrop';
        el.id = 'adminLoginModal';
        el.style.display = 'none';
        el.innerHTML = `
            <div class="glass-modal-dialog" style="max-width: 420px; width: 92%;">
                <div class="modal-header">
                    <div style="display: flex; align-items: center; gap: 10px;">
                        <i class="fa-solid fa-lock text-warning" style="font-size: 18px;"></i>
                        <h3 class="modal-title">เข้าสู่ระบบผู้ดูแล</h3>
                    </div>
                    <button type="button" class="modal-close-btn" data-admin-login="cancel" aria-label="ปิด">&times;</button>
                </div>
                <form class="modal-body" style="padding: 20px;" autocomplete="on">
                    <p style="font-size: 13px; color: var(--color-text-secondary); margin-bottom: 14px;">
                        การบันทึกค่าสอบเทียบและเกณฑ์เตือนภัยลงระบบทำได้เฉพาะผู้ดูแล กรุณากรอกรหัสผ่านผู้ดูแลระบบ
                    </p>
                    <input type="text" name="username" value="admin" autocomplete="username" hidden>
                    <label for="adminLoginPassword" style="display: block; color: var(--color-text-muted); font-size: 11px; margin-bottom: 4px;">รหัสผ่านผู้ดูแลระบบ</label>
                    <input type="password" id="adminLoginPassword" autocomplete="current-password" required
                        style="width: 100%; box-sizing: border-box; background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.15); border-radius: 6px; padding: 8px; color: #fff;">
                    <div id="adminLoginFeedback" role="alert" style="font-size: 13px; color: #ff3b30; min-height: 20px; margin-top: 10px;"></div>
                    <div style="display: flex; justify-content: flex-end; gap: 10px; margin-top: 10px;">
                        <button type="button" class="glass-btn" data-admin-login="cancel">ยกเลิก</button>
                        <button type="submit" class="glass-btn" id="adminLoginSubmit" style="background: linear-gradient(135deg, #007aff, #0051ba); border-color: #5ac8fa; color: #fff;">
                            <i class="fa-solid fa-right-to-bracket"></i> เข้าสู่ระบบ
                        </button>
                    </div>
                </form>
            </div>`;
        document.body.appendChild(el);
        return el;
    }

    /**
     * Ask for the admin password. Resolves true after a successful login, false when the dialog is dismissed.
     */
    function promptLogin() {
        if (!dialog) dialog = buildDialog();
        const form = dialog.querySelector('form');
        const input = dialog.querySelector('#adminLoginPassword');
        const feedback = dialog.querySelector('#adminLoginFeedback');
        const submit = dialog.querySelector('#adminLoginSubmit');

        return new Promise((resolve) => {
            function close(result) {
                dialog.style.display = 'none';
                input.value = '';
                form.removeEventListener('submit', onSubmit);
                dialog.removeEventListener('click', onClick);
                dialog.removeEventListener('keydown', onKeydown);
                resolve(result);
            }
            async function onSubmit(e) {
                e.preventDefault();
                if (!input.value) return;
                submit.disabled = true;
                feedback.textContent = '';
                try {
                    await login(input.value);
                    close(true);
                } catch (err) {
                    feedback.textContent = err.message;
                    input.value = '';
                    input.focus();
                } finally {
                    submit.disabled = false;
                }
            }
            function onClick(e) {
                if (e.target === dialog || e.target.closest('[data-admin-login="cancel"]')) close(false);
            }
            function onKeydown(e) {
                if (e.key !== 'Escape') return;
                e.stopPropagation(); // keep the settings modal underneath open
                close(false);
            }

            form.addEventListener('submit', onSubmit);
            dialog.addEventListener('click', onClick);
            dialog.addEventListener('keydown', onKeydown);

            feedback.textContent = configured ? '' : 'ยังไม่ได้ตั้งรหัสผ่านผู้ดูแลระบบบนเซิร์ฟเวอร์ จึงยังเข้าสู่ระบบไม่ได้';
            dialog.style.display = 'flex';
            input.focus();
        });
    }

    /**
     * fetch() for requests that change data on the server: sends the session cookie and CSRF token,
     * and when the server answers 401 asks for the admin password and tries once more.
     */
    async function fetchWrite(url, options) {
        const send = () => fetch(url, Object.assign({}, options, {
            credentials: 'same-origin',
            headers: Object.assign({}, options && options.headers, { 'X-CSRF-Token': csrfToken })
        }));

        if (!checked) await refresh();
        let res = await send();
        if (res.status === 401) {
            applyStatus({ authenticated: false, configured: configured });
            if (await promptLogin()) res = await send();
        }
        return res;
    }

    // Login state line inside the settings modal (#adminAuthStatus)
    function renderStatus() {
        const el = document.getElementById('adminAuthStatus');
        if (!el) return;
        if (authenticated) {
            el.innerHTML = '<span style="color: #38ef7d;"><i class="fa-solid fa-lock-open"></i> เข้าสู่ระบบผู้ดูแลแล้ว</span> · <a href="#" data-admin-auth="logout" style="color: #5ac8fa;">ออกจากระบบ</a>';
        } else if (!configured) {
            el.innerHTML = '<span style="color: #ffb020;"><i class="fa-solid fa-lock"></i> ยังไม่ได้ตั้งรหัสผ่านผู้ดูแลระบบบนเซิร์ฟเวอร์ — บันทึกลงระบบไม่ได้</span>';
        } else {
            el.innerHTML = '<span style="color: var(--color-text-muted);"><i class="fa-solid fa-lock"></i> การบันทึกลงระบบต้องเข้าสู่ระบบผู้ดูแล</span> · <a href="#" data-admin-auth="login" style="color: #5ac8fa;">เข้าสู่ระบบ</a>';
        }
    }

    document.addEventListener('click', (e) => {
        const link = e.target.closest && e.target.closest('[data-admin-auth]');
        if (!link) return;
        e.preventDefault();
        if (link.dataset.adminAuth === 'logout') logout(); else promptLogin();
    });

    return {
        refresh,
        login,
        logout,
        promptLogin,
        fetchWrite,
        isAuthenticated: () => authenticated
    };
})();

window.AdminAuth = AdminAuth;
