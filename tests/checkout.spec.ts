import { test, expect, type Locator } from '@playwright/test';
// Exercise keyboard activation on WebKit and pointer activation on Chromium and Firefox.
async function activate(control: Locator) {
	if (test.info().project.name === 'webkit') await control.press('Enter');
	else await control.click();
}

for (const path of ['/', '/embed']) {
	test('build all modes without a key at ' + path, async ({ page }) => {
		await page.goto(path);
		await expect(page.getByRole('button', { name: 'Try test checkout' })).toBeEnabled();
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
	await expect(page.getByRole('button', { name: 'Try test checkout' })).toBeEnabled();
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
	await expect(page.getByRole('button', { name: 'Try test checkout' })).toBeEnabled();
	await page.getByLabel('Product name').fill('Bob\'s "studio"');
	await activate(page.getByRole('button', { name: 'Copy code' }));
	await expect(page.locator('body')).toHaveAttribute(
		'data-copied',
		await page.locator('pre').innerText()
	);
	await activate(page.getByRole('button', { name: 'JSON' }));
	await expect(page.getByRole('button', { name: 'Copy code' })).toBeEnabled();
});

const api = 'https://api.stripe.com/v1/checkout/sessions';
const key = 'rk_test_' + 'placeholderOnly123';
const testSession = {
	livemode: false,
	id: 'cs_test_example',
	url: 'https://checkout.stripe.com/c/pay/cs_test_example#sample'
};

test('create one sandbox session directly and open the returned hosted checkout', async ({
	page
}) => {
	const posts: string[] = [];
	await page.route(api, async (route) => {
		const req = route.request();
		posts.push(req.url());
		expect(req.headers().authorization).toBe('Bearer ' + key);
		expect(req.headers()['idempotency-key']).toBeTruthy();
		expect(req.headers().referer).toBeUndefined();
		const data = new URLSearchParams(req.postData()!);
		expect(data.get('mode')).toBe('subscription');
		expect(data.get('line_items[0][price_data][recurring][interval]')).toBe('month');
		expect(data.get('line_items[0][price_data][product_data][name]')).toBe("Bob's & Co");
		expect(req.postData()).not.toContain(key);
		await route.fulfill({ json: testSession });
	});
	await page.route('https://checkout.stripe.com/**', (route) =>
		route.fulfill({ contentType: 'text/html', body: 'Hosted test checkout' })
	);
	page.on('request', (request) => {
		if (request.method() === 'POST') expect(request.url()).toBe(api);
	});
	await page.goto('/');
	await expect(page.getByRole('button', { name: 'Try test checkout' })).toBeEnabled();
	await activate(page.getByRole('button', { name: 'Subscription' }));
	await page.getByLabel('Product name').fill("Bob's & Co");
	await activate(page.getByRole('button', { name: 'Try test checkout' }));
	await page.getByLabel('Restricted test key').fill(key);
	await activate(page.getByRole('button', { name: 'Open Stripe Checkout' }));
	await expect(page).toHaveURL(testSession.url);
	expect(posts).toEqual([api]);
});

test('reject unsafe keys, clear the input, redact errors and refuse unsafe checkout URLs', async ({
	page
}) => {
	let count = 0;
	await page.route(api, async (route) => {
		count++;
		if (count === 1) await route.fulfill({ status: 401, json: { error: { message: key } } });
		else
			await route.fulfill({
				json:
					count === 2
						? { ...testSession, livemode: true }
						: { ...testSession, url: 'https://example.org/c/pay/cs_test_example' }
			});
	});
	await page.goto('/');
	await expect(page.getByRole('button', { name: 'Try test checkout' })).toBeEnabled();
	await activate(page.getByRole('button', { name: 'Try test checkout' }));
	const input = page.getByLabel('Restricted test key');
	const submit = page.getByRole('button', { name: 'Open Stripe Checkout' });
	for (const k of ['sk_live_', 'rk_live_', 'pk_test_', 'sk_test_']) {
		await input.fill(k + 'unusableTestValue');
		await activate(submit);
		await expect(input).toHaveValue('');
		await expect(page.getByRole('alert')).toContainText('blocked');
	}
	expect(count).toBe(0);
	for (const [i, msg] of ['Stripe rejected', 'Expected a Stripe', 'Expected a Stripe'].entries()) {
		await input.fill(key);
		await activate(submit);
		await expect.poll(() => count).toBe(i + 1);
		await expect(submit).toBeEnabled();
		await expect(page.getByRole('alert')).toContainText(msg);
		await expect(input).toHaveValue('');
		await expect(page.locator('body')).not.toContainText(key);
	}
	expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain(
		key
	);
	await activate(page.getByRole('button', { name: 'Use Stripe Shell' }));
	await expect(page.locator('pre')).toContainText('stripe checkout sessions create');
	await expect(page.locator('pre')).toContainText('line_items[0][price_data][unit_amount]=2400');
});

test('a framed builder hands the current cart to a standalone tab without a key field in the frame', async ({
	page,
	context,
	baseURL
}) => {
	await page.route('/embed-test', (r) =>
		r.fulfill({ contentType: 'text/html', body: '<iframe src="' + baseURL + '/embed"></iframe>' })
	);
	await page.goto('/embed-test');
	const frame = page.frameLocator('iframe');
	await expect(frame.getByRole('button', { name: /Try test checkout/ })).toBeEnabled();
	await frame.getByLabel('Product name').fill('Test cart 123');
	const popup = context.waitForEvent('page');
	await activate(frame.getByRole('button', { name: /Try test checkout/ }));
	const standalone = await popup;
	await expect(standalone.getByRole('dialog')).toBeVisible();
	await expect(standalone.getByLabel('Product name')).toHaveValue('Test cart 123');
	await expect(frame.locator('input[type=password]')).toHaveCount(0);
	expect(standalone.url()).not.toContain('cart');
});
