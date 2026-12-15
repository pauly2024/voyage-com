// Prueba de PARIDAD: compara el markup renderizado de v2 contra los archivos
// originales de sticht\new. Objetivo: demostrar que la version integrada usa el
// MISMO diseno (mismas clases, mismos titulos, mismas secciones) y que los
// archivos fuente de sticht NO fueron modificados.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { attachDiagnostics, login, skipIfNoCredentials } from './helpers.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const STICHT = join(__dirname, '..', '..', 'sticht', 'new');

const ventasSrc = readFileSync(join(STICHT, 'ventas.html'), 'utf8');
const adminSrc = readFileSync(join(STICHT, 'admin.html'), 'utf8');

/** Extrae las clases CSS unicas usadas en un HTML. */
function classesDe(html) {
  const set = new Set();
  for (const m of html.matchAll(/class="([^"]+)"/g)) {
    m[1].split(/\s+/).forEach((c) => c && set.add(c));
  }
  return set;
}

/**
 * Extrae los textos de encabezado (h1-h3) de un HTML.
 * El texto del titulo real (sin el <span> del icono de Material Symbols).
 */
function titulosDe(html) {
  return [...html.matchAll(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/g)]
    .map((m) => {
      // Se descarta el icono (span con material-symbols-outlined) y se toma el resto.
      const sinIcono = m[1].replace(/<span[^>]*class="[^"]*material-symbols-outlined[^"]*"[^>]*>[\s\S]*?<\/span>/g, '');
      return sinIcono.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    })
    .filter(Boolean);
}

test.describe('Paridad con sticht\\new', () => {
  test('Los archivos fuente de sticht\\new NO fueron modificados', async () => {    // Hashes registrados antes de la integracion
    const esperados = {
      'ventas.html': 'F1A7E6A7DC0E26B1A2711B32DA26E4C9B944F776E1EDE4E35FAA0C504D088F21',
      'admin.html': 'C30D41D9D2F8542921FD77F9B8AB7FF75F9271C05E1B5A56B6B7F81CE4FF0BD5',
    };
    const { createHash } = await import('node:crypto');
    for (const [file, hash] of Object.entries(esperados)) {
      // Node devuelve el hash en minusculas; se comparan normalizados.
      const actual = createHash('sha256').update(readFileSync(join(STICHT, file))).digest('hex').toLowerCase();
      expect(actual, `${file} fue modificado`).toBe(hash.toLowerCase());
    }
  });

  test('Ventas: la pagina integrada replica las clases de sticht\\new\\ventas.html', async ({ page }) => {
    skipIfNoCredentials(test, 'vendedor');
    await login(page, 'vendedor');

    // HTML completo de la pagina: body, header, main, footer y los 5 tabs.
    const html = await page.locator('body').innerHTML();
    const integradas = classesDe(html);
    const fuente = classesDe(ventasSrc);

    // Cada clase usada por sticht que sea de "apariencia" debe estar integrada.
    // Se excluyen las que el demo usaba solo para su JS inline (ids del demo).
    const apariencia = [...fuente].filter(
      (c) =>
        !/^(sale-|contract-|preview-)/.test(c) &&
        c !== 'material-symbols-outlined'
    );
    const ausentes = apariencia.filter((c) => !integradas.has(c));

    // Tolerancia: el demo y la app real no usan el 100% identico de clases,
    // pero deben coincidir en la gran mayoria del vocabulario visual.
    const ratio = (apariencia.length - ausentes.length) / apariencia.length;
    expect(ratio, `Clases ausentes: ${ausentes.join(', ')}`).toBeGreaterThan(0.85);
  });

  test('Ventas: los titulos de seccion de sticht estan presentes', async ({ page }) => {
    skipIfNoCredentials(test, 'vendedor');
    await login(page, 'vendedor');

    const html = await page.locator('body').innerHTML();
    const titulos = titulosDe(ventasSrc);
    expect(titulos.length).toBeGreaterThan(0);
    for (const t of titulos) {
      expect(html, `Falta el titulo de sticht: "${t}"`).toContain(t);
    }
  });

  test('Admin: la pagina integrada replica las clases de sticht\\new\\admin.html', async ({ page }) => {
    skipIfNoCredentials(test, 'admin');
    await login(page, 'admin');
    await page.goto('/admin.html');
    await page.waitForSelector('#tab-dashboard', { timeout: 25_000 });

    // HTML completo de la pagina (body/header/main/footer + los 5 tabs).
    const html = await page.locator('body').innerHTML();
    const integradas = classesDe(html);
    const fuente = classesDe(adminSrc);

    const apariencia = [...fuente].filter((c) => !/^material-symbols-outlined$/.test(c));
    const ausentes = apariencia.filter((c) => !integradas.has(c));
    const ratio = (apariencia.length - ausentes.length) / apariencia.length;
    expect(ratio, `Clases ausentes: ${ausentes.join(', ')}`).toBeGreaterThan(0.85);
  });

  test('Admin: los titulos de seccion de sticht estan presentes', async ({ page }) => {
    skipIfNoCredentials(test, 'admin');
    await login(page, 'admin');
    await page.goto('/admin.html');
    await page.waitForSelector('#tab-dashboard', { timeout: 25_000 });

    const html = await page.locator('body').innerHTML();
    const titulos = titulosDe(adminSrc);
    expect(titulos.length).toBeGreaterThan(0);
    for (const t of titulos) {
      expect(html, `Falta el titulo de sticht: "${t}"`).toContain(t);
    }
  });

  test('No quedan datos ficticios del demo en las paginas integradas', async ({ page }) => {
    skipIfNoCredentials(test, 'admin');
    const diag = attachDiagnostics(page);
    await login(page, 'admin');
    await page.goto('/admin.html');
    await page.waitForSelector('#tab-dashboard', { timeout: 25_000 });

    const html = await page.locator('body').innerHTML();

    // Nombres y valores del demo estatico de sticht
    for (const ficticio of [
      'Carlos Silva', 'Laura Martínez', 'Roberto Gómez', 'Ana Morales',
      'VEND-04', 'VEND-07', 'VEND-01', 'VEND-19',
      'Senior Close', 'General Close', 'Junior Close',
      'Tiered 11% + Spiff', 'Standard 7%',
      '$42,850', '$35,200', '$28,500', '$21,400',
      'Demo simulado',
    ]) {
      expect(html, `Sigue presente el dato ficticio: "${ficticio}"`).not.toContain(ficticio);
    }
    expect(diag.pageErrors).toEqual([]);
  });
});
