import { fields, shellCommand } from '../src/lib/checkout.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSession, defaults, newItem, snippet } from '../src/lib/session.ts';
import { createServer } from 'node:http';
import { once } from 'node:events';
import Stripe from 'stripe';

const draft = defaults('http://localhost:5173/');
test('handle money exactly and omit empty optionals', () => {
	const result = buildSession({
		...draft,
		cancel: '',
		items: [{ ...newItem(), quantity: 3, amount: '1.15' }]
	});
	assert(result.ok);
	assert.equal(result.total, 345);
	assert.equal(result.session.line_items?.[0].price_data?.unit_amount, 115);
	assert.deepEqual(result.session.line_items?.[0].price_data?.product_data, {
		name: 'Studio membership'
	});
	assert(!('cancel_url' in result.session));
	assert(!('allowed_payment_method_types' in result.session));
});
test('reject invalid payloads before Stripe', () => {
	for (const value of [
		null,
		{},
		{ ...draft, stripe_secret: 'dummy' },
		{ ...draft, items: [] },
		{ ...draft, success: 'javascript:void(0)' },
		{ ...draft, mode: 'subscription', items: Array(21).fill(newItem()) },
		{ ...draft, mode: 'setup', method: 'card-klarna' }
	]) {
		assert.equal(buildSession(value).ok, false);
	}
	for (const patch of [
		{ quantity: 0 },
		{ quantity: 1.5 },
		{ name: ' ' },
		{ saved: true, price: 'prod_x' },
		{ amount: '1e5' },
		{ amount: '-5' },
		{ amount: '1.005' },
		{ image: 'not a URL' }
	]) {
		assert.equal(buildSession({ ...draft, items: [{ ...newItem(), ...patch }] }).ok, false);
	}
});
test('the generated example passes the JSON payload unchanged to the SDK', async () => {
	const result = buildSession({
		...draft,
		mode: 'subscription',
		items: [newItem('A "quote"\n$ { }'), { ...newItem(), saved: true, price: 'price_x' }]
	});
	assert(result.ok);
	const code = snippet(result.session, 'Node.js');
	const run = new Function(
		'Stripe',
		'process',
		'console',
		'return (async()=>{' + code.slice(code.indexOf('const key')) + '})()'
	);
	let input;
	class FakeStripe {
		checkout = {
			sessions: {
				create(params: unknown) {
					input = params;
					return { url: 'example' };
				}
			}
		};
	}
	await assert.rejects(
		run(FakeStripe, { env: { STRIPE_SECRET_KEY: 'sk_live_fake' } }, console),
		/test key/
	);
	await run(FakeStripe, { env: { STRIPE_SECRET_KEY: 'sk_test_fake' } }, { log() {} });
	assert.deepEqual(input, JSON.parse(snippet(result.session, 'JSON')));
});
test('Stripe SDK serializes the current Checkout API parameters to a local test server', async () => {
	const server = createServer(async (request, response) => {
		let body = '';
		for await (const chunk of request) body += chunk;
		response.setHeader('content-type', 'application/json');
		response.end(
			JSON.stringify({ url: 'https://checkout.stripe.com/test', path: request.url, body })
		);
	});
	server.listen(0, '127.0.0.1');
	await once(server, 'listening');
	try {
		const address = server.address();
		assert(address && typeof address !== 'string');
		const stripe = new Stripe('sk_test_fake', {
			host: '127.0.0.1',
			port: address.port,
			protocol: 'http',
			maxNetworkRetries: 0
		});
		for (const mode of ['setup', 'payment', 'subscription']) {
			const result = buildSession({ ...draft, mode, method: 'card' });
			assert(result.ok);
			const session = await stripe.checkout.sessions.create(result.session);
			const { path, body } = session as unknown as { path: string; body: string };
			assert.equal(path, '/v1/checkout/sessions');
			const params = new URLSearchParams(body);
			assert.deepEqual([...fields(result.session)].sort(), [...params].sort());
			assert.equal(Stripe.API_VERSION, '2026-11-18.endive');
			assert.equal(params.get('mode'), mode);
			assert.equal(params.get('allowed_payment_method_types[0]'), 'card');
			assert.equal(
				params.get('line_items[0][price_data][unit_amount]'),
				mode === 'setup' ? null : '2400'
			);
			assert.equal(
				params.get('line_items[0][price_data][recurring][interval]'),
				mode === 'subscription' ? 'month' : null
			);
		}
	} finally {
		server.close();
	}
});

test('switching modes ignores incomplete controls that disappear', () => {
	const result = buildSession({
		...draft,
		mode: 'setup',
		items: [{ ...newItem(), quantity: null }]
	});
	assert(result.ok);
	assert.equal(result.session.currency, 'usd');
	assert(!('line_items' in result.session));
	assert.equal(
		buildSession({ ...draft, items: [{ ...newItem(), name: '', saved: true, price: 'price_abc' }] })
			.ok,
		true
	);
});

test('quote Stripe Shell arguments and keep pasted commands to one line', () => {
	const cmd = shellCommand({
		mode: 'payment',
		success_url: "https://example.com/a'b?x=1&y=2",
		metadata: { text: 'one\ntwo' }
	});
	assert.ok(
		cmd.startsWith('stripe checkout sessions create --stripe-version ' + Stripe.API_VERSION)
	);
	assert.ok(cmd.includes("'success_url=https://example.com/a'\\''b?x=1&y=2'"));
	assert.ok(cmd.includes("'metadata[text]=one two'"));
	assert.equal(cmd.split('\n').length, 1);
});
