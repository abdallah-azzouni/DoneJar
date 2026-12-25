export function isMacPlatform(): boolean {
	if (typeof navigator === 'undefined') return false;
	return /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);
}

export function modKeyLabel(): string {
	return isMacPlatform() ? '⌘' : 'Ctrl';
}

export function isModEnter(e: KeyboardEvent): boolean {
	if (e.key !== 'Enter') return false;
	if (e.altKey || e.shiftKey) return false;
	return isMacPlatform() ? e.metaKey || e.ctrlKey : e.ctrlKey;
}

export function isEditableTarget(target: EventTarget | null): boolean {
	if (!(target instanceof HTMLElement)) return false;
	if (target.isContentEditable) return true;
	const tag = target.tagName;
	return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

export function hasOpenOverlay(): boolean {
	if (typeof document === 'undefined') return false;
	return !!document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]');
}

const FOCUSABLE_SELECTOR = [
	'a[href]',
	'button:not([disabled])',
	'input:not([disabled]):not([type="hidden"])',
	'select:not([disabled])',
	'textarea:not([disabled])',
	'[tabindex]:not([tabindex="-1"])',
	'[contenteditable="true"]'
].join(',');

export function getFocusableElements(root: ParentNode = document): HTMLElement[] {
	return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter((el) => {
		if (el.tabIndex < 0) return false;
		if (el.closest('[inert]')) return false;
		const rect = el.getBoundingClientRect();
		return rect.width > 0 || rect.height > 0;
	});
}

export function focusNextFocusable(from: HTMLElement, root: ParentNode = document): void {
	const focusable = getFocusableElements(root);
	const index = focusable.indexOf(from);
	if (index === -1) return;
	focusable[index + 1]?.focus();
}
