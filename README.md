# Stripe Checkout Playground

[Try a test checkout](https://stripeplayground.vercel.app/) for a one-time payment, subscription or saved payment method. The playground is a static site. It builds the request in your browser and has no session endpoint, server credentials or payment database.

## Try it in a browser

1. Choose Payment, Subscription or Setup. Enter prices in major units. For example, USD 12.34 becomes 1234 and JPY 500 stays 500. Existing Price IDs must belong to the same sandbox and match the mode, currency and interval.
2. Review the return URLs and the generated request. Choose one of the following ways to create a real sandbox session.
   - **Try test checkout** opens a dialog. In an isolated sandbox, [create a disposable restricted key](https://docs.stripe.com/keys) with write access to Checkout Sessions. Enter the `rk_test_` key and choose **Open Stripe Checkout**. Revoke the key after testing.
   - **Stripe Shell** keeps credentials in Stripe. Copy the command, open [Workbench](https://docs.stripe.com/workbench/shell) in a sandbox, paste into Shell and press Enter. Open the returned `url`.
3. Use [test payment details](https://docs.stripe.com/testing) on Stripe's hosted page. Check the result in your sandbox. Anyone can visit the success URL, so it cannot confirm payment.

The [embedded builder](https://stripeplayground.vercel.app/embed) opens a standalone tab for the key prompt. It passes only the cart and settings between same-origin windows. Allow popups for this step.

## How the browser handles the key

The direct test sends a form-encoded POST to `https://api.stripe.com/v1/checkout/sessions`. The restricted key goes in the Authorization header only. The playground clears the input on submission or dismissal and never saves the key in browser storage, URLs, generated code or logs. It rejects live, unrestricted and publishable keys. It only navigates to Stripe-hosted test sessions. A custom Checkout domain requires the Shell option.

Restricted sandbox keys are still sensitive. Only use the direct option in a browser and on a site you trust. Page scripts, browser extensions and developer tools can see the key. Use Shell if you prefer to keep it out of the page. For real integrations, [keep credentials on your server](https://docs.stripe.com/keys-best-practices), set prices from trusted data and [verify fulfillment with webhooks](https://docs.stripe.com/checkout/fulfillment).

## Request examples

The Node.js tab shows a separate server integration example for `stripe@23`. JSON shows the SDK parameters. Stripe decides which [payment methods](https://docs.stripe.com/api/checkout/sessions/create) are eligible for the account, amount and currency. The Shell command uses the same API version as the installed SDK.

## Develop and verify

Use Node 22.23.3 or a newer supported LTS and the pnpm version in package.json. No environment variables are required.

```sh
pnpm install --frozen-lockfile
pnpm dev --host 127.0.0.1
```

```sh
pnpm lint
pnpm check
pnpm test
pnpm build
pnpm exec playwright install chromium firefox webkit
pnpm test:e2e
pnpm preview
```

The unit tests compare the browser's form fields with the SDK against a loopback server. Playwright intercepts the Stripe endpoints and checks the redirect, failure handling, framed handoff and request builder. No Stripe account is required for automated tests. Vercel serves the static `build` directory with clean URLs.
