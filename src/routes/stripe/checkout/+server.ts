import { STRIPE_SECRET_KEY } from '$app/env/private';
import { dev } from '$app/env';
import { json } from '@sveltejs/kit';
import Stripe from 'stripe';
import { buildSession } from '#lib/session.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, url }) => {
	const fail = (error: string, status = 400) => json({ error }, { status });
	if (!dev || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
		return fail('Test checkout is only available in local development.', 403);
	if (
		request.headers.get('origin') !== url.origin ||
		!request.headers.get('content-type')?.startsWith('application/json')
	)
		return fail('Submit the form from this playground.', 403);
	const key = STRIPE_SECRET_KEY;
	if (!key?.startsWith('sk_test_'))
		return fail('Set STRIPE_SECRET_KEY to a test key in .env.local and restart the dev server.');
	const result = buildSession(await request.json().catch(() => null));
	if (!result.ok) return fail(result.error);
	try {
		const session = await new Stripe(key).checkout.sessions.create(result.session);
		if (!session.url || session.livemode)
			return fail('Stripe did not return a test Checkout URL.', 502);
		return json({ url: session.url }, { headers: { 'cache-control': 'no-store' } });
	} catch (error) {
		if (error instanceof Stripe.errors.StripeInvalidRequestError) {
			return fail(
				'Stripe rejected the request. Check prices, currency and payment method eligibility for this account.'
			);
		}
		return fail('Stripe could not start Checkout. Check the test key and try again.', 502);
	}
};
