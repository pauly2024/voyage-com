// Pruebas del panel de VENTAS: C:\Voyage.com\v2\index.html
// Verifica el diseno de sticht\new\ventas.html funcionando con la logica real de v2 + Supabase.
import { test, expect } from '@playwright/test';
import { attachDiagnostics, login, waitForVentas, contarVentas, skipIfNoCredentials, TEST_PREFIX } from './helpers.js';

test.describe('Ventas - carga y diseno sticht', () => {
  test('1. Carga sin errores de JavaScript', async ({ page }) => {
    skipIfNoCredentials(test, 'vendedor');
    const diag = attachDiagnostics(page);
    await login(page, 'vendedor');
    await page.waitForTimeout(1500);

    expect(diag.pageErrors, `Errores de pagina: ${diag.pageErrors.join(' | ')}`).toEqual([]);
    expect(diag.consoleErrors, `Errores de consola: ${diag.consoleErrors.join(' | ')}`).toEqual([]);
  });

  test('2. Aparecen los elementos y el diseno de sticht\\new\\ventas.html', async ({ page }) => {
    skipIfNoCredentials(test, 'vendedor');
    await login(page, 'vendedor');

    // Contexto y titulo
    await expect(page.getByText('Panel de Ventas', { exact: true })).toBeVisible();
    // Context bar: sin badge "Módulo Vendedor" y sin acceso a administracion
    await expect(page.getByText('Módulo Vendedor')).toHaveCount(0);
    await expect(page.locator('a[href="admin.html"]')).toHaveCount(0);

    // Secciones de sticht
    await expect(page.getByRole('heading', { name: 'Registro de Nueva Venta' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Registro de Ventas en Sesión' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Arqueo Diario' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Arqueo Mensual (30 días)' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Exportación Global' })).toBeVisible();

    // Clases de sticht: las tarjetas KPI usan .card y el grid de 5/6 columnas
    await expect(page.locator('#kpi-total-usd')).toHaveClass(/text-2xl font-extrabold/);
    await expect(page.locator('#sales-table-body')).toBeVisible();

    // El contenedor usa las clases de sticht
    const main = page.locator('main');
    await expect(main).toHaveClass(/max-w-\[1600px\]/);
    await expect(page.locator('body')).toHaveClass(/scrollbar-thin/);

    // 6 tarjetas KPI en grilla 3+3 (lg:grid-cols-3); la de Liquidacion va aparte, abajo.
    const grid = page.locator('#app div.grid').filter({ has: page.locator('#kpi-total-usd') }).first();
    await expect(grid).toBeVisible();
    await expect(grid.locator('> div.card')).toHaveCount(6);
    await expect(grid).toHaveClass(/lg:grid-cols-3/);
    // La tarjeta de Liquidacion salio de la grilla de 6
    await expect(grid.locator('#kpi-total-ganancia-usd')).toHaveCount(0);
    // ...y ahora es un bloque destacado a todo el ancho, con cifras grandes
    const liquidacion = page.locator('#kpi-total-ganancia-usd');
    await expect(liquidacion).toBeVisible();
    await expect(liquidacion).toHaveClass(/text-4xl/);
    await expect(page.locator('#kpi-total-ganancia-dop')).toHaveClass(/text-3xl/);
  });

  test('5. El calculo en vivo se actualiza', async ({ page }) => {
    skipIfNoCredentials(test, 'vendedor');
    await login(page, 'vendedor');

    await page.fill('#montoInput', '2000');
    await page.fill('[name="spiffUSD"]', '50');

    // live-monto-usd = 2000 ; live-comision-usd = 2000 * 7% = 140
    await expect(page.locator('#live-monto-usd')).toContainText('2,000.00');
    await expect(page.locator('#live-comision-usd')).toContainText('140.00');
    await expect(page.locator('#live-spiff-usd')).toContainText('50.00');
    await expect(page.locator('#live-total-usd')).toContainText('190.00');

    // El total DOP usa la tasa REAL de config (no una fija)
    const tasa = Number(await page.locator('#kpi-tasa').textContent());
    expect(tasa).toBeGreaterThan(0);
    const esperadoDop = (190 * tasa).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    await expect(page.locator('#live-total-dop')).toContainText(esperadoDop);

    // El calculo en vivo son 4 mini-tarjetas con cifras grandes
    const tiles = page.locator('#live-monto-usd').locator('xpath=ancestor::div[contains(@class,"rounded-lg")][1]');
    await expect(page.locator('#live-monto-usd')).toHaveClass(/text-lg/);
    await expect(page.locator('#live-total-usd')).toHaveClass(/text-lg/);
    // Y se resalta al recalcular (interactivo)
    await expect(page.locator('#live-total-usd')).toHaveClass(/animate-pulse/);
  });
});

