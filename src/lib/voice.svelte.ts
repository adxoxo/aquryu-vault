/**
 * Client recorder + submitter for voice logging. Owns the MediaRecorder
 * lifecycle and the round-trip to /api/voice; hands the resolved draft to a
 * callback so the page can open LogSheet. Needs a network connection.
 */
import { supabase } from './supabase';
import { vault } from './vault.svelte';
import { buildVoiceDraft, type VoiceDraft } from './voice';

type Status = 'idle' | 'recording' | 'working' | 'error';

function pickMime(): string {
	const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
	for (const m of candidates) {
		if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)) return m;
	}
	return '';
}

function extFor(mime: string): string {
	if (mime.includes('mp4')) return 'mp4';
	if (mime.includes('ogg')) return 'ogg';
	return 'webm';
}

export class VoiceRecorder {
	status = $state<Status>('idle');
	error = $state<string | null>(null);
	seconds = $state(0);

	#recorder: MediaRecorder | null = null;
	#chunks: Blob[] = [];
	#stream: MediaStream | null = null;
	#timer: ReturnType<typeof setInterval> | null = null;
	#mime = '';
	#onResult: ((draft: VoiceDraft, transcript: string) => void) | null = null;
	#cancelled = false;

	onResult(cb: (draft: VoiceDraft, transcript: string) => void) {
		this.#onResult = cb;
	}

	async start(): Promise<void> {
		if (this.status === 'recording' || this.status === 'working') return;
		this.error = null;
		this.#cancelled = false;
		this.#chunks = [];
		this.seconds = 0;
		try {
			this.#stream = await navigator.mediaDevices.getUserMedia({ audio: true });
		} catch {
			this.status = 'error';
			this.error = 'microphone permission is needed to log by voice';
			return;
		}
		this.#mime = pickMime();
		try {
			this.#recorder = new MediaRecorder(
				this.#stream,
				this.#mime ? { mimeType: this.#mime } : undefined
			);
			this.#recorder.ondataavailable = (e) => {
				if (e.data.size > 0) this.#chunks.push(e.data);
			};
			this.#recorder.onstop = () => void this.#finish();
			this.#recorder.start();
		} catch {
			this.#stream.getTracks().forEach((t) => t.stop());
			this.#stream = null;
			this.status = 'error';
			this.error = 'could not start recording on this device';
			return;
		}
		this.status = 'recording';
		this.#timer = setInterval(() => (this.seconds += 1), 1000);
	}

	stop(): void {
		this.#stopTimer();
		if (this.#recorder && this.#recorder.state !== 'inactive') this.#recorder.stop();
	}

	cancel(): void {
		this.#cancelled = true;
		this.#stopTimer();
		if (this.#recorder && this.#recorder.state !== 'inactive') this.#recorder.stop();
		this.status = 'idle';
		this.error = null;
	}

	#stopTimer() {
		if (this.#timer) clearInterval(this.#timer);
		this.#timer = null;
	}

	async #finish(): Promise<void> {
		this.#stream?.getTracks().forEach((t) => t.stop());
		this.#stream = null;
		if (this.#cancelled) return;
		this.status = 'working';
		try {
			const blob = new Blob(this.#chunks, { type: this.#mime || 'audio/webm' });
			const { data } = await supabase.auth.getSession();
			const token = data.session?.access_token;
			if (!token) throw new Error('not signed in');

			const form = new FormData();
			form.append('audio', blob, `voice.${extFor(this.#mime)}`);
			form.append(
				'context',
				JSON.stringify({
					accounts: vault.activeAccounts.map((a) => ({ name: a.name })),
					categories: vault.activeCategories.map((c) => ({ name: c.name })),
					manilaDate: vault.settings?.bsp_rate_date ?? '',
					hasRate: !!vault.settings?.cached_bsp_rate
				})
			);

			const res = await fetch('/api/voice', {
				method: 'POST',
				headers: { Authorization: `Bearer ${token}` },
				body: form
			});
			if (!res.ok) {
				const b = await res.json().catch(() => ({}));
				throw new Error(b.message || 'could not process the recording');
			}
			const { transcript, parsed } = await res.json();
			if (this.#cancelled) return; // a cancel during the request aborts the result
			const draft = buildVoiceDraft(
				parsed,
				vault.activeAccounts,
				vault.activeCategories,
				!!vault.settings?.cached_bsp_rate
			);
			this.status = 'idle';
			this.#onResult?.(draft, transcript);
		} catch (e) {
			this.status = 'error';
			this.error = e instanceof Error ? e.message : 'could not process the recording';
		}
	}
}

export const recorder = new VoiceRecorder();
