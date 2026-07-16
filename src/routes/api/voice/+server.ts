/**
 * POST /api/voice — audio in, structured draft out.
 * Two distinct Groq jobs run here in sequence (never merged): Whisper
 * transcribes, then Llama parses the transcript into a JSON entry that names
 * (does not id) the wallets/category. The client resolves names→ids.
 */
import { json, error } from '@sveltejs/kit';
import { chat, requireUser, transcribe, type ChatMessage } from '$lib/server/groq';
import { parseModelJson } from '$lib/voice';
import type { RequestHandler } from './$types';

interface VoiceContext {
	accounts: { name: string }[];
	categories: { name: string }[];
	manilaDate: string;
	hasRate: boolean;
}

function parserPrompt(ctx: VoiceContext): string {
	const accounts = ctx.accounts.map((a) => a.name).join(', ') || '(none)';
	const categories = ctx.categories.map((c) => c.name).join(', ') || '(none)';
	return `You convert a short spoken money note into ONE JSON object. Output only the JSON, no prose.

Fields:
- type: "expense" | "income" | "transfer"
- amount: number in major units as spoken (e.g. 250, 12.50), or null
- currency: "PHP" | "USD" (USD only if dollars are explicitly said; only meaningful for income)
- account_from: wallet the money leaves (expense/transfer) or enters (income). Closest name from ACCOUNTS, else null
- account_to: destination wallet for a transfer. Closest name from ACCOUNTS, else null
- category: for an expense, closest name from CATEGORIES, else null. null for income/transfer
- note: short free-text note, or null

Rules:
- Speech may be Taglish. "bayad", "gastos", "minus", "for <thing>" -> expense. "dagdag", "pasok", "sweldo", "income", "got", "received" -> income. "transfer", "move", "lipat", "X to Y" -> transfer.
- Map spoken names to ACCOUNTS: "go time"->GoTyme, "ji cash"/"g cash"->GCash, "b p i"->BPI, etc.
- Never invent an account or category not in the lists. Use null when unsure.

ACCOUNTS: ${accounts}
CATEGORIES: ${categories}`;
}

export const POST: RequestHandler = async ({ request }) => {
	await requireUser(request);

	const form = await request.formData();
	const audio = form.get('audio');
	const contextRaw = form.get('context');
	if (!(audio instanceof Blob) || typeof contextRaw !== 'string') {
		throw error(400, 'expected audio + context');
	}
	let ctx: VoiceContext;
	try {
		ctx = JSON.parse(contextRaw);
	} catch {
		throw error(400, 'bad context');
	}
	// JSON.parse only proves valid JSON, not the expected shape — guard the
	// arrays so a malformed context is a clean 400, not an uncaught 500.
	if (!Array.isArray(ctx.accounts) || !Array.isArray(ctx.categories)) {
		throw error(400, 'bad context shape');
	}

	const filename = (audio as File).name || 'voice.webm';
	const transcript = await transcribe(audio, filename, {
		prompt: ctx.accounts.map((a) => a.name).join(', ')
	});
	if (!transcript) throw error(422, 'nothing was heard');

	const messages: ChatMessage[] = [
		{ role: 'system', content: parserPrompt(ctx) },
		{ role: 'user', content: transcript }
	];
	const rawJson = await chat(messages, { json: true });

	let parsed;
	try {
		parsed = parseModelJson(rawJson);
	} catch {
		throw error(502, 'could not understand that — try again');
	}
	return json({ transcript, parsed });
};
