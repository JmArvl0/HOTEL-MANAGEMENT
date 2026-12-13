import { config } from "zod/v4/core";

// Use Zod's interpreter in the browser so validation doesn't require CSP unsafe-eval.
config({ jitless: true });
