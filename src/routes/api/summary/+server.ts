/**
 * POST /api/summary — pre-computed weekly aggregates in, a calm plain-language
 * summary out. The model narrates the numbers it is given; it never computes
 * or invents figures.
 */
import { json, error } from '@sveltejs/kit';
import { chat, requireUser, type ChatMessage } from '$lib/server/groq';
import type { RequestHandler } from './$types';

const SYSTEM = `You write a calm, plain-language money summary for one person in the Philippines, for the period they give you (a week, a month, or a year — see the "period" and "range_label" fields).
Sentence case. No hype, no emoji, no exclamation marks. Use ONLY the numbers given; never invent a figure.
Return a JSON object: { "summary": string, "watch": string }.
"summary" is 2–3 short sentences on how the period went: spent vs income, net, notable categories, the weekly budget pace if a "target"/"pace_status" is present, and the projected end-of-period position from "forecast" when it is relevant.
"watch" is one specific sentence naming the single thing most worth attention next.`;

export const POST: RequestHandler = async ({ request }) => {
	await requireUser(request);
	const payload = await request.json().catch(() => null);
	if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
		throw error(400, 'expected an aggregate payload');
	}

	const messages: ChatMessage[] = [
		{ role: 'system', content: SYSTEM },
		{ role: 'user', content: JSON.stringify(payload) }
	];
	const raw = await chat(messages, { json: true });
	let parsed: { summary?: unknown; watch?: unknown };
	try {
		parsed = JSON.parse(raw);
	} catch {
		throw error(502, 'could not generate a summary — try again');
	}
	// json_object mode should give an object, but a bare null/array is still
	// valid JSON — guard it so it's a clean 502, not an uncaught 500.
	if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
		throw error(502, 'could not generate a summary — try again');
	}
	return json({
		summary: String(parsed.summary ?? '').trim(),
		watch: String(parsed.watch ?? '').trim()
	});
};
