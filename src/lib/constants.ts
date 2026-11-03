// ── Text limits ────────────────────────────────────────────────────────────────
export const MAX_NOTE_TITLE_LENGTH = 50;
export const MAX_PROJECT_NAME_LENGTH = 50;

export const MAX_DESCRIPTION_LENGTH = 25000;
export const MAX_NOTE_ATTACHMENTS_SIZE = 5 * 1024 * 1024; // 5MB

// ── Free limits ────────────────────────────────────────────────────────────────
export const FREE_MAX_PROJECTS = 3;

// ── Default values ─────────────────────────────────────────────────────────────
export const DEFAULT_NOTE_COLOR = '#ffcb13';
export const DEFAULT_PROJECT_COLOR = '#495057';

export const DEFAULT_MENU_COLORS = [
	'#ffcb13',
	'#ff8605',
	'#d73920',
	'#21a1de',
	'#008040',
	'#5b2067',
	'#102457',
	'#d4dde4'
];

// ── Regex ──────────────────────────────────────────────────────────────────────
export const HEX_COLOR_REGEX = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

// ── Routes ────────────────────────────────────────────────────────────────────
export const ROUTES = {
	APP: '/app',
	PROJECT: (id: string): `/app/project/${string}` => `/app/project/${id}`,
	PASSWORD_RESET: '/auth/reset-password'
} as const;

// ── Database ─────────────────────────────────────────────────────────────────
export const DB_NAME = 'donejar_client';
