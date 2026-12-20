import { persisted } from 'svelte-persisted-store';

export type Theme = 'light' | 'dark' | 'system';
export const theme = persisted<Theme>('theme', 'light');

export type Font = 'casual' | 'plain' | 'fancy';
export const font = persisted<Font>('font', 'casual');
