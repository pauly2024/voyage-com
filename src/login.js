import { signIn, logout } from '/src/auth.js';

export function renderLogin({ onSuccess } = {}) {
  const app = document.getElementById('app');
  app.innerHTML = `
    <div class="min-h-screen flex items-center justify-center px-4">
      <div class="w-full max-w-sm">
        <div class="text-center mb-8">
          <div class="w-14 h-14 mx-auto bg-gradient-to-br from-primary-500 to-primary-700 rounded-2xl flex items-center justify-center mb-4">
            <svg class="w-7 h-7 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
          </div>
          <h1 class="text-2xl font-bold">Voyage.com</h1>
          <p class="text-sm text-dark-400 mt-1">Inicia sesion para continuar</p>
        </div>

        <form id="loginForm" class="card p-6 space-y-4">
          <div>
            <label class="block text-xs font-medium text-dark-400 uppercase tracking-wider mb-1">Usuario</label>
            <input type="text" name="usuario" id="usuarioInput" required autocomplete="username" class="input-dark" placeholder="tu.usuario">
          </div>
          <div>
            <label class="block text-xs font-medium text-dark-400 uppercase tracking-wider mb-1">Contrasena</label>
            <input type="password" name="password" required autocomplete="current-password" class="input-dark" placeholder="********">
          </div>
          <p id="loginError" class="hidden text-sm text-danger-400 bg-danger-500/10 border border-danger-500/30 rounded-lg px-3 py-2"></p>
          <button type="submit" id="loginBtn" class="btn-primary w-full py-3">Entrar</button>
        </form>

        <p class="text-center text-xs text-dark-500 mt-4">
          ¿No tienes cuenta? Pidele al administrador que te cree una.
        </p>

        <p class="text-center text-xs text-dark-500 mt-6">Voyage.com Goal &amp; Sales Sheet</p>
      </div>
    </div>
  `;

  const form = document.getElementById('loginForm');
  const errorBox = document.getElementById('loginError');
  const button = document.getElementById('loginBtn');

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    errorBox.classList.add('hidden');
    button.disabled = true;
    button.textContent = 'Entrando...';

    const formData = new FormData(form);
    try {
      await signIn(formData.get('usuario'), formData.get('password'));
      if (onSuccess) onSuccess();
      else window.location.reload();
    } catch (e) {
      errorBox.textContent = e.message || 'No se pudo iniciar sesion';
      errorBox.classList.remove('hidden');
      button.disabled = false;
      button.textContent = 'Entrar';
    }
  });
}

export function renderSetupError(message) {
  const app = document.getElementById('app');
  app.innerHTML = `
    <div class="min-h-screen flex items-center justify-center px-4">
      <div class="card p-8 max-w-md w-full">
        <div class="w-12 h-12 mx-auto bg-warning-500/20 rounded-2xl flex items-center justify-center mb-4">
          <svg class="w-6 h-6 text-warning-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01M5 20h14a2 2 0 001.84-2.75L13.74 4a2 2 0 00-3.48 0L3.16 17.25A2 2 0 005 20z"/></svg>
        </div>
        <h1 class="text-lg font-bold mb-2 text-center">Base de datos no configurada</h1>
        <p class="text-sm text-dark-400 mb-4 text-center">Ejecuta <code class="text-primary-400">v2/supabase/schema.sql</code> en el SQL Editor de Supabase y recarga la pagina.</p>
        <p class="text-xs text-danger-400 bg-danger-500/10 border border-danger-500/30 rounded-lg px-3 py-2 break-words">${message || 'Error desconocido'}</p>
        <button onclick="window.location.reload()" class="btn-primary w-full mt-4 py-2">Reintentar</button>
      </div>
    </div>
  `;
}

export function renderAccessDenied() {
  const app = document.getElementById('app');
  app.innerHTML = `
    <div class="min-h-screen flex items-center justify-center px-4">
      <div class="card p-8 max-w-sm w-full text-center">
        <div class="w-12 h-12 mx-auto bg-danger-500/20 rounded-2xl flex items-center justify-center mb-4">
          <svg class="w-6 h-6 text-danger-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01M5 20h14a2 2 0 001.84-2.75L13.74 4a2 2 0 00-3.48 0L3.16 17.25A2 2 0 005 20z"/></svg>
        </div>
        <h1 class="text-lg font-bold mb-2">Acceso restringido</h1>
        <p class="text-sm text-dark-400 mb-6">Esta seccion es solo para administradores.</p>
        <div class="flex flex-col gap-2">
          <a href="/index.html" class="btn-secondary py-2">Ir al panel de ventas</a>
          <button id="deniedLogout" class="btn-danger py-2">Cerrar sesion</button>
        </div>
      </div>
    </div>
  `;

  document.getElementById('deniedLogout').addEventListener('click', async () => {
    await logout();
    window.location.reload();
  });
}
