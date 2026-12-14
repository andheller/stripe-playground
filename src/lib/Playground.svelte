<script lang="ts">
	import { onMount, tick, untrack } from 'svelte';
	import TestCheckout from './TestCheckout.svelte';
	import { shellCommand } from './checkout.ts';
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
	let base = 'https://stripeplayground.vercel.app/' + untrack(() => (embed ? 'embed' : ''));
	let ready = $state(false);
	let framed = $state(false);
	let testing = $state(false);
	let panel: HTMLElement;
	let incoming: Window | null = null;
	onMount(() => {
		base = window.location.origin + window.location.pathname;
		draft = defaults(base);
		framed = window.self !== window.top;
		ready = true;
		// Only the same-origin builder may hand off a draft. No keys or parameters in the URL.
		function transfer(event: MessageEvent) {
			if (event.origin !== window.location.origin || !event.source) return;
			if (event.source === incoming && event.data === 'ready') {
				incoming?.postMessage({ draft: $state.snapshot(draft) }, window.location.origin);
				incoming = null;
			} else if (
				!framed &&
				event.source === window.opener &&
				event.data?.draft &&
				buildSession(event.data.draft).ok
			) {
				draft = event.data.draft;
				window.opener = null;
				testing = true;
			}
		}
		window.addEventListener('message', transfer);
		if (!framed && window.opener && location.hash === '#test') {
			window.opener.postMessage('ready', window.location.origin);
		}
		return () => window.removeEventListener('message', transfer);
	});
	let draft = $state(defaults(base));
	let format = $state<'Node.js' | 'JSON' | 'Stripe Shell'>('Node.js');
	let result = $derived(buildSession(draft));
	let code = $derived(
		!result.ok
			? ''
			: format === 'Stripe Shell'
				? shellCommand(result.session)
				: snippet(result.session, format)
	);
	let copiedCode = $state('');
	let copied = $state('');
	let failure = $state('');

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
	function checkout() {
		if (!result.ok) return;
		if (!framed) {
			testing = true;
			return;
		}
		incoming = window.open('/#test', '_blank');
		failure = incoming ? '' : 'Allow a new tab to open test checkout, or use Stripe Shell.';
	}
	async function showShell() {
		format = 'Stripe Shell';
		await tick();
		panel.scrollIntoView({ block: 'nearest' });
		panel.querySelector<HTMLButtonElement>('button[aria-pressed=true]')?.focus();
	}
</script>

<main
	inert={!ready}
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
					Build a Checkout Session, try it in a Stripe sandbox, and copy the code.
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
	{#if ready && page.url.searchParams.get('success') === 'true'}
		<p role="status" class="mb-6 rounded-lg bg-blue-50 p-4">
			Returned to the success URL. Verify the session in your Stripe sandbox before treating it as
			paid.
		</p>
	{:else if ready && page.url.searchParams.get('cancel') === 'true'}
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
							class="rounded-lg py-2 text-sm font-medium text-slate-600 hover:text-blue-900 aria-pressed:bg-white aria-pressed:text-blue-800 aria-pressed:shadow-sm"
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
											class="border-b-2 border-transparent py-1 text-sm font-medium text-slate-500 hover:text-blue-900 aria-pressed:border-blue-600 aria-pressed:text-blue-800"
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
									<summary class="font-medium text-blue-800 hover:underline">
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
				<summary class="font-semibold hover:text-blue-800">Return URLs</summary>
				<div class="mt-4 grid gap-4">
					<label>Success URL<input name="success" type="url" bind:value={draft.success} /></label>
					<label>
						Cancel URL (optional)<input name="cancel" type="url" bind:value={draft.cancel} />
					</label>
				</div>
			</details>
			{#if !result.ok}<p role="alert" class="text-red-800">{result.error}</p>{/if}
		</div>
		<section bind:this={panel} class="min-w-0 lg:sticky lg:top-5">
			<div class="mb-4 flex flex-wrap items-center justify-between gap-3">
				<div class="grid gap-0.5">
					<span class="text-sm text-slate-600">
						{draft.mode === 'setup' ? 'Setup' : 'Subtotal'}
					</span>
					<strong class="text-lg tracking-tight tabular-nums">{total}</strong>
				</div>
				<button type="button" class="primary" disabled={!ready || !result.ok} onclick={checkout}>
					Try test checkout{framed ? ' ↗' : ''}
				</button>
			</div>
			{#if failure}<p role="alert" class="mb-3 text-sm text-red-800">{failure}</p>{/if}
			{#if testing && !framed && result.ok}<TestCheckout
					dismiss={() => (testing = false)}
					session={result.session}
					{total}
					{showShell}
				/>{/if}
			<div class="overflow-clip rounded-2xl bg-[#0b2039] text-white">
				<div
					class="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-4 sm:px-5"
				>
					<div class="flex gap-1">
						{#each ['Node.js', 'JSON', 'Stripe Shell'] as tab (tab)}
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
						class="rounded-lg bg-blue-700 px-3 py-2 text-sm font-medium hover:bg-blue-600"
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
			</div>
			{#if format === 'Stripe Shell'}
				<div class="mt-4 text-sm/6 text-slate-700">
					<h2 class="font-semibold">Run in your browser</h2>
					<ol class="mt-1 list-decimal space-y-1 pl-5">
						<li>
							Copy the command. Open <a
								href="https://dashboard.stripe.com/test/workbench/shell"
								target="_blank"
								rel="noreferrer"
							>
								Stripe Workbench ↗
							</a> in a sandbox.
						</li>
						<li>Paste it in Shell and press Enter.</li>
						<li>
							Open the returned <code>url</code> and use a
							<a href="https://docs.stripe.com/testing" target="_blank" rel="noreferrer">
								test card
							</a>.
						</li>
					</ol>
				</div>
			{:else}
				<p class="mt-4 text-sm/6 text-slate-600">
					Prefer to keep your key in Stripe? <button
						type="button"
						class="font-medium text-blue-700 hover:underline"
						onclick={showShell}
					>
						Run in Stripe Shell
					</button>
				</p>
			{/if}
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
