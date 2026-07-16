/** Minimal toast queue for action feedback. */
export interface Toast {
	id: number;
	message: string;
	tone: 'default' | 'error';
}

let nextId = 1;

class Toaster {
	toasts = $state<Toast[]>([]);

	show(message: string, tone: Toast['tone'] = 'default'): void {
		const toast: Toast = { id: nextId++, message, tone };
		this.toasts = [...this.toasts, toast];
		setTimeout(() => this.dismiss(toast.id), 3500);
	}

	dismiss(id: number): void {
		this.toasts = this.toasts.filter((t) => t.id !== id);
	}
}

export const toaster = new Toaster();
