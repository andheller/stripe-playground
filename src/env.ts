import { defineEnvVars } from '@sveltejs/kit/env';

export const variables = defineEnvVars({
	STRIPE_SECRET_KEY: { schema: (value) => value ?? '' }
});