test.describe('Ventas - formulario y Supabase', () => {
  test('4. Se puede seleccionar paquete, monto, procesable, down, canal, contrato y notas', async ({ page }) => {
    skipIfNoCredentials(test, 'vendedor');
    await login(page, 'vendedor');

    // Paquete: las opciones vienen de config.paquetes (Supabase), no hardcodeadas
    const paquete = page.locator('#paqueteSelect');
    await expect(paquete).toBeVisible();
    const opciones = paquete.locator('option');
    await expect(opciones.first()).toHaveCount(1);
    const totalOpciones = await opciones.count();
    expect(totalOpciones).toBeGreaterThan(0);
    const opcionTexto = await opciones.first().textContent();
    expect(opcionTexto).toBeTruthy();
    await paquete.selectOption({ index: 0 });

    await page.fill('#montoInput', '1500');
    await expect(page.locator('#procesableInput')).toHaveValue(/7/);
    await page.fill('#downInput', '50');
    await page.selectOption('[name="canal"]', 'Web Directa');
    await page.fill('[name="contratoReal"]', `${TEST_PREFIX}CT-0001`);
    await page.fill('[name="notas"]', `${TEST_PREFIX} nota de automatizacion`);

    // El contrato auto se genera (logica real generateContratoAuto)
    const contratoAuto = await page.locator('#contratoAuto').inputValue();
    expect(contratoAuto).toMatch(/^VH\s\d{4}\s\d{3}$/);
  });

  test('6. "Guardar Venta" guarda en Supabase y la venta aparece en la tabla', async ({ page }) => {
    skipIfNoCredentials(test, 'vendedor');
    await login(page, 'vendedor');

    const marcador = `${TEST_PREFIX}${Date.now()}`;

    await page.fill('#montoInput', '1234');
    await page.fill('[name="spiffUSD"]', '10');
    await page.selectOption('[name="canal"]', 'Presencial');
    await page.fill('[name="contratoReal"]', marcador);
    await page.fill('[name="notas"]', marcador);

    // Interceptamos el INSERT a Supabase para confirmar que va a la BD real
    const [insertReq] = await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes('/rest/v1/ventas') && r.request().method() === 'POST',
        { timeout: 20_000 }
      ),
      page.click('#saleForm button[type="submit"]'),
    ]);
    expect(insertReq.status(), await insertReq.text()).toBe(201);

    // La venta aparece en la tabla (renderTable repinta desde el store)
    await expect(page.locator('#sales-table-body tr').filter({ hasText: marcador })).toHaveCount(1, { timeout: 15_000 });
    await expect(page.locator('#sales-table-body')).toContainText(marcador);

    // El KPI de ventas es coherente con la tabla
    await expect(page.locator('#kpi-ventas-count')).toHaveText(String(await contarVentas(page)));

    // Limpieza: se borra la venta creada por la prueba.
    page.on('dialog', (d) => d.accept());
    await page.locator('#sales-table-body tr', { hasText: marcador }).locator('button[title="Eliminar fila"]').click();
    await expect(page.locator('#sales-table-body tr').filter({ hasText: marcador })).toHaveCount(0, { timeout: 15_000 });
  });

  test('7. Validacion si faltan campos obligatorios', async ({ page }) => {
    skipIfNoCredentials(test, 'vendedor');
    await login(page, 'vendedor');

    // Nivel 1: el navegador bloquea el submit por el atributo `required`.
    // Se comprueba que NO se insertó nada en Supabase.
    const posteos = [];
    page.on('request', (r) => {
      if (r.url().includes('/rest/v1/ventas') && r.method() === 'POST') posteos.push(r.url());
    });

    await page.fill('#montoInput', '');
    await page.evaluate(() => { document.getElementById('montoInput').setCustomValidity('requerido'); });
    await page.click('#saleForm button[type="submit"]');
    await page.waitForTimeout(800);
    expect(posteos.length, 'No debe insertarse una venta con campos faltantes').toBe(0);

    // Nivel 2: la validacion de v2 (validateSaleForm) avisa los campos faltantes
    let alertMsg = '';
    page.on('dialog', async (d) => { alertMsg = d.message(); await d.accept(); });

    await page.evaluate(() => {
      const m = document.getElementById('montoInput');
      m.removeAttribute('required');
      m.setCustomValidity('');
      m.value = '';
    });

    await page.click('#saleForm button[type="submit"]');
    await page.waitForTimeout(1500);

    // validateSaleForm debe avisar el error del monto
    expect(alertMsg, 'Se esperaba un alert de validacion').toContain('Monto');
    expect(posteos.length, 'La validacion debe impedir el insert').toBe(0);
  });

  test('9. Se puede eliminar una venta creada por la prueba', async ({ page }) => {
    skipIfNoCredentials(test, 'vendedor');
    await login(page, 'vendedor');

    const marcador = `${TEST_PREFIX}DEL-${Date.now()}`;

    // Crear una venta de prueba
    await page.fill('#montoInput', '777');
    await page.fill('[name="contratoReal"]', marcador);
    await page.fill('[name="notas"]', marcador);
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/rest/v1/ventas') && r.request().method() === 'POST', { timeout: 20_000 }),
      page.click('#saleForm button[type="submit"]'),
    ]);
    await expect(page.locator('#sales-table-body tr').filter({ hasText: marcador })).toHaveCount(1, { timeout: 15_000 });

    const totalConLaVenta = await contarVentas(page);

    // Borrarla: la app pide confirmacion
    page.on('dialog', (d) => d.accept());
    const row = page.locator('#sales-table-body tr', { hasText: marcador });
    await row.locator('button[title="Eliminar fila"]').click();

    await expect(page.locator('#sales-table-body tr').filter({ hasText: marcador })).toHaveCount(0, { timeout: 15_000 });
    await expect(page.locator('#sales-table-body')).not.toContainText(marcador);
    expect(await contarVentas(page)).toBe(totalConLaVenta - 1);
  });
});

