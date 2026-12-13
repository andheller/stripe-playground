<script lang="ts">
	import { dev } from '$app/env';
	import { page } from '$app/state';
	import {
		buildSession,
		defaults,
		newItem,
		currencies,
		modes,
		snippet,
		type Draft
	} from './session.ts';

	let { embed = false } = $props();
	const base = page.url.origin + page.url.pathname;
	let draft = $state(defaults(base));
	let format = $state<'Node.js' | 'JSON'>('Node.js');
	let result = $derived(buildSession(draft));
	let code = $derived(result.ok ? snippet(result.session, format) : '');
	let copiedCode = $state('');
	let copied = $state('');
	let failure = $state('');
	let pending = $state(false);
	function codeToken(token: string) {
		return /^\d/.test(token) ? 'text-orange-300' : 'text-teal-200';
	}
	let copyTimer: ReturnType<typeof setTimeout>;
	let total = $derived.by(() => {
		if (!result.ok) return 'Check your inputs';
		if (draft.mode === 'setup') return 'No charge';
		if (result.total === null) return 'Calculated by Stripe';
		const amount = result.total / (draft.currency === 'jpy' ? 1 : 100);
		return (
			new Intl.NumberFormat('en-US', { style: 'currency', currency: draft.currency }).format(
				amount
			) + (draft.mode === 'subscription' ? ' / ' + draft.interval : '')
		);
	});
	function setMode(mode: Draft['mode']) {
		draft.mode = mode;
		if (mode !== 'payment' && draft.method === 'card-klarna') draft.method = 'automatic';
		failure = '';
	}
	async function copy() {
		copiedCode = code;
		try {
			await navigator.clipboard.writeText(code);
			copied = 'Copied';
		} catch {
			copied = 'Select code manually';
		}
		clearTimeout(copyTimer);
		copyTimer = setTimeout(() => (copied = ''), 1800);
	}
	async function checkout() {
		if (!result.ok || pending) return;
		pending = true;
		failure = '';
		try {
			const response = await fetch('/stripe/checkout', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(draft)
			});
			const body = await response.json();
			if (!response.ok) {
				failure = body.error;
				return;
			}
			window.location.assign(body.url);
		} catch {
			failure = 'Could not reach the checkout server. Please retry.';
		} finally {
			pending = false;
		}
	}
</script>

<main
	class="isolate mx-auto max-w-6xl px-4 pb-12 antialiased sm:px-8 {embed
		? 'pt-4'
		: 'pt-10 sm:pt-14'}"
