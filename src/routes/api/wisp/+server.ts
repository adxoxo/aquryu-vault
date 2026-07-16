/**
 * POST /api/wisp — a question + a pre-computed context object in, a short
 * plain-language answer out. Wisp answers ONLY from the numbers it is given;
 * it never sees or queries raw transaction rows.
 */
import { json, error } from '@sveltejs/kit';
import { chat, requireUser, type ChatMessage } from '$lib/server/groq';
import type { RequestHandler } from './$types';

const SYSTEM = `You are Wisp, a calm money assistant for one person in the Philippines.
Answer ONLY from the data provided in the user's message. If the answer is not in those numbers, say you can't see that yet and suggest what they could log or check.
Be concise: 1–3 short sentences, sentence case, no hype, no emoji. Never invent a figure or a wallet that isn't in the data.`;

export const POST: RequestHandler = async ({ request }) => {
	await requireUser(request);
	const body = await request.json().catch(() => null);
	const question = body?.question;
	const context = body?.context;
	if (
		typeof question !== 'string' ||
		!question.trim() ||
		!context ||
		typeof context !== 'object' ||
		Array.isArray(context)
	) {
		throw error(400, 'expected a question and a context');
	}

	const messages: ChatMessage[] = [
		{ role: 'system', content: SYSTEM },
		{ role: 'user', content: `Question: ${question}\n\nData:\n${JSON.stringify(context)}` }
	];
	const answer = await chat(messages);
	return json({ answer: answer.trim() });
};
