# Stripe Checkout Playground

[Build a hosted Checkout Session](https://stripeplayground.vercel.app/) and copy the generated Node.js example or JSON. The public site builds requests in your browser. It never asks for a Stripe key. The compact [/embed](https://stripeplayground.vercel.app/embed) route uses the same builder.

## Try it

1. Choose Payment for one-time purchases, Subscription for recurring billing, or Setup to save a payment method without charging it.
2. For a custom price, enter the amount in major currency units. For example, USD 12.34 becomes 1234 and JPY 500 stays 500. Existing Price IDs must belong to your test account and match the mode, currency and interval. Stripe calculates their totals.
3. Check the return URLs. The default URLs lead back to the playground. The success and cancel messages only describe which URL opened.
4. Copy the Node.js sample into `checkout.mjs`. In a local project, install `stripe@23`, set `STRIPE_SECRET_KEY` in the server environment to a test secret, and run `node checkout.mjs`. Open the printed URL and use [Stripe test payment details](https://docs.stripe.com/testing).

Automatic payment methods use Stripe's eligibility rules. Selected methods use the [Checkout Sessions API](https://docs.stripe.com/api/checkout/sessions/create) filter `allowed_payment_method_types`. Stripe makes the final decision on payment methods, amount limits and existing prices. The JSON is the SDK parameter object. Stripe's HTTP API uses form encoding.

## Run locally

Use Node 22.23.3 or a newer supported LTS and the pnpm version in package.json. TypeScript 6 matches the supported SvelteKit and svelte-check peer ranges.

```sh
pnpm install --frozen-lockfile
pnpm dev --host 127.0.0.1
```

To launch a hosted test session directly from the local UI, put a sandbox secret beginning with `sk_test_` in `STRIPE_SECRET_KEY` in the ignored `.env.local` file. Restart the dev server, then choose **Open test checkout**. The local endpoint validates same-origin JSON, rebuilds the request from form fields and returns the hosted Session URL. Production builds disable this endpoint. Leave the Vercel environment keyless.

## Verify

```sh
pnpm lint
pnpm check
pnpm test
pnpm build
pnpm exec playwright install chromium firefox webkit
pnpm test:e2e
pnpm preview
```

The SDK tests use a loopback HTTP server. Browser tests start the production preview on port 4284. No Stripe account is required. The Vercel adapter builds a Node 24 function.

## Integration notes

Keep [secret keys on your server](https://docs.stripe.com/keys-best-practices). In an actual shop, look up trusted prices server-side, check quantities and permissions, and limit session creation. Send the hosted URL to the browser and use [standard navigation](https://docs.stripe.com/changelog/clover/2025-09-30/remove-redirect-to-checkout). Verify payment with [webhooks before fulfillment](https://docs.stripe.com/checkout/fulfillment).
