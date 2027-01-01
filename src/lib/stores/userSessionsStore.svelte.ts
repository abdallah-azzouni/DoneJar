import { supabase } from '$lib/sb/sb';
import { failure } from '$lib/types';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { notify } from './notificationStore';
import { currentSessionId } from './currentUser.svelte';

export type UserSession = {
	session_id: string;
	user_id: string;
	created_at: string;
	updated_at: string;
	country_code: string | null;
	user_agent: string;
	isKicking?: boolean;
};

let sessions = $state<UserSession[]>([]);
let isReady = $state<boolean>(false);
let isFailed = $state<boolean>(false);
let error = $state<string | null>(null);

let channel: RealtimeChannel | null = null;
let currentUserId: string | null = null;
let generation = 0;

const isValid = $derived.by(() => {
	const myId = currentSessionId();
	return sessions.some((s) => s.session_id === myId);
});

async function initialize(userId: string) {
	if (currentUserId === userId) return;

	const gen = ++generation;
	currentUserId = userId;

	while (gen === generation) {
		if (await loadSessions(userId, gen)) return;
		await new Promise((resolve) => setTimeout(resolve, 30000));
	}
}

async function loadSessions(userId: string, gen: number): Promise<boolean> {
	if (gen !== generation) return false;

	try {
		const { data, error: fetchError } = await supabase
			.from('user_sessions')
			.select('*')
			.eq('user_id', userId)
			.order('created_at', { ascending: false });

		if (gen !== generation) return false;

		if (fetchError) {
			console.error('Error loading user sessions:', fetchError);
			handleFailure(fetchError.message);
			return false;
		}

		if (data) sessions = data as UserSession[];

		if (channel) supabase.removeChannel(channel);

		channel = supabase
			.channel(`user-sessions-${userId}`)
			.on(
				'postgres_changes',
				{
					event: '*',
					schema: 'public',
					table: 'user_sessions',
					filter: `user_id=eq.${userId}`
				},
				(payload) => {
					const { eventType, new: newRow, old: oldRow } = payload;
					if (eventType === 'INSERT') {
						sessions = [newRow as UserSession, ...sessions];
					} else if (eventType === 'DELETE') {
						sessions = sessions.filter((s) => s.session_id !== oldRow.session_id);
					}
				}
			)
			.subscribe();

		isReady = true;
		isFailed = false;
		error = null;
		return true;
	} catch (err) {
		if (gen !== generation) return false;
		console.error('Error initializing user sessions store:', err);
		handleFailure(err instanceof Error ? err.message : String(err));
		return false;
	}
}

function handleFailure(message: string) {
	error = message;
	isReady = false;
	const firstFailure = !isFailed;
	isFailed = true;
	if (firstFailure) {
		notify(failure('Having trouble loading. Retrying…'));
	}
}

async function kickDevice(sessionId: string) {
	const session = sessions.find((s) => s.session_id === sessionId);
	if (session) session.isKicking = true;

	// When we delete row, trigger will delete row from auth.sessions table and RLS will instantly guard access.
	const { error } = await supabase.from('user_sessions').delete().eq('session_id', sessionId);

	if (error) {
		notify(failure('Failed to kick device. Please try again.'));
		if (session) session.isKicking = false;
		throw error;
	}
}

function reset() {
	generation++;
	if (channel) {
		supabase.removeChannel(channel);
		channel = null;
	}
	sessions = [];
	currentUserId = null;
	error = null;
	isReady = false;
	isFailed = false;
}

export const userSessionsStore = {
	get allSessions() {
		return sessions;
	},
	get isReady() {
		return isReady;
	},
	get isFailed() {
		return isFailed;
	},
	get error() {
		return error;
	},
	initialize,
	kickDevice,
	get isValid() {
		return isValid;
	},
	reset
};
