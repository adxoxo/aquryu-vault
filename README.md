# aquryu vault

a personal money operating system. a fast, mobile-first pwa for logging income, expenses, and transfers across multiple wallets, with one glanceable picture of total money.

built for a freelancer earning in php and usd across gcash, maya, gotyme, bpi, bdo, and cash. the goal is friction-free logging: three taps or fewer, or by voice. every design and engineering decision serves that.

## features

- quick-log home: amount, wallet, done. the app opens ready to record money.
- multi-wallet balances that stay correct, derived from a starting balance plus every transaction.
- multi-currency: php base, usd income converted at the official bsp rate captured at log time (never retroactively recomputed).
- voice logging: speak an entry, it is transcribed and parsed into a structured transaction, with a one-line confirm before it commits. handles natural and taglish speech.
- a weekly plan: standing income, standing costs and goals turned into a weekly budget by pure arithmetic, no ai.
- wisp, a chat assistant over your own numbers.
- weekly report digest.
- offline logging that reconciles when the connection returns.
- installable pwa, tuned for a mid-range phone in high-glare outdoor use.

## stack

- sveltekit (svelte 5), built as an installable pwa
- supabase (postgres, email auth, row-level security)
- cloudflare pages + serverless functions
- groq whisper large v3 turbo for voice transcription; deepseek for parsing and for wisp (llama on groq when no deepseek key is set)
- fexant for the official bsp usd to php rate

api keys for groq, deepseek and fexant never reach the browser; they live only in serverless functions. the supabase anon key is the only client-side key, safe by design under row-level security.

## running locally

copy `.env.example` to `.env.local` and fill in your supabase, groq and deepseek keys, then:

```
npm install
npm run dev
```

## about

part of the aquryu brand, a sibling to grimoire. work in progress.
