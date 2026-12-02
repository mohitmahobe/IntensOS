import { expect, test } from '@playwright/test';

test.describe('IntentOS Critical Browser Workflows', () => {
  test('Try Demo login -> Demos 1, 3, 4, 5 -> All Navigation Routes -> Demo 2 RBAC Denial', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'IntentOS' })).toBeVisible();

    // Sign in via Try Demo (MANAGER)
    await page.getByRole('button', { name: /Marcus Sterling/i }).click();
    await page.waitForURL('**/command-center');

    // Demo 1: Multi-step failed payments workflow + CSV export
    await page.getByRole('button', { name: /Demo 1/i }).click();
    await expect(page.getByText('Verification: verified')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('button', { name: /Download CSV/i })).toBeVisible();

    // Demo 3: Failure detection & recovery suggestion
    await page.getByRole('button', { name: /Demo 3/i }).click();
    await expect(page.getByText(/NOT_FOUND/i).first()).toBeVisible({ timeout: 10_000 });

    // Demo 4: Clarification
    await page.getByRole('button', { name: /Demo 4/i }).click();
    await expect(page.getByText('Clarification Required')).toBeVisible();

    // Demo 5: Inventory update -> Approval Gate -> Verified
    await page.getByRole('button', { name: /Demo 2 \/ 5/i }).click();
    await expect(page.getByText(/Explicit Confirmation Required/i)).toBeVisible();
    await page.getByRole('button', { name: /Approve & Execute/i }).click();
    await expect(page.getByText(/Inventory updated and verified successfully/i).first()).toBeVisible({
      timeout: 15_000,
    });

    // Verify all primary navigation pages load cleanly
    for (const label of [
      'Overview',
      'Workflows',
      'Products',
      'Transactions',
      'Analytics & Reports',
      'Execution History',
      'Team & Permissions',
      'Settings',
    ]) {
      await page.getByRole('link', { name: label }).click();
      await expect(page.locator('main')).toBeVisible();
    }

    // Sign out and test Demo 2 as ANALYST (RBAC block)
    await page.getByRole('button', { name: 'Sign out' }).click();
    await page.waitForURL('**/login');
    await page.getByRole('button', { name: /Priya Nair/i }).click();
    await page.waitForURL('**/command-center');

    await page.getByRole('button', { name: /Demo 2 \/ 5/i }).click();
    await expect(page.getByText(/FORBIDDEN/i).first()).toBeVisible({ timeout: 10_000 });

    // Only allow expected 403/404 network error logs if any, filter out browser network noise
    const unexpected = consoleErrors.filter(
      (e) => !e.includes('favicon') && !e.includes('403') && !e.includes('404')
    );
    expect(unexpected).toEqual([]);
  });
});
