import { test, expect, type Locator } from '@playwright/test';
// Exercise keyboard activation on WebKit and pointer activation on Chromium and Firefox.
async function activate(control: Locator) {
	if (test.info().project.name === 'webkit') await control.press('Enter');
	else await control.click();
}

for (const path of ['/', '/embed']) {
	test('build all modes without a key at ' + path, async ({ page }) => {
		await page.goto(path);
		const code = page.locator('pre');
		await expect(code).toContainText('console.log(session.url)');
		await expect(page.locator('input[type=password]')).toHaveCount(0);
		await activate(page.getByRole('button', { name: 'JSON' }));
		await page.getByLabel('Product name').fill('Coffee "club"');
		await page.getByLabel('Unit price').fill('12.34');
		await page.getByLabel('Quantity').fill('3');
		await expect(page.getByText('$37.02')).toBeVisible();
		await activate(page.getByRole('button', { name: 'Subscription' }));
		await page.getByLabel('Billing interval').selectOption('year');
		await page.getByLabel('Payment methods').selectOption('card');
		await expect(code).toContainText('"year"');
		const json = JSON.parse(await code.innerText());
		expect(json.line_items[0]).toMatchObject({
			quantity: 3,
			price_data: {
				unit_amount: 1234,
				recurring: { interval: 'year' },
				product_data: { name: 'Coffee "club"' }
			}
		});
		expect(json.allowed_payment_method_types).toEqual(['card']);
		await activate(page.getByRole('button', { name: 'Setup' }));
		await expect(code).not.toContainText('line_items');
		await expect(code).toContainText('"currency": "usd"');
		await expect(page.getByLabel('Quantity')).toHaveCount(0);
		await activate(page.getByRole('button', { name: 'Payment', exact: true }));
		await expect(code).not.toContainText('recurring');
		await activate(page.getByText('+ Add item'));
		await activate(page.getByRole('button', { name: 'Price ID' }).last());
		await expect(page.getByRole('button', { name: 'Copy code' })).toBeDisabled();
		await page.getByLabel('Stripe Price ID').fill('price_abc');
		await expect(code).toContainText('"price": "price_abc"');
		await expect(page.getByText('Calculated by Stripe')).toBeVisible();
		await activate(page.getByLabel('Remove item 1'));
		await expect(code).not.toContainText('price_data');
		await activate(page.getByRole('button', { name: 'Reset' }));
		await expect(code).toContainText('2400');
	});
}
test('mobile layout, validation and return URL defaults', async ({ page }) => {
	await page.setViewportSize({ width: 375, height: 800 });
	await page.goto('/?cancel=true');
	await activate(page.getByText('Return URLs'));
	await expect(page.getByLabel('Success URL')).toHaveValue(/^[^?]+\?success=true$/);
	await page.getByLabel('Success URL').fill('invalid');
	await expect(page.getByRole('alert')).toContainText('success URL');
	await page.getByLabel('Success URL').fill('https://example.com/success');
	await page.getByLabel('Cancel URL').fill('');
	await expect(page.locator('pre')).not.toContainText('cancel_url');
	await page.getByLabel('Currency').selectOption('jpy');
	await page.getByLabel('Unit price').fill('23.25');
	await expect(page.getByRole('alert')).toContainText('whole yen');
	await page.getByLabel('Unit price').fill('1234');
	await expect(page.locator('pre')).toContainText('1234');
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
});
test('production cannot create sessions', async ({ request }) => {
	const response = await request.post('/stripe/checkout', { data: { mode: 'payment' } });
	expect(response.status()).toBe(403);
});

test('the clipboard gets the exact request, including escaped strings', async ({ page }) => {
	await page.addInitScript(() => {
		Object.defineProperty(navigator, 'clipboard', {
			value: {
				writeText(text: string) {
					document.body.dataset.copied = text;
				}
			}
		});
	});
	await page.goto('/');
	await page.getByLabel('Product name').fill('Bob\'s "studio"');
	await activate(page.getByRole('button', { name: 'Copy code' }));
	await expect(page.locator('body')).toHaveAttribute(
		'data-copied',
		await page.locator('pre').innerText()
	);
	await activate(page.getByRole('button', { name: 'JSON' }));
	await expect(page.getByRole('button', { name: 'Copy code' })).toBeEnabled();
});
