/**
 * GET /api/rate — the daily BSP USD→PHP reference rate.
 *
 * The only server-side piece of Phase 1. The Fexant key never leaves this
 * route; the caller authenticates with their Supabase JWT and the cache is
 * written into their own settings row (RLS applies — this route holds no
 * privileged database access).
 *
 * Cache policy: one fetch per Manila calendar day. On weekends and holidays
 * BSP doesn't publish, Fexant keeps returning the last business-day rate, and
 * that is what gets cached — exactly the BIR-expected behavior.
 *
 * Temporary: when settings.manual_rate is true the user types the rate in
 * Settings and this route hands that rate straight back, no Fexant call.
 */
import { json } from '@sveltejs/kit';
import { createClient } from '@supabase/supabase-js';
import { PUBLIC_SUPABASE_ANON_KEY, PUBLIC_SUPABASE_URL } from '$env/static/public';
import { env } from '$env/dynamic/private';
import type { RequestHandler } from './$types';

/** Today's date in Asia/Manila, as YYYY-MM-DD. */
function manilaToday(): string {
	return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' }).format(new Date());
}

/**
 * The single swappable rate source. Returns pesos per US dollar.
 * If Fexant is ever replaced (e.g. by a direct BSP feed), only this function
 * changes.
 */
async function fetchBspRate(apiKey: string): Promise<number> {
	const res = await fetch('https://api.fexant.com/v1/rate?from=USD&to=PHP', {
		headers: { Authorization: `Bearer ${apiKey}` },
		signal: AbortSignal.timeout(8000)
	});
	if (!res.ok) throw new Error(`rate source responded ${res.status}`);
	const body = await res.json();
	// Defensive against the common response shapes; verify against Fexant docs
	// if the source ever changes.
	const rate = Number(
		body.rate ?? body.result ?? body.data?.rate ?? body.quotes?.USDPHP ?? NaN
	);
	if (!Number.isFinite(rate) || rate <= 0) throw new Error('rate source returned no rate');
	return rate;
}

export const GET: RequestHandler = async ({ request }) => {
	const auth = request.headers.get('authorization');
	if (!auth?.startsWith('Bearer ')) {
		return json({ error: 'not signed in' }, { status: 401 });
	}

	// A client scoped to the caller: RLS decides what it can touch.
	const supabase = createClient(PUBLIC_SUPABASE_URL, PUBLIC_SUPABASE_ANON_KEY, {
		global: { headers: { Authorization: auth } },
		auth: { persistSession: false, autoRefreshToken: false }
	});

	const { data: userData, error: userError } = await supabase.auth.getUser(
		auth.slice('Bearer '.length)
	);
	if (userError || !userData.user) {
		return json({ error: 'invalid session' }, { status: 401 });
	}

	const today = manilaToday();
	const { data: settings } = await supabase
		.from('settings')
		.select('cached_bsp_rate, bsp_rate_date, manual_rate')
		.maybeSingle();

	// Temporary manual override: the user is the rate source. Never call Fexant
	// and never overwrite what they typed, whatever day it is.
	if (settings?.manual_rate) {
		if (!settings.cached_bsp_rate) {
			return json({ error: 'no manual rate set yet' }, { status: 503 });
		}
		return json({
			rate: settings.cached_bsp_rate,
			date: settings.bsp_rate_date,
			manual: true,
			stale: false
		});
	}

	if (settings?.cached_bsp_rate && settings.bsp_rate_date === today) {
		return json({ rate: settings.cached_bsp_rate, date: today, stale: false });
	}

	if (!env.FEXANT_API_KEY) {
		if (settings?.cached_bsp_rate) {
			return json({ rate: settings.cached_bsp_rate, date: settings.bsp_rate_date, stale: true });
		}
		return json({ error: 'rate source not configured' }, { status: 503 });
	}

	try {
		const rate = await fetchBspRate(env.FEXANT_API_KEY);
		await supabase
			.from('settings')
			.upsert(
				{ user_id: userData.user.id, cached_bsp_rate: rate, bsp_rate_date: today },
				{ onConflict: 'user_id' }
			);
		return json({ rate, date: today, stale: false });
	} catch {
		// Fexant down: the last cached rate keeps the app working.
		if (settings?.cached_bsp_rate) {
			return json({ rate: settings.cached_bsp_rate, date: settings.bsp_rate_date, stale: true });
		}
		return json({ error: 'rate source unavailable' }, { status: 503 });
	}
};
