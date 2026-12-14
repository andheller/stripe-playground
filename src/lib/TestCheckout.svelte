<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { createCheckout, validKey, keyHelp, CheckoutError } from './checkout.ts';
	import type { Session } from './session.ts';

	let {
		session,
		total,
		showShell,
		dismiss
	}: { session: Session; total: string; showShell: () => void; dismiss: () => void } = $props();
	let dialog: HTMLDialogElement;
	let input: HTMLInputElement;
	let failure = $state('');
	let pending = $state(false);
	let active: AbortController | undefined;
	let id: string;

	onMount(() => {
		id = crypto.randomUUID();
		failure = '';
		dialog.showModal();
		input.focus();
	});
	function clear() {
		if (input) input.value = '';
		active?.abort();
		active = undefined;
		pending = false;
	}
	onDestroy(clear);
	async function launch() {
		if (pending) return;
		const key = input.value.trim();
		input.value = '';
		if (!validKey(key)) {
			failure = keyHelp;
			input.focus();
			return;
		}
		failure = '';
		pending = true;
		const request = new AbortController();
		active = request;
		const timer = setTimeout(() => request.abort(), 25000);
		try {
			const url = await createCheckout(session, key, id, request.signal);
			if (active !== request || !dialog.open) return;
			dialog.close();
			window.location.assign(url);
		} catch (error) {
			if (active === request)
				failure =
					error instanceof CheckoutError
						? error.message
						: 'No confirmation from Stripe. Check your sandbox before retrying or use Stripe Shell.';
		} finally {
			clearTimeout(timer);
			if (active === request) {
				active = undefined;
				pending = false;
			}
		}
	}
</script>

<dialog
	bind:this={dialog}
	onclose={() => {
		clear();
		dismiss();
	}}
	oncancel={clear}
	aria-labelledby="test-title"
	class="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl p-6 text-slate-900 shadow-xl backdrop:bg-slate-950/45"
>
	<div class="flex items-center justify-between gap-3">
		<h2 id="test-title" class="text-xl font-semibold tracking-tight">Test checkout</h2>
		<span class="rounded-full bg-blue-50 px-3 py-1 text-sm font-semibold text-blue-800">
			{total}
		</span>
	</div>
	<p class="mt-3 text-sm/6 text-slate-600">
		Use a disposable <a
			href="https://dashboard.stripe.com/test/apikeys"
			target="_blank"
			rel="noreferrer"
			class="underline"
		>
			restricted sandbox key
		</a> with write access to Checkout Sessions. Revoke it after testing.
	</p>
	<label class="mt-5 text-sm">
		Restricted test key
		<input
			bind:this={input}
			type="password"
			autocomplete="off"
			spellcheck="false"
			placeholder="rk_test_…"
			disabled={pending}
			onkeydown={(event) => {
				if (event.key === 'Enter' && !event.isComposing) launch();
			}}
		/>
	</label>
	<p class="mt-2 text-sm/5 text-slate-600">
		Your browser sends the key directly to Stripe and clears the field. Use <a
			href="https://docs.stripe.com/testing"
			target="_blank"
			rel="noreferrer"
		>
			test cards
		</a> only.
	</p>
	{#if failure}<p role="alert" class="mt-3 text-sm text-red-800">{failure}</p>{/if}
	<div class="mt-5 flex flex-wrap justify-end gap-3">
		<button type="button" class="secondary" onclick={() => dialog.close()}>Cancel</button>
		<button type="button" class="primary" disabled={pending} onclick={launch}>
			{pending ? 'Creating session…' : 'Open Stripe Checkout'}
		</button>
	</div>
	<div class="mt-5 border-t border-slate-200 pt-4 text-center text-sm">
		<button
			type="button"
			class="font-medium text-blue-700 hover:underline"
			disabled={pending}
			onclick={() => {
				dialog.close();
				showShell();
			}}
		>
			Use Stripe Shell without entering a key
		</button>
	</div>
</dialog>
