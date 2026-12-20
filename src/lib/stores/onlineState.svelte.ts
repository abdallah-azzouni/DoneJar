import { online } from 'svelte/reactivity/window';

export const onlineState = $state({ value: false, isReady: false });

let id: ReturnType<typeof setTimeout>;
let active = false;

async function check() {
	if (!active) return;
	onlineState.value = await pollOnline();
	schedule();
}

function schedule() {
	if (!active) return;
	id = setTimeout(check, 30000);
}

export function initOnlineState() {
	if (active) return;
	active = true;
	onlineState.isReady = true;
	onlineState.value = !!online.current;
	check();
}

export function resetOnlineState() {
	active = false;
	if (id) clearTimeout(id);
	onlineState.isReady = false;
}

async function pollOnline() {
	const ping = async () => {
		try {
			const _ = await fetch('https://donejar.app/cdn-cgi/trace', {
				cache: 'no-store',
				mode: 'no-cors',
				signal: AbortSignal.timeout(5000)
			});
			return true;
		} catch {
			return false;
		}
	};

	if (await ping()) return true;
	await new Promise((resolve) => setTimeout(resolve, 2000));
	return await ping();
}
