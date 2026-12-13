import { test, expect } from './fixtures';

// Case: specs/purchasing.md#e2e-001
test('E2E-001: quantity recalculation persists after reload', async ({ page }) => {
  await test.step('Open the real application and wait for Univer', async () => {
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-app-ready', 'true');
    await expect(page.locator('#univer canvas:visible').first()).toBeVisible();
    await expect(page.locator('#kpis .kpi').filter({ hasText: '送料込み総額' }).locator('strong'))
      .toHaveText('¥63,160');
  });

  await test.step('Set the fixture lot size to 12 through the master screen', async () => {
    await page.getByRole('button', { name: '商品・仕入先', exact: true }).click();
    await page.getByRole('spinbutton', { name: 'ZK-104 瀬戸窯元商会 発注単位', exact: true }).fill('12');
    await page.getByRole('button', { name: '条件を保存・再計算', exact: true }).click();
    await expect(page.locator('#notice')).toHaveText('見積条件を保存しました。保存済みの発注案は変更していません。');
    await page.getByRole('button', { name: '仕入れ比較', exact: true }).click();
  });

  const total = page.locator('#kpis .kpi').filter({ hasText: '送料込み総額' }).locator('strong');
  const surplus = page.locator('#kpis .kpi').filter({ hasText: '余剰' }).locator('strong');

  await test.step('Change required quantity to 25 and check hand-calculated totals', async () => {
    await page.getByText('フォームで仕入条件を編集', { exact: true }).click();
    await page.getByRole('combobox', { name: '商品', exact: true }).selectOption({ label: 'ZK-104 美濃焼 マグカップ 280ml（白釉）' });
    await page.getByRole('spinbutton', { name: '必要数', exact: true }).fill('25');
    await page.getByRole('button', { name: '表に反映', exact: true }).click();
    await expect(total).toHaveText('¥70,120');
    await expect(surplus).toHaveText('11個');
    await expect(page.locator('#save-status')).toHaveText('変更あり（未保存）');
  });

  await test.step('Save via the UI and verify the persisted item values', async () => {
    const savedResponse = page.waitForResponse((response) =>
      response.url().endsWith('/api/workspace') && response.request().method() === 'PUT');
    await page.getByRole('button', { name: '作業内容を保存', exact: true }).click();
    const response = await savedResponse;
    expect(response.status()).toBe(200);
    const saved = await response.json();
    expect(saved.result.rows.find((row: { code: string }) => row.code === 'ZK-104'))
      .toMatchObject({ requiredQty: 25, lot: 12, orderQty: 36, surplus: 11, goods: 20_880 });
    await expect(page.locator('#save-status')).toHaveText('PCに保存済み');
  });

  await test.step('Reload from SQLite and verify the restored UI and response', async () => {
    const restoredResponse = page.waitForResponse((response) =>
      response.url().endsWith('/api/workspace') && response.request().method() === 'GET');
    await page.reload();
    const response = await restoredResponse;
    expect(response.status()).toBe(200);
    const restored = await response.json();
    expect(restored.result.rows.find((row: { code: string }) => row.code === 'ZK-104'))
      .toMatchObject({ requiredQty: 25, lot: 12, orderQty: 36, surplus: 11, goods: 20_880 });
    await expect(page.locator('html')).toHaveAttribute('data-app-ready', 'true');
    await expect(page.locator('#univer canvas:visible').first()).toBeVisible();
    await page.getByText('フォームで仕入条件を編集', { exact: true }).click();
    await expect(page.getByRole('spinbutton', { name: '必要数', exact: true })).toHaveValue('25');
    await expect(total).toHaveText('¥70,120');
    await expect(surplus).toHaveText('11個');
    await expect(page.locator('#save-status')).toHaveText('PCに保存済み');
  });
});
