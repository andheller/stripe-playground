<script>
	import Playground from '#lib/Playground.svelte';
</script>

<svelte:head>
	<title>Stripe Checkout Playground | Try a test checkout</title>
	<meta
		name="description"
		content="Configure a Stripe Checkout Session for one-time payments, subscriptions or saved payment methods. Try a hosted test checkout in your browser or copy the code."
	/>
	<link rel="canonical" href="https://stripeplayground.vercel.app/" />
	<meta property="og:title" content="Stripe Checkout Playground" />
	<meta property="og:type" content="website" />
	<meta property="og:url" content="https://stripeplayground.vercel.app/" />
	<meta
		property="og:description"
		content="Turn a sample cart into a Stripe Checkout Session request."
	/>
	<meta property="og:image" content="https://stripeplayground.vercel.app/stripe_playground.png" />
</svelte:head>
<Playground />
