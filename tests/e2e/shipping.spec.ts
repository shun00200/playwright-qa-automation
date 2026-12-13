import { test, expect } from './fixtures';

test('E2E-007: shipping conditions drive read-only totals and persist independently of saved plans', async ({ page, request }) => {
  const before = await (await request.get('/api/workspace')).json();
  const saved = await request.post('/api/plans', { data: {
    workspace: before.workspace, name: '条件変更前の発注案', reason: '当初の見積条件で保存。',
  } });
  expect(saved.status()).toBe(201);
  const originalPlan = await saved.json();
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-app-ready', 'true');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('商品仕入れ');
  await page.getByRole('tab', { name: '送料・注文条件', exact: true }).click();
  const form = page.locator('#shipping-form');
  const fee = form.getByRole('spinbutton', { name: '瀬戸窯元商会 通常送料', exact: true });
  const threshold = form.getByRole('spinbutton', { name: '瀬戸窯元商会 送料無料ライン', exact: true });
  const minimum = form.getByRole('spinbutton', { name: '瀬戸窯元商会 最低注文金額', exact: true });
  const save = form.getByRole('button', { name: '送料・注文条件を保存・再計算', exact: true });
  const row = page.locator('#summary-panel tbody tr').filter({ hasText: '瀬戸窯元商会' });

  await fee.fill('800');
  await threshold.fill('40000');
  await minimum.fill('25000');
  await expect(page.locator('#save-status')).toHaveText('変更あり（未保存）');
  await save.click();
  await expect(page.locator('#save-status')).toHaveText('PCに保存済み');
  await page.screenshot({ path: 'artifacts/ui-shipping-conditions.png', fullPage: true });
  await page.getByRole('tab', { name: '仕入先別集計', exact: true }).click();
  await expect(row.locator('td')).toHaveText(['瀬戸窯元商会', '2品目', '¥22,740', '¥800', '¥23,540', '¥25,000', '¥40,000', '最低注文未達']);
  await expect(page.locator('#summary-panel input')).toHaveCount(0);
  await expect(page.locator('#issues')).toContainText('最低注文金額まで2260円不足');
  const persisted = await (await request.get('/api/workspace')).json();
  expect(persisted.workspace.suppliers['瀬戸窯元商会']).toEqual({ shippingFee: 800, freeThreshold: 40000, minOrder: 25000 });
  expect(persisted.workspace.items).toEqual(before.workspace.items);

  // Changing tabs applies pending conditions without losing them; the header saves them too.
  await page.getByRole('tab', { name: '送料・注文条件', exact: true }).click();
  await threshold.fill('22740');
  await minimum.fill('0');
  await page.getByRole('tab', { name: '仕入先別集計', exact: true }).click();
  await expect(row.locator('td').nth(3)).toHaveText('¥0');
  await expect(row.locator('td').last()).toHaveText('送料無料');
  await page.getByRole('button', { name: '作業内容を保存', exact: true }).click();
  await expect(page.locator('#save-status')).toHaveText('PCに保存済み');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-app-ready', 'true');
  await page.getByRole('tab', { name: '送料・注文条件', exact: true }).click();
  await expect(threshold).toHaveValue('22740');
  await expect(minimum).toHaveValue('0');

  // Empty is unknown, while zero is an explicit amount.
  await fee.fill('');
  await threshold.fill('40000');
  await save.click();
  await expect(page.locator('#save-status')).toHaveText('PCに保存済み');
  await page.getByRole('tab', { name: '仕入先別集計', exact: true }).click();
  await expect(row.locator('td').nth(3)).toHaveText('未確認');
  await expect(row.locator('td').last()).toHaveText('条件未確認');
  await page.getByRole('button', { name: '商品・仕入先', exact: true }).click();
  const master = page.locator('#supplier-fields');
  await expect(master.getByLabel('瀬戸窯元商会 通常送料', { exact: true })).toHaveValue('');
  await expect(master.getByLabel('瀬戸窯元商会 送料無料ライン', { exact: true })).toHaveValue('40000');
  await master.getByLabel('瀬戸窯元商会 通常送料', { exact: true }).fill('0');
  await master.getByLabel('瀬戸窯元商会 送料無料ライン', { exact: true }).fill('0');
  await page.getByRole('button', { name: '条件を保存・再計算', exact: true }).click();
  await expect(page.locator('#notice')).toContainText('見積条件を保存しました');
  await page.getByRole('button', { name: '仕入れ比較', exact: true }).click();
  await page.getByRole('tab', { name: '送料・注文条件', exact: true }).click();
  await expect(fee).toHaveValue('0');
  await expect(threshold).toHaveValue('0');
  expect((await (await request.get('/api/plans')).json())[0]).toEqual(originalPlan);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: 'artifacts/ui-mobile-shipping.png', fullPage: true });
});

test('E2E-008: completion notices expire five seconds after the latest message and errors stay visible', async ({ page, request }) => {
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-app-ready', 'true');
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 1000));
  const save = page.getByRole('button', { name: '作業内容を保存', exact: true });
  const notice = page.locator('#notice');
  await save.click();
  await expect(notice).toHaveText('作業内容をPC内に保存しました。');
  await page.clock.fastForward(4000);
  await page.getByRole('tab', { name: '送料・注文条件', exact: true }).click();
  await page.getByRole('button', { name: '送料・注文条件を保存・再計算', exact: true }).click();
  await expect(notice).toHaveText('送料・注文条件を保存しました。仕入先別集計に反映しました。');
  await page.clock.fastForward(1000);
  await expect(notice).toBeVisible();
  await page.clock.fastForward(3999);
  await expect(notice).toBeVisible();
  await page.clock.fastForward(1);
  await expect(notice).toBeHidden();

  await save.click();
  await expect(notice).toHaveText('作業内容をPC内に保存しました。');
  const fee = page.locator('#shipping-form').getByLabel('瀬戸窯元商会 通常送料', { exact: true });
  await fee.fill('-1');
  await save.click();
  await expect(notice).toHaveClass('error');
  await expect(notice).toContainText('整数');
  await page.clock.fastForward(10000);
  await expect(notice).toBeVisible();
  expect((await (await request.get('/api/workspace')).json()).workspace.suppliers['瀬戸窯元商会'].shippingFee).toBe(1200);
  await fee.fill('0');
  await save.click();
  await expect(notice).not.toHaveClass('error');
  await expect(page.locator('#save-status')).toHaveText('PCに保存済み');
  await page.clock.fastForward(5000);
  await expect(notice).toBeHidden();
});
