import { z } from 'zod';
import type Stripe from 'stripe';

export const modes = { payment: 'Payment', subscription: 'Subscription', setup: 'Setup' } as const;
export const currencies = [
	'usd',
	'eur',
	'gbp',
	'cad',
	'aud',
	'jpy',
	'inr',
	'nzd',
	'sgd',
	'chf',
	'brl',
	'mxn'
] as const;
const product = z.object({
	name: z.string().trim(),
	quantity: z
		.number('Enter a quantity.')
		.int('Enter a whole quantity.')
		.min(1, 'Quantity must be at least 1.')
		.max(999999),
	amount: z.string().trim(),
	description: z.string().trim(),
	image: z.string().trim(),
	saved: z.boolean(),
	price: z.string().trim()
});
const form = z.strictObject({
	mode: z.enum(['payment', 'setup', 'subscription']),
	currency: z.enum(currencies),
	interval: z.enum(['day', 'week', 'month', 'year']),
	method: z.enum(['automatic', 'card', 'card-link', 'card-klarna']),
	items: z.array(product).max(100),
	success: z.url({ protocol: /^https?$/, error: 'Enter an absolute HTTP or HTTPS success URL.' }),
	cancel: z.union(
		[z.literal(''), z.url({ protocol: /^https?$/ })],
		'Enter an absolute HTTP or HTTPS cancel URL or leave it empty.'
	)
});

export type Draft = z.infer<typeof form>;
export function newItem(name = 'Studio membership') {
	return { name, quantity: 1, amount: '24', description: '', image: '', saved: false, price: '' };
}
export function defaults(base: string): Draft {
	return {
		mode: 'payment',
		currency: 'usd',
		interval: 'month',
		method: 'automatic',
		items: [newItem()],
		success: base + '?success=true',
		cancel: base + '?cancel=true'
	};
}

export type Session = Stripe.Checkout.SessionCreateParams;
type Result = { ok: true; session: Session; total: number | null } | { ok: false; error: string };
function invalid(error: string): Result {
	return { ok: false, error };
}

export function buildSession(value: unknown): Result {
	// Hidden fields from another mode must not invalidate an otherwise valid request.
	const active =
		typeof value === 'object' && value && 'mode' in value && value.mode === 'setup'
			? { ...value, items: [] }
			: value;
	const parsed = form.safeParse(active);
	if (!parsed.success) {
		const issue = parsed.error.issues[0];
		const prefix =
			issue.path[0] === 'items' && typeof issue.path[1] === 'number'
				? 'Item ' + (issue.path[1] + 1) + '. '
				: '';
		return invalid(prefix + issue.message);
	}
	const { mode, currency, items, interval, success, cancel, method } = parsed.data;
	const session: Session = { mode };
	if (method === 'card-klarna' && mode !== 'payment')
		return invalid('Choose another payment method for this mode.');
	if (method !== 'automatic')
		session.allowed_payment_method_types =
			method === 'card' ? ['card'] : method === 'card-link' ? ['card', 'link'] : ['card', 'klarna'];
	let total: number | null = 0;
	if (mode === 'setup') {
		session.currency = currency;
		total = null;
	} else {
		if (!items.length) return invalid('Add at least one item.');
		if (mode === 'subscription' && items.length > 20)
			return invalid('Use at most 20 recurring items.');
		session.line_items = [];
		for (const [index, item] of items.entries()) {
			const prefix = 'Item ' + (index + 1) + '. ';
			const { price, quantity, name, description, image, amount } = item;
			if (item.saved) {
				if (!/^price_[a-zA-Z0-9_]+$/.test(price))
					return invalid(prefix + 'Enter a Stripe Price ID starting with price_.');
				session.line_items.push({ price, quantity });
				total = null;
				continue;
			}
			if (name.length > 200 || description.length > 500)
				return invalid(prefix + 'Use a name up to 200 characters and a description up to 500.');
			if (!name) return invalid(prefix + 'Enter a product name.');
			if (image && !z.url({ protocol: /^https$/ }).safeParse(image).success)
				return invalid(prefix + 'Use an HTTPS image URL.');
			const zero = currency === 'jpy';
			if (!(zero ? /^\d+$/ : /^\d+(\.\d{1,2})?$/).test(amount))
				return invalid(
					prefix +
						(zero ? 'Enter a whole yen amount.' : 'Enter a price with up to two decimal places.')
				);
			const [whole, fraction = ''] = amount.split('.');
			const unit_amount = zero ? Number(whole) : Number(whole + fraction.padEnd(2, '0'));
			if (unit_amount < 1 || unit_amount * quantity > 99999999)
				return invalid(
					prefix + 'Use a positive price and keep the line total under 100 million minor units.'
				);
			if (total !== null) total += unit_amount * quantity;
			session.line_items.push({
				price_data: {
					currency,
					unit_amount,
					product_data: {
						name,
						...(description && { description }),
						...(image && { images: [image] })
					},
					...(mode === 'subscription' && { recurring: { interval } })
				},
				quantity
			});
		}
		if (total !== null && total > 99999999)
			return invalid('Reduce the order total below 100 million minor units.');
	}
	session.success_url = success;
	if (cancel) session.cancel_url = cancel;
	return { ok: true, session, total };
}

export function snippet(session: Session, format: 'Node.js' | 'JSON') {
	const json = JSON.stringify(session, null, 2);
	if (format === 'JSON') return json;
	return `import Stripe from 'stripe';

const key = process.env.STRIPE_SECRET_KEY;
if (!key?.startsWith('sk_test_')) {
  throw new Error('Set a Stripe test key');
}
const stripe = new Stripe(key);
const session = await stripe.checkout.sessions.create(${json});

console.log(session.url);`;
}
