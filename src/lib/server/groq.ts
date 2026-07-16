/**
 * The single server-side Groq boundary. The API key lives only here; every
 * route that needs Groq calls transcribe()/chat() after requireUser() has
 * validated the caller's Supabase JWT (same pattern as /api/rate).
 */
import { error } from '@sveltejs/kit';
import { createClient } from '@supabase/supabase-js';
import { PUBLIC_SUPABASE_ANON_KEY, PUBLIC_SUPABASE_URL } from '$env/static/public';
import { env } from '$env/dynamic/private';

const GROQ_BASE = 'https://api.groq.com/openai/v1';
const TRANSCRIBE_MODEL = 'whisper-large-v3-turbo';
const CHAT_MODEL = 'llama-3.1-8b-instant';

export type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string };

/** Validate the caller's Supabase JWT; return their user id or throw 401. */
export async function requireUser(request: Request): Promise<string> {
	const auth = request.headers.get('authorization');
	if (!auth?.startsWith('Bearer ')) throw error(401, 'not signed in');
	const supabase = createClient(PUBLIC_SUPABASE_URL, PUBLIC_SUPABASE_ANON_KEY, {
		global: { headers: { Authorization: auth } },
		auth: { persistSession: false, autoRefreshToken: false }
	});
	const { data, error: e } = await supabase.auth.getUser(auth.slice('Bearer '.length));
	if (e || !data.user) throw error(401, 'invalid session');
	return data.user.id;
}

function key(): string {
	if (!env.GROQ_API_KEY) throw error(503, 'AI is not configured');
	return env.GROQ_API_KEY;
}

/** Best-effort message from a non-ok Groq response, so a 502 explains why
 * (e.g. a bad model name or a 429 rate-limit reason) instead of a bare code. */
async function detail(res: Response): Promise<string> {
	try {
		const body = await res.json();
		const msg = body?.error?.message ?? body?.error ?? '';
		return msg ? `: ${String(msg).slice(0, 200)}` : '';
	} catch {
		return '';
	}
}

/** Audio → text (Whisper). `prompt` biases recognition (e.g. wallet names). */
export async function transcribe(
	audio: Blob,
	filename: string,
	opts: { prompt?: string } = {}
): Promise<string> {
	const form = new FormData();
	form.append('file', audio, filename);
	form.append('model', TRANSCRIBE_MODEL);
	form.append('temperature', '0');
	form.append('response_format', 'json');
	if (opts.prompt) form.append('prompt', opts.prompt);

	const res = await fetch(`${GROQ_BASE}/audio/transcriptions`, {
		method: 'POST',
		headers: { Authorization: `Bearer ${key()}` },
		body: form,
		signal: AbortSignal.timeout(30_000)
	});
	if (!res.ok) throw error(502, `transcription failed (${res.status})${await detail(res)}`);
	const body = await res.json();
	return String(body.text ?? '').trim();
}

/** Chat completion (Llama). `json: true` forces a JSON object response. */
export async function chat(messages: ChatMessage[], opts: { json?: boolean } = {}): Promise<string> {
	const res = await fetch(`${GROQ_BASE}/chat/completions`, {
		method: 'POST',
		headers: {
			Authorization: `Bearer ${key()}`,
			'Content-Type': 'application/json'
		},
		body: JSON.stringify({
			model: CHAT_MODEL,
			temperature: 0,
			messages,
			...(opts.json ? { response_format: { type: 'json_object' } } : {})
		}),
		signal: AbortSignal.timeout(30_000)
	});
	if (!res.ok) throw error(502, `model call failed (${res.status})${await detail(res)}`);
	const body = await res.json();
	const content = body.choices?.[0]?.message?.content;
	if (typeof content !== 'string') throw error(502, 'model returned no content');
	return content;
}
