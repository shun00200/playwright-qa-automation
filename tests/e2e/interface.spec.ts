import { test, expect } from './fixtures';
import { readFileSync } from 'node:fs';

test.use({ viewport: { width: 1440, height: 1080 } });

async function openApp(page) {
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-app-ready', 'true');
}

async function seedPlan(request, name, reason = '単価と送料のバランスを優先。', patch = (workspace) => {}) {
  const workspace = JSON.parse(readFileSync('fixtures/purchasing.json', 'utf8'));
  patch(workspace);
  const response = await request.post('/api/plans', { data: { workspace, name, reason } });
  expect(response.status()).toBe(201);
  return response.json();
}

test('E2E-002: collapsible navigation resizes the sheet and remembers its state', async ({ page }) => {
  await openApp(page);
  const width = async () => (await page.locator('#univer').boundingBox())!.width;
  const wide = await width();
  await page.getByRole('button', { name: 'メニューを開く', exact: true }).click();
  await expect(page.locator('#sidebar-toggle')).toHaveAttribute('aria-expanded', 'true');
  expect(await width()).toBeLessThan(wide - 100);
  await page.getByRole('button', { name: '保存した発注案', exact: true }).click();
  await expect(page.getByRole('heading', { name: '発注案はまだありません' })).toBeVisible();
  await page.getByRole('button', { name: '仕入れ比較に戻る', exact: true }).click();
  await expect(page.locator('#univer canvas:visible').first()).toBeVisible();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-app-ready', 'true');
  await expect(page.locator('#sidebar-toggle')).toHaveAttribute('aria-expanded', 'true');
  await page.getByRole('button', { name: 'メニューを閉じる', exact: true }).click();
  expect(await width()).toBe(wide);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'メニューを開く', exact: true }).click();
  await page.getByRole('button', { name: '保存した発注案', exact: true }).click();
  await expect(page.locator('#sidebar-toggle')).toHaveAttribute('aria-expanded', 'false');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: 'artifacts/ui-mobile-plans.png', fullPage: true });
});

test('E2E-003: saved plans filter, select, confirm and download the selected snapshot', async ({ page, request }) => {
  const first = await seedPlan(request, '送料を抑えた調整案');
  const missingReason = await seedPlan(request, '<img src=x onerror=alert(1)>', '');
  const invalid = await seedPlan(request, '納期の確認が必要な案', '納期を確認する。', (workspace) => {
    workspace.items[0].desiredDate = '2026-01-01';
  });
  const confirmed = await seedPlan(request, '前回の確定案');
  expect((await request.post(`/api/plans/${confirmed.id}/confirm`, { data: {} })).status()).toBe(200);
  await openApp(page);
  await page.getByRole('button', { name: '保存した発注案', exact: true }).click();
  await expect(page.locator('#plans-list tbody tr')).toHaveCount(4);
  await expect(page.locator('#plans-count-draft')).toHaveText('3');
  await page.getByRole('button', { name: first.name, exact: true }).click();
  await expect(page.locator('#plan-detail h2')).toHaveText(first.name);
  await expect(page.locator('#plan-detail tfoot')).toContainText('¥63,160');
  await expect(page.locator('#plan-detail .csv-link')).toHaveCount(0);
  await page.getByRole('button', { name: 'この案を確定', exact: true }).click();
  await expect(page.locator('#plan-detail .plan-title')).toContainText('確定済み');
  await expect(page.locator('#plans-count-confirmed')).toHaveText('2');
  const downloadEvent = page.waitForEvent('download');
  await page.locator('#plan-detail .csv-link').first().click();
  expect((await downloadEvent).suggestedFilename()).toBe(`order-${first.id}.csv`);
  const csvResponse = await request.get(`/api/plans/${first.id}/csv?supplier=${encodeURIComponent('瀬戸窯元商会')}`);
  expect(await csvResponse.text()).toContain('ZK-104');
  await page.getByRole('button', { name: missingReason.name, exact: true }).click();
  await expect(page.locator('#plan-detail .issues')).toContainText('選定理由が必要');
  await expect(page.getByRole('button', { name: 'この案を確定', exact: true })).toBeDisabled();
  await expect(page.locator('#plans-list img')).toHaveCount(0);
  await page.getByRole('button', { name: invalid.name, exact: true }).click();
  await expect(page.locator('#plan-detail .issues')).toContainText('納期');
  await expect(page.getByRole('button', { name: 'この案を確定', exact: true })).toBeDisabled();
  await page.locator('[data-plan-filter="confirmed"]').click();
  await expect(page.locator('#plans-list tbody tr')).toHaveCount(2);
  await expect(page.locator('#plan-detail .plan-title')).toContainText('確定済み');
  await page.getByRole('searchbox', { name: '発注案名で検索' }).fill('存在しない案');
  await expect(page.getByRole('heading', { name: '該当する発注案はありません' })).toBeVisible();
  await expect(page.locator('#plan-detail')).toBeHidden();
  await page.getByRole('button', { name: '絞り込みを解除' }).click();
  await expect(page.locator('#plans-list tbody tr')).toHaveCount(4);
  await page.getByRole('searchbox', { name: '発注案名で検索' }).fill('送料');
  await expect(page.locator('#plans-list tbody tr')).toHaveCount(1);
  await expect(page.locator('#plan-detail h2')).toHaveText(first.name);
  await page.screenshot({ path: 'artifacts/ui-saved-plans.png', fullPage: true });
});

