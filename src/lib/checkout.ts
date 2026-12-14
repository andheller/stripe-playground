import type { Session } from './session.ts';

export class CheckoutError extends Error {}

const version = '2026-11-18.endive';

// Match the indexed form fields produced by stripe-node for our Session parameters.
export function fields(session: Session) {
	const params = new URLSearchParams();
	function append(value: unknown, name: string) {
		if (value == null) return;
		if (typeof value === 'object') {
			for (const [key, child] of Object.entries(value))
				append(child, name ? name + '[' + key + ']' : key);
		} else params.append(name, String(value));
	}
	append(session, '');
	return params;
}

export function shellCommand(session: Session) {
	const parts = ['stripe checkout sessions create --stripe-version ' + version];
	for (const [name, value] of fields(session)) {
		// Keep pasted text on a single line. Quote each argument even for nested array fields.

		const safe = value.replace(/[\p{Cc}\u2028\u2029]/gu, ' ').replaceAll("'", "'\\''");
		parts.push("-d '" + name + '=' + safe + "'");
	}
	return parts.join(' ');
}

export const validKey = (key: string) => /^rk_test_[A-Za-z0-9]{12,}$/.test(key);
export const keyHelp =
	'Use a restricted sandbox key beginning with rk_test_. Live, publishable and unrestricted keys are blocked.';

export async function createCheckout(
	session: Session,
	key: string,
	id: string,
	signal: AbortSignal
) {
	if (!validKey(key)) throw new CheckoutError(keyHelp);
	const response = await fetch('https://api.stripe.com/v1/checkout/sessions', {
		method: 'POST',
		credentials: 'omit',
		referrerPolicy: 'no-referrer',
		cache: 'no-store',
		redirect: 'error',
		signal,
		headers: { Authorization: 'Bearer ' + key, 'Stripe-Version': version, 'Idempotency-Key': id },
		body: fields(session)
	});
	// Stripe errors can echo part of a key. Never forward raw response text.
	if (response.status === 401)
		throw new CheckoutError(
			'Stripe rejected the sandbox key. Check that it is valid and unexpired.'
		);
	if (response.status === 403)
		throw new CheckoutError(
			'Check that this restricted key has Checkout Sessions write access, or use Stripe Shell.'
		);
	if (response.status === 429)
		throw new CheckoutError('Stripe rate limited this request. Wait before retrying.');
	if (!response.ok)
		throw new CheckoutError(
			'Stripe could not create this session. Check prices, currency and payment methods in your sandbox or use Stripe Shell.'
		);
	const data = await response.json();
	const url = URL.parse(data?.url);
	if (
		data?.livemode !== false ||
		typeof data.id !== 'string' ||
		!data.id.startsWith('cs_test_') ||
		!url ||
		url.origin !== 'https://checkout.stripe.com' ||
		url.username ||
		url.password ||
		url.pathname !== '/c/pay/' + data.id
	) {
		throw new CheckoutError(
			'Expected a Stripe-hosted test session. Check your sandbox before retrying.'
		);
	}
	return url.href;
}