test.describe('Ventas - arqueos, tours y exportacion', () => {
  test('10. El arqueo diario funciona', async ({ page }) => {
    skipIfNoCredentials(test, 'vendedor');
    const diag = attachDiagnostics(page);
    await login(page, 'vendedor');

    await page.click('button:has-text("Generar")');

    // Debe hacer upsert en arqueos_diarios y pintar los valores
    await page.waitForResponse(
      (r) => r.url().includes('/rest/v1/arqueos_diarios') && r.request().method() === 'POST',
      { timeout: 20_000 }
    );
    await expect(page.locator('#ad-ventas-concretadas')).toContainText(/^\d+$/);
    await expect(page.locator('#ad-total-usd')).toContainText('$');
    expect(diag.pageErrors).toEqual([]);
  });

  test('11. El arqueo mensual funciona', async ({ page }) => {
    skipIfNoCredentials(test, 'vendedor');
    const diag = attachDiagnostics(page);
    await login(page, 'vendedor');

    // Se crea una venta de prueba para que el arqueo mensual tenga datos que mostrar.
    const marcador = `${TEST_PREFIX}AM-${Date.now()}`;
    await page.fill('#montoInput', '1350');
    await page.fill('[name="contratoReal"]', marcador);
    await page.fill('[name="notas"]', marcador);
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/rest/v1/ventas') && r.request().method() === 'POST', { timeout: 20_000 }),
      page.click('#saleForm button[type="submit"]'),
    ]);
    await expect(page.locator('#sales-table-body tr').filter({ hasText: marcador })).toHaveCount(1, { timeout: 15_000 });

    // Generar arqueo mensual
    await page.click('button:has-text("Generar") >> nth=1');

    await page.waitForResponse(
      (r) => r.url().includes('/rest/v1/arqueos_mensuales') && r.request().method() === 'POST',
      { timeout: 20_000 }
    );

    // Igual que el diseno de sticht: el cuerpo muestra los dias con actividad
    // y el tfoot los totales del periodo.
    const filas = page.locator('#arqueo-mensual-body tr');
    await expect(filas.first()).toBeVisible({ timeout: 15_000 });
    expect(await filas.count()).toBeGreaterThan(0);
    await expect(page.locator('#arqueo-mensual-foot tr')).toHaveCount(1);
    await expect(page.locator('#arqueo-mensual-foot')).toContainText('TOTALES');
    expect(diag.pageErrors).toEqual([]);

    // Limpieza: se borra la venta creada por la prueba.
    page.on('dialog', (d) => d.accept());
    await page.locator('#sales-table-body tr', { hasText: marcador }).locator('button[title="Eliminar fila"]').click();
    await expect(page.locator('#sales-table-body tr').filter({ hasText: marcador })).toHaveCount(0, { timeout: 15_000 });
  });

  test('12. El campo de tours actualiza el cierre y persiste', async ({ page }) => {
    skipIfNoCredentials(test, 'vendedor');
    await login(page, 'vendedor');

    // Primero generamos arqueo para que exista la fila
    await page.click('button:has-text("Generar") >> nth=0');
    await page.waitForResponse(
      (r) => r.url().includes('/rest/v1/arqueos_diarios'),
      { timeout: 20_000 }
    );

    await page.fill('#input-tours', '10');
    await expect(page.locator('#label-closing-rate')).toContainText('%');

    // El guardado es un upsert (POST con Prefer: resolution=merge-duplicates).
    await page.locator('#input-tours').blur();
    await page.waitForResponse(
      (r) => r.url().includes('/rest/v1/arqueos_diarios') && r.request().method() === 'POST',
      { timeout: 20_000 }
    );

    // Los tours quedan guardados: al recargar el input conserva el valor.
    await page.waitForTimeout(2500);
    await page.reload();
    await page.waitForSelector('#input-tours', { timeout: 25_000 });
    await expect(page.locator('#input-tours')).toHaveValue('10', { timeout: 25_000 });

    // Limpieza: se devuelven los tours a 0.
    await page.fill('#input-tours', '0');
    await page.locator('#input-tours').blur();
    await page.waitForTimeout(2000);
  });

  test('13. La exportacion no rompe la pagina', async ({ page }) => {
    skipIfNoCredentials(test, 'vendedor');
    const diag = attachDiagnostics(page);
    await login(page, 'vendedor');

    const descarga = page.waitForEvent('download', { timeout: 20_000 });
    await page.click('button:has-text("Exportar Todo XLSX")');
    const file = await descarga;
    expect(file.suggestedFilename()).toContain('.xlsx');

    // La app sigue viva
    await expect(page.locator('#kpi-total-usd')).toBeVisible();
    expect(diag.pageErrors).toEqual([]);
  });

  test('14. El enlace hacia la administracion NO se ofrece al vendedor', async ({ page }) => {
    skipIfNoCredentials(test, 'vendedor');
    await login(page, 'vendedor');

    // El panel de ventas no debe dar acceso a la administracion.
    await expect(page.locator('a[href="admin.html"]')).toHaveCount(0);
    await expect(page.getByText('Módulo Vendedor')).toHaveCount(0);

    // Y si se llega a admin.html por URL, la app debe negar el acceso.
    await page.goto('/admin.html');
    await expect(page.getByText('Acceso restringido')).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('#tab-dashboard')).toHaveCount(0);
  });

  test('15. El arqueo muestra USD y RD coherentes, y el % de cierre del mes', async ({ page }) => {
    skipIfNoCredentials(test, 'vendedor');
    await login(page, 'vendedor');

    const marcador = `${TEST_PREFIX}RD-${Date.now()}`;

    // Venta de prueba para tener datos del dia.
    await page.fill('#montoInput', '1000');
    await page.fill('[name="spiffUSD"]', '20');
    await page.fill('[name="contratoReal"]', marcador);
    await page.fill('[name="notas"]', marcador);
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/rest/v1/ventas') && r.request().method() === 'POST', { timeout: 20_000 }),
      page.click('#saleForm button[type="submit"]'),
    ]);
    await expect(page.locator('#sales-table-body tr').filter({ hasText: marcador })).toHaveCount(1, { timeout: 15_000 });

    // Tours del dia (4) para que el % de cierre sea calculable.
    await page.fill('#input-tours', '4');
    await page.locator('#input-tours').blur();
    await page.waitForResponse(
      (r) => r.url().includes('/rest/v1/arqueos_diarios') && r.request().method() === 'POST',
      { timeout: 20_000 }
    );
    // El input conserva el valor mientras la app procesa el guardado.
    await expect(page.locator('#input-tours')).toHaveValue('4', { timeout: 15_000 });

    // Generar el arqueo diario (conserva los tours).
    await page.click('button:has-text("Generar") >> nth=0');
    await page.waitForResponse((r) => r.url().includes('/rest/v1/arqueos_diarios'), { timeout: 20_000 });

    const tasa = Number(await page.locator('#kpi-tasa').textContent());
    const leer = async (sel) => {
      const t = String(await page.locator(sel).textContent());
      return Number(t.replace(/[^0-9.\-]/g, '')) || 0;
    };

    // Cada bloque del arqueo diario trae USD y RD, y el RD es USD x tasa real.
    expect(await leer('#ad-comision-dop')).toBeCloseTo((await leer('#ad-comision-usd')) * tasa, 1);
    expect(await leer('#ad-spiff-dop')).toBeCloseTo((await leer('#ad-spiff-usd')) * tasa, 1);
    expect(await leer('#ad-vendedor-dop')).toBeCloseTo((await leer('#ad-vendedor-usd')) * tasa, 1);
    expect(await leer('#ad-inhouse-dop')).toBeCloseTo((await leer('#ad-inhouse-usd')) * tasa, 1);
    expect(await leer('#ad-online-dop')).toBeCloseTo((await leer('#ad-online-usd')) * tasa, 1);
    expect(await leer('#ad-total-dop')).toBeCloseTo((await leer('#ad-total-usd')) * tasa, 1);

    // El total del vendedor NO puede quedar en RD 0.00 si hay USD.
    expect(await leer('#ad-vendedor-usd')).toBeGreaterThan(0);
    expect(await leer('#ad-vendedor-dop')).toBeGreaterThan(0);

    // Los KPI de Comision y Spiff tambien muestran RD.
    expect(await leer('#kpi-comision-dop')).toBeCloseTo((await leer('#kpi-comision-usd')) * tasa, 1);
    expect(await leer('#kpi-spiff-dop')).toBeCloseTo((await leer('#kpi-spiff-usd')) * tasa, 1);

    // El arqueo diario conserva los tours y calcula la tasa de cierre.
    await expect(page.locator('#input-tours')).toHaveValue('4');
    await expect(page.locator('#label-closing-rate')).not.toHaveText('0.0%');

    // El mensual ya no muestra "—" en el % de cierre del dia de hoy.
    await page.click('button:has-text("Generar") >> nth=1');
    await page.waitForResponse((r) => r.url().includes('/rest/v1/arqueos_mensuales'), { timeout: 20_000 });
    await page.waitForTimeout(1200);

    const hoy = new Date();
    const meses = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
    const etiqueta = `${hoy.getDate()} ${meses[hoy.getMonth()]} ${hoy.getFullYear()}`;
    const filaHoy = page.locator('#arqueo-mensual-body tr').filter({ hasText: etiqueta }).first();
    await expect(filaHoy).toBeVisible({ timeout: 15_000 });
    const celdaCierre = filaHoy.locator('td').last();
    await expect(celdaCierre).toContainText('%');
    await expect(celdaCierre).not.toHaveText('—');

    // Limpieza: se borra la venta y se devuelven los tours a 0.
    page.on('dialog', (d) => d.accept());
    await page.locator('#sales-table-body tr', { hasText: marcador }).locator('button[title="Eliminar fila"]').click();
    await expect(page.locator('#sales-table-body tr').filter({ hasText: marcador })).toHaveCount(0, { timeout: 15_000 });
    await page.fill('#input-tours', '0');
    await page.locator('#input-tours').blur();
    await page.waitForTimeout(1500);
  });
});