test('E2E-004: add a column, calculate, save a plan and restore its formulas', async ({ page, request }) => {
  await openApp(page);
  await page.getByRole('button', { name: '列を追加', exact: true }).click();
  await page.getByLabel('追加する列名', { exact: true }).fill('商品代の合計');
  await page.getByRole('button', { name: '追加する', exact: true }).click();
  await expect(page.locator('#column-dialog')).toBeHidden();
  await page.getByText('セル番地を指定して編集', { exact: true }).click();
  await expect(page.getByRole('textbox', { name: '編集するセル', exact: true })).toHaveValue('M2');
  await page.getByRole('textbox', { name: 'セルの値または数式', exact: true }).fill('=SUM(K2:K7)');
  await page.getByRole('button', { name: 'セルに反映', exact: true }).click();
  await expect(page.locator('#cell-result')).toHaveText('計算結果：59560');
  await page.getByRole('button', { name: '発注案を保存', exact: true }).click();
  await page.getByLabel('案の名前', { exact: true }).fill('関数付きの発注案');
  await page.getByLabel('選定理由', { exact: true }).fill('条件と自由計算を保存。');
  await page.getByRole('button', { name: '下書き保存', exact: true }).click();
  await expect(page.locator('#plan-detail h2')).toHaveText('関数付きの発注案');
  await expect(page.locator('#plan-detail .analysis-note')).toContainText('追加した列・数式も保存済み');
  await page.getByRole('button', { name: '読み込んで調整', exact: true }).click();
  await page.getByRole('textbox', { name: '編集するセル', exact: true }).fill('M2');
  await page.getByRole('textbox', { name: '編集するセル', exact: true }).press('Tab');
  await page.getByRole('textbox', { name: 'セルの値または数式', exact: true }).fill('=1');
  await page.getByRole('button', { name: 'セルに反映', exact: true }).click();
  await expect(page.locator('#cell-result')).toHaveText('計算結果：1');
  await page.getByRole('button', { name: '保存した発注案', exact: true }).click();
  await page.getByRole('button', { name: '読み込んで調整', exact: true }).click();
  await page.getByRole('textbox', { name: '編集するセル', exact: true }).fill('M2');
  await page.getByRole('textbox', { name: '編集するセル', exact: true }).press('Tab');
  await expect(page.getByRole('textbox', { name: 'セルの値または数式', exact: true })).toHaveValue('=SUM(K2:K7)');
  await expect(page.locator('#cell-result')).toHaveText('計算結果：59560');
  await page.getByRole('button', { name: '作業内容を保存', exact: true }).click();
  await expect(page.locator('#save-status')).toHaveText('PCに保存済み');
  const { workspace } = await (await request.get('/api/workspace')).json();
  expect(workspace.analysis.columnCount).toBe(13);
  expect(workspace.analysis.cells).toContainEqual({ row: 1, column: 12, formula: '=SUM(K2:K7)' });
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-app-ready', 'true');
  await page.getByText('セル番地を指定して編集', { exact: true }).click();
  await page.getByRole('textbox', { name: '編集するセル', exact: true }).fill('M2');
  await page.getByRole('textbox', { name: '編集するセル', exact: true }).press('Tab');
  await expect(page.getByRole('textbox', { name: 'セルの値または数式', exact: true })).toHaveValue('=SUM(K2:K7)');
  await expect(page.locator('#cell-result')).toHaveText('計算結果：59560');
  await page.screenshot({ path: 'artifacts/ui-workspace.png', fullPage: true });
});


