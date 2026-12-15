// Helpers compartidos para las pruebas Playwright de Voyage.com (v2).
// Las credenciales vienen de variables de entorno (.env.test.local), nunca hardcodeadas.
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');

/** Lee .env.test.local y lo expone en process.env (sin sobreescribir lo ya existente). */
export function loadTestEnv() {
  const file = join(ROOT, '.env.test.local');
  if (existsSync(file)) {
    for (const line of readFileSync(file, 'utf8').split('\n')) {
      const t = line.trim();
      if (!t || t.startsWith('#')) continue;
      const i = t.indexOf('=');
      if (i < 0) continue;
      const key = t.slice(0, i).trim();
      const val = t.slice(i + 1).trim();
      if (key && !(key in process.env)) process.env[key] = val;
    }
  }
  return process.env;
}

/** Prefijo usado en todos los datos creados por las pruebas. */
export const TEST_PREFIX = 'PRUEBA-';

/**
 * Indica si las credenciales de prueba estan disponibles.
 * Si no, las pruebas se omiten (skip) reportandolo claramente.
 */
export function hasTestCredentials(kind = 'admin') {
  loadTestEnv();
  const email = kind === 'admin'
    ? process.env.VOYAGE_TEST_ADMIN_EMAIL
    : process.env.VOYAGE_TEST_VENDEDOR_EMAIL;
  return Boolean(email && process.env.VOYAGE_TEST_PASSWORD);
}

/**
 * Captura errores de consola y fallos de red en la pagina.
 * Devuelve arrays vivos que se pueden inspeccionar al final del test.
 */
export function attachDiagnostics(page) {
  const consoleErrors = [];
  const pageErrors = [];
  const failedRequests = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text();
      // Ignorar ruido conocido de recursos externos (fuentes de iconos/CDN).
      if (/favicon|net::ERR_|Failed to load resource/i.test(text) && !/supabase|localhost/i.test(text)) return;
      consoleErrors.push(text);
    }
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));
  page.on('requestfailed', (req) => {
    const f = req.failure();
    failedRequests.push(`${req.method()} ${req.url()} :: ${f ? f.errorText : 'unknown'}`);
  });

  return { consoleErrors, pageErrors, failedRequests };
}

/**
 * Hace login en la app con la autenticacion real de Supabase.
 * Devuelve el email usado.
 */
export async function login(page, kind = 'admin') {
  loadTestEnv();
  const email = kind === 'admin'
    ? process.env.VOYAGE_TEST_ADMIN_EMAIL
    : process.env.VOYAGE_TEST_VENDEDOR_EMAIL;
  const password = process.env.VOYAGE_TEST_PASSWORD;

  await page.goto('/index.html');
  await page.waitForSelector('#loginForm', { timeout: 20_000 });
  await page.fill('#loginForm input[name="usuario"]', email);
  await page.fill('#loginForm input[name="password"]', password);

  // Supabase limita el endpoint /token: se reintenta un par de veces.
  let tokenResp = null;
  for (let intento = 1; intento <= 3 && !tokenResp; intento++) {
    try {
      [tokenResp] = await Promise.all([
        page.waitForResponse((r) => r.url().includes('/auth/v1/token'), { timeout: 15_000 }),
        page.click('#loginForm button[type="submit"]'),
      ]);
    } catch (e) {
      if (intento === 3) throw e;
      console.log(`   [reintento ${intento}] el token no respondio a tiempo; reintentando`);
      await page.waitForTimeout(4000);
      if (await page.locator('#loginForm').count()) {
        await page.fill('#loginForm input[name="usuario"]', email);
        await page.fill('#loginForm input[name="password"]', password);
      }
    }
  }

  // Tras el login la app recarga y se espera el panel real. Si no aparece,
  // se reporta el error de la app en vez de un timeout generico.
  try {
    await page.waitForSelector('#saleForm', { timeout: 25_000 });
  } catch (e) {
    const err = await page.locator('#loginError').textContent().catch(() => '');
    throw new Error(
      `No se pudo iniciar sesion con ${email}. ` +
      `Credenciales invalidas o usuario de prueba inexistente en Supabase. ${err || ''}`.trim()
    );
  }
  return email;
}

/**
 * Espera a que la tabla de ventas se haya estabilizado: el numero de filas reales
 * (excluyendo la fila de "No hay ventas registradas") coincide con #sales-count.
 */
export async function waitForVentas(page, timeout = 25_000) {
  await page.waitForFunction(() => {
    const el = document.getElementById('sales-count');
    if (!el) return false;
    const n = Number(el.textContent || 0);
    const rows = document.querySelectorAll('#sales-table-body tr').length;
    const placeholder = !!document.querySelector('#sales-table-body tr td[colspan]');
    const reales = placeholder ? 0 : rows;
    return reales === n;
  }, { timeout });
}

/** Numero de ventas reales visibles en la tabla (sin la fila de placeholder). */
export async function contarVentas(page) {
  return page.evaluate(() => {
    const rows = [...document.querySelectorAll('#sales-table-body tr')];
    return rows.filter((r) => !r.querySelector('td[colspan]')).length;
  });
}

/** Marca un test como omitido si faltan credenciales. */
export function skipIfNoCredentials(test, kind = 'admin') {
  test.skip(!hasTestCredentials(kind), `Faltan credenciales de PRUEBA (${kind}). Revisar .env.test.local`);
}