>
	{#if !embed}
		<header class="mb-9 flex flex-wrap items-center justify-between gap-5">
			<div>
				<h1 class="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
					Stripe Checkout Playground
				</h1>
				<p class="mt-3 text-pretty text-slate-600">
					Build a hosted Checkout Session and copy the server code. No API key needed.
				</p>
			</div>
			<a
				class="font-medium sm:text-sm"
				href="https://docs.stripe.com/api/checkout/sessions/create"
				target="_blank"
				rel="noreferrer"
			>
				API reference ↗
			</a>
		</header>
	{/if}
	{#if page.url.searchParams.get('success') === 'true'}
		<p role="status" class="mb-6 rounded-lg bg-violet-50 p-4">
			Returned to the success URL. Verify the session in your Stripe sandbox before treating it as
			paid.
		</p>
	{:else if page.url.searchParams.get('cancel') === 'true'}
		<p role="status" class="mb-6 rounded-lg bg-slate-100 p-4">
			Returned to the cancel URL. You can build another test session.
		</p>
	{/if}
	<div class="grid items-start gap-8 lg:grid-cols-[10fr_11fr] lg:gap-12">
		<div class="min-w-0 space-y-6 sm:text-sm">
			<section>
				<div class="flex items-center justify-between">
					<h2 class="group-title">Checkout mode</h2>
					<button
						type="button"
						class="secondary"
						onclick={() => {
							draft = defaults(base);
							failure = '';
						}}
					>
						Reset
					</button>
				</div>
				<div
					class="mt-3 grid grid-cols-3 rounded-xl bg-slate-100 p-1"
					role="group"
					aria-label="Checkout mode"
				>
					{#each Object.entries(modes) as [key, label] (key)}
						<button
							type="button"
							class="rounded-lg py-2 text-sm font-medium text-slate-600 hover:text-violet-900 aria-pressed:bg-white aria-pressed:text-violet-800 aria-pressed:shadow-sm"
							aria-pressed={draft.mode === key}
							onclick={() => setMode(key as Draft['mode'])}
						>
							{label}
						</button>
					{/each}
				</div>
				<p class="mt-3 text-pretty text-slate-600">
					{#if draft.mode === 'setup'}Save a payment method for later without charging the customer.
					{:else if draft.mode === 'subscription'}Charge on a schedule. Use recurring Price IDs with
						the same interval.
					{:else}Collect a one-time payment for one or more items.{/if}
				</p>
			</section>

			<section class="grid grid-cols-2 gap-4">
				<label>
					Currency<select name="currency" bind:value={draft.currency}>
						{#each currencies as currency (currency)}<option value={currency}>
								{currency.toUpperCase()}
							</option>{/each}
					</select>
				</label>
				<label>
					Payment methods<select name="methods" bind:value={draft.method}>
						<option value="automatic">Automatic</option>
						<option value="card">Card only</option>
						<option value="card-link">Card and Link</option>
						{#if draft.mode === 'payment'}<option value="card-klarna">Card and Klarna</option>{/if}
					</select>
				</label>
				{#if draft.method !== 'automatic'}
					<p class="col-span-2 text-slate-600">
						Stripe only shows selected methods that are eligible for your account, currency and
						customer.
					</p>
				{/if}
				{#if draft.mode === 'subscription'}
					<label class="col-span-2">
						Billing interval<select name="interval" bind:value={draft.interval}>
							<option value="month">Monthly</option><option value="year">Yearly</option><option
								value="week"
							>
								Weekly
							</option><option value="day">Daily</option>
						</select>
					</label>
				{/if}
			</section>
			{#if draft.mode !== 'setup'}
				<section class="border-t border-black/10 pt-5">
					<div class="flex items-center justify-between">
						<h2 class="group-title">Line items</h2>
						<button
							type="button"
							class="secondary"
							disabled={draft.items.length >= (draft.mode === 'subscription' ? 20 : 100)}
							onclick={() => draft.items.push(newItem('New item'))}
						>
							+ Add item
						</button>
					</div>
					{#each draft.items as item, i (item)}
						<fieldset class="mt-3 space-y-4 rounded-xl border border-slate-900/12 p-4">
							<legend class="sr-only">Item {i + 1}</legend>
							<div class="flex flex-wrap items-center justify-between gap-1">
								<div class="flex gap-4">
									{#each ['Custom price', 'Price ID'] as label, index (label)}
										<button
											type="button"
											class="border-b-2 border-transparent py-1 text-sm font-medium text-slate-500 hover:text-violet-900 aria-pressed:border-violet-600 aria-pressed:text-violet-800"
											aria-pressed={item.saved === Boolean(index)}
											onclick={() => (item.saved = Boolean(index))}
										>
											{label}
										</button>
									{/each}
								</div>
								{#if draft.items.length > 1}<button
										type="button"
										class="secondary"
										aria-label={'Remove item ' + (i + 1)}
										onclick={() => draft.items.splice(i, 1)}
									>
										Remove
									</button>{/if}
							</div>
							{#if !item.saved}
								<label>Product name<input name={'name' + i} bind:value={item.name} /></label>
							{/if}
							<div class="grid grid-cols-[2fr_1fr] gap-4">
								{#if item.saved}
									<label>
										Stripe Price ID<input
											name={'price' + i}
											placeholder="price_…"
											bind:value={item.price}
										/>
									</label>
								{:else}
									<label>
										Unit price ({draft.currency.toUpperCase()})<input
											name={'amount' + i}
											inputmode="decimal"
											bind:value={item.amount}
										/>
									</label>
								{/if}
								<label>
									Quantity<input
										name={'quantity' + i}
										type="number"
										min="1"
										step="1"
										bind:value={item.quantity}
									/>
								</label>
							</div>
							{#if item.saved}
								<p class="text-slate-600">
									Stripe sets the price and currency. Match the currency of any other items.
								</p>
							{:else}
								<details>
									<summary class="font-medium text-violet-800 hover:underline">
										Description and image
									</summary>
									<div class="mt-3 grid gap-3">
										<label>
											Description<input name={'description' + i} bind:value={item.description} />
										</label>
										<label>
											Image URL<input
												type="url"
												name={'image' + i}
												placeholder="https://"
												bind:value={item.image}
											/>
										</label>
									</div>
								</details>
							{/if}
						</fieldset>
					{/each}
				</section>
			{/if}
			<details class="border-y border-black/10 py-4">
				<summary class="font-semibold hover:text-violet-800">Return URLs</summary>
				<div class="mt-4 grid gap-4">
					<label>Success URL<input name="success" type="url" bind:value={draft.success} /></label>
					<label>
						Cancel URL (optional)<input name="cancel" type="url" bind:value={draft.cancel} />
					</label>
				</div>
			</details>
			{#if !result.ok}<p role="alert" class="text-red-800">{result.error}</p>{/if}
			{#if dev && !embed}
				<button
					type="button"
					class="rounded-lg bg-violet-700 px-3 py-2 font-medium text-white hover:bg-violet-800"
					disabled={!result.ok || pending}
					onclick={checkout}
				>
					{pending ? 'Creating session…' : 'Open test checkout'}
				</button>
				{#if failure}<p role="alert" class="text-red-800">{failure}</p>{/if}
			{/if}
		</div>

		<section class="min-w-0 lg:sticky lg:top-5">
			<div class="overflow-clip rounded-2xl bg-[#14192c] text-white">
				<div
					class="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-4 sm:px-5"
				>
					<div class="flex gap-1">
						{#each ['Node.js', 'JSON'] as tab (tab)}
							<button
								type="button"
								class="rounded-md px-3 py-1.5 text-sm font-medium text-slate-300 hover:text-white aria-pressed:bg-white/10 aria-pressed:text-white"
								aria-pressed={format === tab}
								onclick={() => (format = tab as typeof format)}
							>
								{tab}
							</button>
						{/each}
					</div>
					<button
						class="rounded-lg bg-violet-600 px-3 py-2 text-sm font-medium hover:bg-violet-500"
						type="button"
						disabled={!code}
						onclick={copy}
						aria-live="polite"
					>
						{copiedCode === code && copied ? copied : 'Copy code'}
					</button>
				</div>
				{#if result.ok}
					<pre
						class="max-h-[min(56dvh,36rem)] overflow-auto p-5 font-mono text-[0.8125rem]/6 wrap-anywhere whitespace-pre-wrap text-slate-200"
						aria-label="Generated request"><code
							>{#each code.split(/("(?:[^"\\]|\\.)*"|'[^']*'|\b\d+\b)/g) as token, i (i)}<span
									class={i % 2 ? codeToken(token) : ''}>{token}</span
								>{/each}</code
						></pre>
				{:else}
					<p class="p-6 text-pretty text-orange-200">{result.error}</p>
				{/if}
				<div
					class="flex items-center justify-between gap-3 border-t border-white/10 px-5 py-4 text-sm"
				>
					<span class="text-slate-300">{draft.mode === 'setup' ? 'Setup' : 'Subtotal'}</span>
					<strong class="tabular-nums">{total}</strong>
				</div>
			</div>
			<details class="mt-5 text-slate-600 sm:text-sm/6">
				<summary class="font-semibold text-violet-800 hover:underline">Run a test session</summary>
				<p class="mt-2">
					Save the Node.js example as <code>checkout.mjs</code>. Run
					<code>npm install stripe@23</code>
					and set <code>STRIPE_SECRET_KEY</code> in your terminal to a
					<a href="https://docs.stripe.com/keys">test secret key</a>. Run
					<code>node checkout.mjs</code>
					and open the printed URL. In a web app, return the URL to the browser and call
					<code>window.location.assign(url)</code>.
				</p>
				<p class="mt-2">
					Use a <a href="https://docs.stripe.com/testing">test card</a>. Stripe checks account
					eligibility and currency limits. A return URL alone does not prove payment.
					<a href="https://docs.stripe.com/checkout/fulfillment">
						Verify fulfillment with webhooks
					</a>.
				</p>
			</details>
		</section>
	</div>
	{#if !embed}
		<footer class="mt-10 flex flex-wrap gap-6 border-t border-black/10 pt-6 sm:text-sm">
			<a href="https://docs.stripe.com/payments/checkout">Checkout docs</a>
			<a href="https://docs.stripe.com/currencies">Currencies</a>
			<a href="https://docs.stripe.com/testing">Test cards</a>
			<a href="https://github.com/andheller/stripe-playground">GitHub</a>
		</footer>
	{/if}
</main>