test('E2E-005: native spreadsheet input calculates and persists after sidebar resize', async ({ page, request }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1920, height: 1080 });
  await openApp(page);
  await page.getByRole('button', { name: 'メニューを開く', exact: true }).click();
  await page.getByRole('button', { name: 'メニューを閉じる', exact: true }).click();
  const canvases = await page.locator('#univer canvas:visible').all();
  const boxes = (await Promise.all(canvases.map((canvas) => canvas.boundingBox()))).filter(Boolean);
  const canvas = boxes.sort((a, b) => b!.width * b!.height - a!.width * a!.height)[0]!;
  // Real native L2 cell: 46px row header, 11 fixed column widths, 24px column header, 32px rows.
  const x = canvas.x + 46 + 1265 + 80, y = canvas.y + 24 + 32 + 16;
  await page.mouse.dblclick(x, y);
  await page.keyboard.type('=SUM(K2:K7)', { delay: 35 });
  await page.keyboard.press('Enter');
  await expect(page.locator('#save-status')).toHaveText('変更あり（未保存）');
  await page.getByRole('button', { name: '作業内容を保存', exact: true }).click();
  await expect(page.locator('#save-status')).toHaveText('PCに保存済み');
  const { workspace } = await (await request.get('/api/workspace')).json();
  expect(workspace.analysis.cells).toContainEqual({ row: 1, column: 11, formula: '=SUM(K2:K7)' });
  await page.getByText('セル番地を指定して編集', { exact: true }).click();
  await page.getByRole('textbox', { name: '編集するセル', exact: true }).fill('L2');
  await page.getByRole('textbox', { name: '編集するセル', exact: true }).press('Tab');
  await expect(page.locator('#cell-result')).toHaveText('計算結果：59560');
  await expect(page.getByRole('textbox', { name: 'セルの値または数式', exact: true })).toHaveValue('=SUM(K2:K7)');
  expect(errors).toEqual([]);
});

test('E2E-006: delete saved plans with confirmation and keep the working data', async ({ page, request }) => {
  const draft = await seedPlan(request, '削除を試す下書き');
  const confirmed = await seedPlan(request, '削除を試す確定案');
  expect((await request.post(`/api/plans/${confirmed.id}/confirm`, { data: {} })).status()).toBe(200);
  const before = await (await request.get('/api/workspace')).json();
  await openApp(page);
  await page.getByRole('button', { name: '保存した発注案', exact: true }).click();
  await page.getByRole('button', { name: 'この発注案を削除', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '発注案を削除', exact: true });
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('#delete-plan-name')).toContainText(confirmed.name);
  await expect(dialog.locator('#delete-confirmed-warning')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'キャンセル', exact: true })).toBeFocused();
  await dialog.getByRole('button', { name: 'キャンセル', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('#plans-list tbody tr')).toHaveCount(2);
  await page.locator('[data-plan-filter="confirmed"]').click();
  await page.getByRole('button', { name: 'この発注案を削除', exact: true }).click();
  await dialog.getByRole('button', { name: '削除する', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('#plans-count-confirmed')).toHaveText('0');
  await expect(page.getByRole('heading', { name: '該当する発注案はありません' })).toBeVisible();
  await expect(page.locator('#plan-detail')).toBeHidden();
  await page.getByRole('button', { name: '絞り込みを解除', exact: true }).click();
  await expect(page.locator('#plan-detail h2')).toHaveText(draft.name);
  await page.getByRole('button', { name: 'この発注案を削除', exact: true }).click();
  await expect(dialog.locator('#delete-confirmed-warning')).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.locator('#plans-list tbody tr')).toHaveCount(1);
  await page.getByRole('button', { name: 'この発注案を削除', exact: true }).click();
  await dialog.getByRole('button', { name: '削除する', exact: true }).click();
  await expect(page.getByRole('heading', { name: '発注案はまだありません' })).toBeVisible();
  await expect(page.locator('#notice')).toHaveText(`「${draft.name}」を削除しました。`);
  await expect(page.locator('#notice')).toBeHidden({ timeout: 6500 });
  await expect(page.locator('#plans-count-all')).toHaveText('0');
  expect(await (await request.get('/api/workspace')).json()).toEqual(before);
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-app-ready', 'true');
  await page.getByRole('button', { name: '保存した発注案', exact: true }).click();
  await expect(page.getByRole('heading', { name: '発注案はまだありません' })).toBeVisible();
  expect(await (await request.get('/api/plans')).json()).toEqual([]);
});
