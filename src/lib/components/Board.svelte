<script lang="ts">
	// components
	import StickyNote from '$lib/components/StickyNote.svelte';
	import ModEnterHint from '$lib/components/ModEnterHint.svelte';
	import BeakerPhysics from './BeakerPhysics.svelte';
	import SortFilter from '$lib/components/SortFilter.svelte';
	import { focusNextFocusable, hasOpenOverlay, isEditableTarget, isModEnter } from '$lib/keyboard';
	// popups
	import NoteMenu from '$lib/popups/noteMenu/NoteMenu.svelte';
	import JarMenu from '$lib/popups/JarMenu/JarMenu.svelte';
	// assets
	import frontJar from '$lib/assets/elements/front-jar.png';
	import backJar from '$lib/assets/elements/back-jar.png';
	// stores
	import { projectStore } from '$lib/stores/projects.svelte';
	import { columnRepository } from '$lib/db/dal';
	import { searchQuery } from '$lib/stores/search';
	import {
		openNoteMenu,
		noteMenu,
		confirmMenu,
		confirmMenuStore,
		editModeStore,
		projectMenuStore
	} from '$lib/stores/dialog';

	// actions
	import { moveNote } from '$lib/actions';
	import { type ColumnWithNotes, emptyColumn } from '$lib/types';
	import { notify } from '$lib/stores/notificationStore';
	import { columnService } from '$lib/db/dal';

	import {
		dropTargetForElements,
		monitorForElements
	} from '@atlaskit/pragmatic-drag-and-drop/element/adapter';
	import { fade, fly } from 'svelte/transition';
	import { getSortComparator } from '$lib/sort';
	import { untrack } from 'svelte';
	import { SvelteMap, SvelteSet, MediaQuery } from 'svelte/reactivity';
	import { MAX_COLUMNS, MAX_COLUMN_NAME_LENGTH } from '$lib/constants';
	import { nanoid } from 'nanoid';

	let jarMenuOpen = $state(false);
	const isWide = new MediaQuery('(min-width: 640px)');

	let scrollIdx = $state(0);

	let holdedNoteId = $state<string | null>(null);

	// ---

	let columns = $state<ColumnWithNotes[]>([]);

	let hoveredColumnId = $state<string | null>(null);
	let maxCapacity = $derived(projectStore.current?.maxCapacity ?? 100);

	// Parse search query.
	let parsedSearch = $derived.by(() => {
		const search = $searchQuery.trim().toLowerCase();
		if (!search) return { tokens: [], color: null, priority: null };

		const tokens = search.split(' ').filter(Boolean);
		const textTokens: string[] = [];
		let color: string | null = null;
		let priority: string | null = null;

		for (const token of tokens) {
			if (token.startsWith('color:')) color = token.slice(6);
			else if (token.startsWith('priority:')) priority = token.slice(9);
			else textTokens.push(token);
		}

		return { textTokens, color, priority };
	});

	// Load columns whenever current project changes.
	$effect(() => {
		const project = projectStore.current; // capture dependency synchronously
		void projectStore.projects; // capture projects store to update board.

		if (!project) {
			columns = [];
			return;
		}

		const sub = columnService.observeColumnsByProjectIdWithNotes(project.id).subscribe({
			next: (data) => (columns = data),
			error: (err) => notify({ type: 'error', message: String(err) })
		});

		const dndMonitorCleanup = monitorForElements({
			async onDrop({ source, location }) {
				const destination = location.current.dropTargets[0];
				if (!destination) return;

				const noteId = source.data.noteId as string;
				const sourceColumnId = source.data.columnId as string;
				const targetColumnId = destination.data.columnId as string;

				if (!noteId || !targetColumnId || sourceColumnId === targetColumnId) return;

				const result = await moveNote(noteId, targetColumnId);
				if (result && result.type === 'error') notify(result);
			}
		});

		return () => {
			sub.unsubscribe();
			dndMonitorCleanup();
		};
	});

	// Sort & Filter
	let availableColorsByColumn = $derived.by(() => {
		const map = new SvelteMap<string, string[]>();
		for (const col of columns) {
			const colors = new SvelteSet<string>();
			for (const note of col.notes) {
				if (note.color) colors.add(note.color);
			}
			map.set(col.id, Array.from(colors));
		}
		return map;
	});

	const columnItems = $derived.by(() => {
		return columns.map((col) => {
			if (col.specialType === 'jar') return col; // Skip filtering for jar column

			const parsedFilters = JSON.parse(col.filters || '{}');

			const cmp = col.sortKey ? getSortComparator(col.sortKey) : getSortComparator('newest');

			let filteredNotes = col.notes.filter((note) => {
				// A. Check Column Specific Filters
				if (parsedFilters.color?.length && !parsedFilters.color.includes(note.color)) return false;
				if (parsedFilters.priority?.length && !parsedFilters.priority.includes(note.priority || ''))
					return false;

				// B. Check Global Search Query
				if (parsedSearch.color && note.color?.toLowerCase() !== parsedSearch.color) return false;
				if (parsedSearch.priority && (note.priority ?? '').toLowerCase() !== parsedSearch.priority)
					return false;

				if (parsedSearch.textTokens && parsedSearch.textTokens.length > 0) {
					const plainText = note.description ?? '';
					const matchesSearch = parsedSearch.textTokens.every(
						(token) =>
							note.title.toLowerCase().includes(token) || plainText.toLowerCase().includes(token)
					);
					if (!matchesSearch) return false;
				}
				return true;
			});
			filteredNotes.sort(cmp);
			filteredNotes.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));

			return { ...col, filters: parsedFilters, notes: filteredNotes };
		});
	});

	function updateColumnSettings(
		columnId: string,
		sortKey: string | null,
		filters: Record<string, string[]>
	) {
		columnRepository.update({
			id: columnId,
			sortKey: sortKey,
			filters: JSON.stringify(filters)
		});
	}

	// Dynamic Svelte action mapping column registration to its inline ID context
	function dndColumn(node: HTMLElement, columnId: string) {
		const cleanup = dropTargetForElements({
			element: node,
			getData: () => ({ columnId }),
			onDragEnter: () => (hoveredColumnId = columnId),
			onDragLeave: () => {
				if (hoveredColumnId === columnId) hoveredColumnId = null;
			},
			onDrop: () => (hoveredColumnId = null)
		});

		return {
			destroy: cleanup
		};
	}

	function getColumnClass(specialType: 'jar' | 'inbox' | null | undefined): string {
		return specialType === 'inbox' ? 'w-[200%]' : 'w-full';
	}

	function getJarStatus(count: number) {
		const MAX_CAPACITY = maxCapacity;
		const t = Math.min(count / MAX_CAPACITY, 1);

		const nearFullThreshold = Math.floor(MAX_CAPACITY * 0.96);

		const stops = [
			{ at: 0.0, h: 200, s: 20, l: 96 }, // 0% — pale slate blue
			{ at: Math.min(5 / MAX_CAPACITY, 1), h: 260, s: 35, l: 90 }, // ~5 notes — soft lavender
			{ at: Math.min(15 / MAX_CAPACITY, 1), h: 150, s: 40, l: 85 }, // ~15 notes — sage green
			{ at: Math.min(30 / MAX_CAPACITY, 1), h: 90, s: 45, l: 80 }, // ~30 notes — olive/yellow-green
			{ at: Math.min(50 / MAX_CAPACITY, 1), h: 40, s: 55, l: 75 }, // ~50 notes — warm amber
			{ at: Math.min(100 / MAX_CAPACITY, 1), h: 20, s: 60, l: 65 }, // ~100 notes — burnt orange
			{ at: Math.min(250 / MAX_CAPACITY, 1), h: 350, s: 55, l: 55 }, // ~250 notes — deep rose
			{ at: 1.0, h: 0, s: 65, l: 45 } // 100% — full red
		];

		stops.sort((a, b) => a.at - b.at);

		let lower = stops[0];
		let upper = stops[stops.length - 1];
		for (let i = 0; i < stops.length - 1; i++) {
			if (t >= stops[i].at && t <= stops[i + 1].at) {
				lower = stops[i];
				upper = stops[i + 1];
				break;
			}
		}
		const span = upper.at - lower.at || 1;
		const localT = (t - lower.at) / span;

		const lerp = (a: number, b: number) => a + (b - a) * localT;
		const hue = lerp(lower.h, upper.h);
		const saturation = Math.min(lerp(lower.s, upper.s), 100);
		const lightness = Math.max(0, Math.min(lerp(lower.l, upper.l), 100));

		const bgColor = `hsl(${hue}, ${saturation}%, ${lightness}%)`;
		const borderColor = `hsl(${hue}, ${Math.min(saturation + 10, 100)}%, ${Math.max(lightness - 15, 0)}%)`;
		const textColor =
			lightness < 60 ? `hsl(${hue}, ${saturation}%, 20%)` : `hsl(${hue}, ${saturation}%, 35%)`;

		let message = 'Drop notes here';
		if (count >= MAX_CAPACITY) message = 'Jar is full, start a new one?';
		else if (count >= nearFullThreshold) message = `${count}/${MAX_CAPACITY}, nearly full`;

		return {
			style: {
				bg: bgColor,
				border: borderColor,
				text: textColor
			},
			pulse: count >= nearFullThreshold,
			message
		};
	}

	// --- Mobile Swipe Handlers ---
	let touchStartX = 0;
	let touchStartY = 0;

	function handleTouchStart(e: TouchEvent) {
		touchStartX = e.touches[0].clientX;
		touchStartY = e.touches[0].clientY;
	}

	function handleTouchEnd(e: TouchEvent) {
		// Prevent swiping while holding a note modal target active
		if (holdedNoteId !== null) return;

		const touchEndX = e.changedTouches[0].clientX;
		const touchEndY = e.changedTouches[0].clientY;

		const deltaX = touchEndX - touchStartX;
		const deltaY = touchEndY - touchStartY;

		// Verify gesture is primarily horizontal (> 50px delta & 1.5x greater than vertical movement)
		if (Math.abs(deltaX) > 50 && Math.abs(deltaX) > Math.abs(deltaY) * 1.5) {
			if (deltaX < 0 && scrollIdx < columnItems.length - 1) {
				scrollIdx += 1; // Swipe left -> Next Column
			} else if (deltaX > 0 && scrollIdx > 0) {
				scrollIdx -= 1; // Swipe right -> Previous Column
			}
		}
	}

	// =====================================================================
	// EDIT MODE
	// =====================================================================
	let editMode = $state(false);
	let saving = $state(false);
	let draftColumns = $state<ColumnWithNotes[]>([]);
	let addMenuOpen = $state(false);
	let lastAddedId = $state<string | null>(null);
	let editBoardEl = $state<HTMLElement>();
	const draftHasJar = $derived(draftColumns.some((c) => c.specialType === 'jar'));

	$effect(() => {
		const target = editModeStore.data;
		if (!target || editMode) return;
		const ready = columns.length > 0 && columns.every((c) => c.projectId === target);
		if (ready) untrack(() => enterEditMode());
	});

	// Title size steps down as columns are added. With 3 columns or fewer it stays
	// the original text-7xl, so the existing look does not change.
	const titleSize = $derived.by(() => {
		const n = editMode ? draftColumns.length : columnItems.length;
		if (n <= 3) return 'text-7xl';
		if (n === 4) return 'text-5xl max-w-full truncate';
		return 'text-3xl max-w-full truncate';
	});
	// Edit-mode input titles are one step smaller than view mode.
	const editTitleSize = $derived.by(() => {
		const n = draftColumns.length;
		if (n <= 3) return 'text-5xl';
		if (n === 4) return 'text-4xl';
		return 'text-2xl';
	});

	// Shared look for small edit-mode buttons (matches the existing doodle buttons).
	const ctrlBtn =
		'flex items-center justify-center rounded-lg border-2 border-black bg-white text-black shadow-[2px_2px_0px_#000] transition-all active:translate-y-0.5 active:shadow-none disabled:pointer-events-none disabled:opacity-30 disabled:shadow-none';

	function enterEditMode() {
		draftColumns = [...columns]
			.sort((a, b) => a.position - b.position)
			.map((c) => ({ ...c, notes: [...c.notes] }));
		addMenuOpen = false;
		lastAddedId = isWide.current ? (draftColumns[0]?.id ?? null) : null;
		editMode = true;
	}

	function cancelEdit() {
		// Throw the draft away, nothing was saved.
		editMode = false;
		draftColumns = [];
		addMenuOpen = false;
		editModeStore.data = null;
		editModeStore.close();
	}

	async function saveEdit() {
		if (saving) return;
		saving = true;
		draftColumns.forEach((column) => commitName(column));
		const existingById = new Map(columns.map((c) => [c.id, c]));
		const draftIds = new SvelteSet<string>();

		try {
			if (!projectStore.current?.id) throw new Error('Project not found');

			for (const draft of draftColumns) {
				draftIds.add(draft.id);
				const existing = existingById.get(draft.id);

				if (existing) {
					// Existing column: only write if something actually changed
					if (existing.name !== draft.name || existing.position !== draft.position) {
						await columnRepository.update({
							id: draft.id,
							name: draft.name,
							position: draft.position
						});
					}
				} else {
					const col = emptyColumn({
						id: draft.id,
						projectId: draft.projectId,
						name: draft.name,
						position: draft.position,
						specialType: draft.specialType
					});
					await columnRepository.add(col);
				}
			}

			// Anything real that is missing from the draft was deleted
			const columnsToDelete = columns.filter((c) => !draftIds.has(c.id));
			const inboxId = draftColumns.find((c) => c.specialType === 'inbox')!.id;

			if (columnsToDelete.length && !inboxId) throw new Error('Inbox column not found');
			for (const col of columnsToDelete) {
				for (const note of col.notes) {
					await moveNote(note.id, inboxId);
				}
				await columnRepository.deleteFullColumn(col.id);
			}
		} catch (error) {
			notify({ type: 'error', message: `Failed to save changes: ${String(error)}` });
			return;
		} finally {
			saving = false;
		}

		editMode = false;
		draftColumns = [];
		addMenuOpen = false;
		scrollIdx = 0;
		editModeStore.data = null;
		editModeStore.close();
	}

	function reindexDraft() {
		draftColumns.forEach((c, i) => (c.position = i));
	}

	function moveDraftColumn(index: number, dir: -1 | 1) {
		const target = index + dir;
		if (target < 0 || target >= draftColumns.length) return;
		[draftColumns[index], draftColumns[target]] = [draftColumns[target], draftColumns[index]];
		reindexDraft();
	}

	async function removeDraftColumn(id: string) {
		const col = draftColumns.find((c) => c.id === id);
		const inbox = draftColumns.find((c) => c.specialType === 'inbox');
		if (!col || !inbox || col.specialType === 'inbox') return; // inbox can never be deleted

		// Empty columns delete straight away. Columns with notes ask first.
		const count = col.notes.length;
		if (count > 0) {
			const confirmed = await confirmMenu({
				title: 'Delete Column?',
				body: `The "${col.name}" column will be deleted and its ${count} ${count === 1 ? 'note' : 'notes'} will be moved to "${inbox.name}".`,
				actionLabel: 'Delete',
				cancelLabel: 'Cancel',
				actionColor: 'danger'
			});
			if (!confirmed || !editMode) return;
		}

		inbox.notes = [...inbox.notes, ...col.notes.map((n) => ({ ...n, columnId: inbox.id }))];
		draftColumns = draftColumns.filter((c) => c.id !== id);
		reindexDraft();
	}

	function addDraftColumn(kind: 'note' | 'jar') {
		if (draftColumns.length >= MAX_COLUMNS) return;
		if (kind === 'jar' && draftHasJar) return; // only one jar allowed

		const newColumn = {
			id: nanoid(),
			userId: null,
			projectId: projectStore.current?.id,
			name: kind === 'jar' ? 'Jar' : 'New Column',
			filters: '[]',
			sortKey: null,
			specialType: kind === 'jar' ? 'jar' : null,
			position: draftColumns.length,
			notes: []
		} as unknown as ColumnWithNotes;
		draftColumns = [...draftColumns, newColumn];
		lastAddedId = newColumn.id;
		addMenuOpen = false;
	}

	function commitName(column: ColumnWithNotes) {
		// An empty name is not allowed: fall back to the saved name.
		if (column.name.trim()) {
			column.name = column.name.trim();
			return;
		}
		column.name = columns.find((c) => c.id === column.id)?.name ?? 'New Column';
	}

	// Focuses (and selects) the title input of a column that was just added.
	function autofocusIf(node: HTMLInputElement, active: boolean) {
		if (active) {
			node.focus();
			node.select();
		}
	}

	function focusColumnInput(columnId: string) {
		const input = editBoardEl?.querySelector<HTMLInputElement>(
			`input[data-column-input="${CSS.escape(columnId)}"]`
		);
		input?.focus();
		input?.select();
	}

	// Enter in a column name confirms it and advances through the other column
	// names; on the last one it leaves the field for the next control.
	function handleColumnNameKeydown(e: KeyboardEvent, column: ColumnWithNotes, index: number) {
		if (e.key !== 'Enter' || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
		e.preventDefault();
		commitName(column);
		const next = draftColumns[index + 1];
		if (next) {
			focusColumnInput(next.id);
		} else {
			focusNextFocusable(e.currentTarget as HTMLElement, document);
		}
	}

	function handleWindowKeydown(e: KeyboardEvent) {
		if (confirmMenuStore.isOpen || hasOpenOverlay()) return;

		if (editMode) {
			if (e.isComposing || e.repeat) return;
			if (e.key === 'Escape') {
				if (addMenuOpen) {
					e.preventDefault();
					addMenuOpen = false;
					return;
				}
				e.preventDefault();
				cancelEdit();
				return;
			}
			if (saving) return;
			if (isModEnter(e)) {
				e.preventDefault();
				void saveEdit();
			}
			return;
		}

		if (
			e.key.toLowerCase() !== 'n' ||
			e.ctrlKey ||
			e.metaKey ||
			e.altKey ||
			e.shiftKey ||
			e.isComposing ||
			e.repeat
		) {
			return;
		}
		if (isEditableTarget(e.target)) return;
		if (!projectStore.current?.id || noteMenu.isOpen || projectMenuStore.isOpen || jarMenuOpen)
			return;
		e.preventDefault();
		openNoteMenu();
	}
	// ===================== END EDIT MODE ==========================
</script>

<svelte:window onkeydown={handleWindowKeydown} />

{#snippet dropOverlay()}
	<div
		class="pointer-events-none absolute inset-0 z-40 m-4 rounded-xl border-2 border-dashed border-black/20 bg-[#f1ebd9]/50 backdrop-blur-[1px] transition-all duration-150 dark:border-white/20 dark:bg-black/50"
	>
		<span
			class="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-center font-main text-lg font-bold tracking-wide text-black/40 dark:text-[#f1ebd9]"
		>
			Drop note here
		</span>
	</div>
{/snippet}
{#snippet createNoteButton()}<button
		class="absolute right-0 bottom-0 m-2 size-15 cursor-pointer rounded-full border border-black bg-white p-2"
		onclick={() => openNoteMenu()}
		aria-label="New note"
		title="New note (N)"
	>
		<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 640"
			><!--!Font Awesome Free v7.1.0 by @fontawesome - https://fontawesome.com License - https://fontawesome.com/license/free Copyright 2026 Fonticons, Inc.--><path
				d="M352 128C352 110.3 337.7 96 320 96C302.3 96 288 110.3 288 128L288 288L128 288C110.3 288 96 302.3 96 320C96 337.7 110.3 352 128 352L288 352L288 512C288 529.7 302.3 544 320 544C337.7 544 352 529.7 352 512L352 352L512 352C529.7 352 544 337.7 544 320C544 302.3 529.7 288 512 288L352 288L352 128z"
			/></svg
		>
	</button>
{/snippet}
{#snippet jarColumn(column: ColumnWithNotes, isWide: boolean)}
	{@const status = getJarStatus(column.notes.length)}
	<div
		use:dndColumn={column.id}
		class="{isWide
			? 'relative m-2 flex max-h-full flex-col items-center'
			: 'relative flex h-full min-h-0 w-full flex-col items-center'} {isWide
			? getColumnClass(column.specialType)
			: ''}"
	>
		<div class="flex h-full w-full flex-col justify-between {isWide ? '' : 'gap-4'}">
			<!-- Jar Drop Area -->
			<div
				class="{status.pulse ? 'animate-pulse' : ''} {isWide
					? 'mt-20'
					: 'mt-4'} relative flex w-full flex-1 items-center justify-center rounded-xl border-2 border-(--jar-border) bg-(--jar-bg) p-4 text-(--jar-text) transition-all duration-300 dark:bg-(--jar-text) dark:text-(--jar-bg)"
				style="--jar-bg: {status.style.bg}; --jar-text: {status.style.text}; --jar-border: {status
					.style.border};"
			>
				{#each column.notes as note (note.id)}
					<div class="pointer-events-none absolute top-0 left-0 size-10 opacity-0"></div>
				{/each}
				<div class="flex items-center gap-2">
					<span class="font-main text-xl font-bold tracking-wide transition-all">
						{status.message}
					</span>
				</div>
			</div>

			<!-- Jar Interactive Container Box -->
			<div
				class="relative flex min-h-0 w-full flex-initial items-center justify-center {isWide
					? 'mt-4'
					: 'pb-4'}"
			>
				<button
					type="button"
					class="group relative {isWide
						? 'max-h-11/12'
						: 'max-h-[50vh]'} overflow-hidden rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
					onclick={() => {
						jarMenuOpen = true;
					}}
				>
					<img
						src={backJar}
						alt=""
						class="pointer-events-none block w-full object-contain opacity-0 dark:invert"
					/>
					<img
						src={backJar}
						alt="Jar container graphic background"
						class="pointer-events-none absolute inset-0 z-0 h-full w-full object-contain dark:invert"
					/>
					<div class="absolute top-[18%] right-[5%] bottom-[5%] left-[5%] z-5">
						<BeakerPhysics items={column.notes} {maxCapacity} />
					</div>
					<img
						src={frontJar}
						alt="Jar container graphic foreground"
						class="pointer-events-none absolute inset-0 z-10 h-full w-full object-contain"
					/>
				</button>
			</div>
		</div>
	</div>
{/snippet}
{#key noteMenu.isOpen}
	<NoteMenu />
{/key}

{#if columnItems.find((column) => column.specialType === 'jar')}
	<JarMenu
		bind:isOpen={jarMenuOpen}
		column={columns.find((column) => column.specialType === 'jar')!}
	/>
{/if}

{#if isWide.current && editMode}
	<div bind:this={editBoardEl} class="flex h-full w-full flex-row overflow-hidden text-text-main">
		{#each draftColumns as column, i (column.id)}
			{@const isInbox = column.specialType === 'inbox'}
			{@const isJar = column.specialType === 'jar'}
			<div
				class="relative m-2 flex max-h-full min-w-0 flex-col items-center {getColumnClass(
					column.specialType
				)}"
			>
				<!-- Rename. First in DOM so Tab goes from the name to this column's controls;
				     order-2 keeps it visually below them. -->
				<input
					type="text"
					bind:value={column.name}
					maxlength={MAX_COLUMN_NAME_LENGTH}
					aria-label="Column name"
					data-column-input={column.id}
					use:autofocusIf={column.id === lastAddedId}
					onblur={() => commitName(column)}
					onkeydown={(e) => handleColumnNameKeydown(e, column, i)}
					class="order-2 w-full min-w-0 border-b-2 border-dashed border-black/50 bg-transparent text-center font-main font-bold outline-none focus:border-solid focus:border-black dark:border-white/50 dark:focus:border-white {editTitleSize}"
				/>

				<!-- Controls: reorder arrows on the left, delete (or lock) on the right -->
				<div class="order-1 mb-2 flex w-full items-center justify-between">
					<div class="flex gap-2">
						<button
							type="button"
							class="{ctrlBtn} size-9"
							disabled={i === 0}
							aria-label="Move {column.name} left"
							onclick={() => moveDraftColumn(i, -1)}
						>
							<svg
								class="size-5"
								viewBox="0 0 24 24"
								fill="none"
								stroke="currentColor"
								stroke-width="2.5"
								stroke-linecap="round"
								stroke-linejoin="round"><path d="M15 18l-6-6 6-6" /></svg
							>
						</button>
						<button
							type="button"
							class="{ctrlBtn} size-9"
							disabled={i === draftColumns.length - 1}
							aria-label="Move {column.name} right"
							onclick={() => moveDraftColumn(i, 1)}
						>
							<svg
								class="size-5"
								viewBox="0 0 24 24"
								fill="none"
								stroke="currentColor"
								stroke-width="2.5"
								stroke-linecap="round"
								stroke-linejoin="round"><path d="M9 18l6-6-6-6" /></svg
							>
						</button>
					</div>

					{#if isInbox}
						<span
							class="flex size-9 items-center justify-center rounded-lg border-2 border-dashed border-black/40 text-black/50 dark:border-white/40 dark:text-white/60"
							title="The inbox can't be deleted"
						>
							<svg
								class="size-5"
								viewBox="0 0 24 24"
								fill="none"
								stroke="currentColor"
								stroke-width="2.5"
								stroke-linecap="round"
								stroke-linejoin="round"
								aria-label="Inbox can't be deleted"
								><rect x="5" y="11" width="14" height="10" rx="2" /><path
									d="M8 11V7a4 4 0 0 1 8 0v4"
								/></svg
							>
						</span>
					{:else}
						<button
							type="button"
							class="{ctrlBtn} size-9 hover:bg-red-100"
							aria-label="Delete {column.name}"
							onclick={() => removeDraftColumn(column.id)}
						>
							<svg
								class="size-5"
								viewBox="0 0 24 24"
								fill="none"
								stroke="currentColor"
								stroke-width="2.5"
								stroke-linecap="round"
								stroke-linejoin="round"
								><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6" /></svg
							>
						</button>
					{/if}
				</div>

				<!-- Body: dashed outline, notes shown dimmed and not interactive -->
				<div class="relative order-3 mt-2 min-h-0 w-full flex-1">
					<div
						class="h-full w-full overflow-hidden rounded-xl border-2 border-dashed border-black/40 bg-panel dark:border-white/40"
					>
						{#if isJar}
							<div
								inert
								class="flex h-full w-full flex-col items-center justify-center gap-3 p-4 opacity-60"
							>
								<img src={frontJar} alt="" class="max-h-1/2 w-auto object-contain" />
								<span class="font-main text-xl font-bold">
									{column.notes.length}
									{column.notes.length === 1 ? 'note' : 'notes'}
								</span>
							</div>
						{:else}
							<div
								inert
								class="pointer-events-none grid w-full grid-cols-[repeat(auto-fill,minmax(120px,1fr))] content-start items-start gap-4 p-4 opacity-40 grayscale"
							>
								{#each column.notes as note (note.id)}
									<div class="p-2">
										<StickyNote {note} />
									</div>
								{/each}
							</div>
						{/if}
					</div>
				</div>
			</div>
		{/each}

		<!-- Add column slot: hidden once the max is reached -->
		{#if draftColumns.length < MAX_COLUMNS}
			<div class="m-2 flex w-28 shrink-0 flex-col items-center justify-center gap-3">
				<button
					type="button"
					class="flex size-16 items-center justify-center rounded-full border-2 border-dashed border-black/50 text-black/60 transition-all hover:border-solid hover:bg-white dark:border-white/50 dark:text-white/70 dark:hover:text-black"
					aria-label="Add column"
					aria-expanded={addMenuOpen}
					onclick={() => (draftHasJar ? addDraftColumn('note') : (addMenuOpen = !addMenuOpen))}
				>
					<svg
						class="size-8"
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						stroke-width="2.5"
						stroke-linecap="round"><path d="M12 5v14M5 12h14" /></svg
					>
				</button>
				{#if addMenuOpen}
					<div class="flex w-full flex-col gap-2" transition:fly={{ y: -8, duration: 150 }}>
						<button
							type="button"
							class="{ctrlBtn} w-full px-2 py-1.5 font-main text-lg font-bold hover:bg-amber-200"
							onclick={() => addDraftColumn('note')}>Notes</button
						>
						<button
							type="button"
							class="{ctrlBtn} w-full px-2 py-1.5 font-main text-lg font-bold hover:bg-amber-200"
							onclick={() => addDraftColumn('jar')}>Jar</button
						>
					</div>
				{/if}
			</div>
		{/if}
	</div>

	<!-- Floating Cancel / Save bar (wrapper keeps the fly transform off the centering) -->
	<div class="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center">
		<div
			transition:fly={{ y: 24, duration: 200 }}
			class="pointer-events-auto flex items-center gap-3 rounded-2xl border-2 border-black bg-white p-2 text-black shadow-[3px_3px_0px_#000]"
		>
			<span class="px-2 font-main text-xl font-bold">Editing columns</span>
			<button
				type="button"
				class="{ctrlBtn} px-4 py-1.5 font-main text-xl font-bold"
				onclick={cancelEdit}>Cancel</button
			>
			<button
				type="button"
				class="inline-flex items-center gap-2 rounded-lg border-2 border-black bg-amber-200 px-4 py-1.5 font-main text-xl font-bold shadow-[2px_2px_0px_#000] transition-all active:translate-y-0.5 active:shadow-none"
				onclick={saveEdit}
				disabled={saving}
			>
				{#if saving}Saving...{:else}
					Save
					<ModEnterHint />{/if}
			</button>
		</div>
	</div>
{:else if isWide.current}
	<div class="flex h-full w-full flex-row overflow-hidden text-text-main">
		{#each columnItems as column (column.id)}
			{#if column.specialType === 'jar'}
				{@render jarColumn(column, true)}
			{:else}
				<div
					use:dndColumn={column.id}
					class="relative m-2 flex max-h-full flex-col items-center {getColumnClass(
						column.specialType
					)}"
				>
					<span class="mb-2 font-main font-bold {titleSize}">{column.name}</span>
					<div class="absolute top-22 right-4 z-10">
						<SortFilter
							activeSortKey={column.sortKey}
							activeFilters={column.filters}
							colorOptions={availableColorsByColumn.get(column.id) ?? []}
							onSettingsChanged={(newFilters, newSortKey) =>
								updateColumnSettings(column.id, newSortKey, newFilters)}
						/>
					</div>
					<div class="relative min-h-0 w-full flex-1">
						<div class="doodle-border h-full w-full overflow-y-auto bg-panel">
							<div class="relative flex h-full w-full flex-col items-center justify-start">
								<div
									class="grid w-full grid-cols-[repeat(auto-fill,minmax(120px,1fr))] content-start items-start gap-4 p-4"
								>
									{#each column.notes as note (note.id)}
										<div class="p-2">
											<StickyNote {note} />
										</div>
									{/each}
								</div>
							</div>
						</div>
						{#if column.id === hoveredColumnId}{@render dropOverlay()}{/if}
					</div>
					{#if column.specialType === 'inbox'}{@render createNoteButton()}{/if}
				</div>
			{/if}
		{/each}
	</div>
{:else}
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div
		class="flex h-full w-full flex-col items-center overflow-hidden p-2 text-text-main"
		ontouchstart={handleTouchStart}
		ontouchend={handleTouchEnd}
	>
		{#each columnItems as column (column.id)}
			{#if column.position === scrollIdx}
				{#if column.specialType === 'jar'}
					{@render jarColumn(column, false)}
				{:else}
					<div use:dndColumn={column.id} class="relative flex h-full min-h-0 w-full flex-col">
						<!-- Mobile Column Header -->
						<div
							class="flex w-full shrink-0 items-center justify-between border-b-2 border-gray-500 px-1 pb-2"
						>
							<span class="font-main text-5xl font-bold">{column.name}</span>
							<SortFilter
								activeSortKey={column.sortKey}
								activeFilters={column.filters}
								colorOptions={availableColorsByColumn.get(column.id) ?? []}
								onSettingsChanged={(newFilters, newSortKey) =>
									updateColumnSettings(column.id, newSortKey, newFilters)}
							/>
						</div>

						<!-- Scrollable Note Grid Container -->
						<div class="relative mt-4 min-h-0 w-full flex-1">
							<div class="doodle-border relative h-full w-full overflow-y-auto bg-panel">
								<div class="relative min-h-full w-full">
									<!-- Smooth Fade-in Overlay Modal -->
									{#if holdedNoteId !== null}
										<button
											transition:fade={{ duration: 180 }}
											class="fixed inset-0 z-40 bg-black/40 backdrop-blur-[1px]"
											aria-label="Backdrop, click to cancel moving note"
											onclick={() => (holdedNoteId = null)}
										></button>

										<div
											transition:fly={{ y: 24, duration: 200 }}
											class="fixed bottom-[10%] z-51 flex w-full flex-row items-center justify-center gap-4 px-6"
										>
											{#each columnItems as col (col.position)}
												{#if col.position !== scrollIdx}
													<button
														class="flex items-center gap-2 rounded-xl border-2 border-black bg-white px-4 py-2 font-main text-2xl font-bold tracking-wide shadow-[3px_3px_0px_#000] transition-all hover:bg-amber-200 active:translate-y-0.5 active:shadow-none"
														onclick={() => {
															scrollIdx = col.position;
															moveNote(holdedNoteId ?? '', col.id);
															holdedNoteId = null;
														}}
													>
														{#if col.specialType === 'jar'}
															<img src={frontJar} alt="" class="h-7 w-auto object-contain" />
														{/if}
														<span>{col.name}</span>
													</button>
												{/if}
											{/each}
										</div>
									{/if}

									<div
										class="grid w-full grid-cols-[repeat(auto-fill,minmax(120px,1fr))] content-start items-start gap-4 p-4"
									>
										{#each column.notes as note (note.id)}
											<div
												class="p-2 transition-all duration-200 {holdedNoteId !== null
													? note.id === holdedNoteId
														? 'z-50 scale-110 shadow-2xl'
														: 'opacity-25 grayscale'
													: ''}"
											>
												<StickyNote {note} bind:holdedNoteId />
											</div>
										{/each}
									</div>
								</div>
							</div>
							{#if column.id === hoveredColumnId}{@render dropOverlay()}{/if}
						</div>

						{#if column.specialType === 'inbox'}{@render createNoteButton()}{/if}
					</div>
				{/if}
			{/if}
		{/each}

		<!-- Bottom Dot Navigation -->
		<div class="mt-10 mb-7 flex items-center gap-4">
			{#each columnItems as column (column.id)}
				<input
					name="nav"
					type="radio"
					value={column.position}
					bind:group={scrollIdx}
					class="relative size-7 appearance-none rounded-full border-2
                            border-gray-500
                            checked:after:absolute
                            checked:after:top-1/2
                            checked:after:left-1/2
                            checked:after:size-4
                            checked:after:-translate-x-1/2
                            checked:after:-translate-y-1/2
                            checked:after:rounded-full
                            checked:after:bg-gray-700
                            checked:after:content-['']"
				/>
			{/each}
		</div>
	</div>

	<!-- ===== EDIT MODE (mobile): "Manage columns" bottom sheet, UI ONLY. =====
	     Sits outside the swipe container so it never triggers the swipe handlers.
	     The backdrop does not dismiss it: edits are only left with Cancel or Save. -->
	{#if editMode}
		<div
			transition:fade={{ duration: 180 }}
			class="fixed inset-0 z-40 bg-black/40 backdrop-blur-[1px]"
			aria-hidden="true"
		></div>

		<div
			transition:fly={{ y: 400, duration: 240 }}
			role="dialog"
			aria-label="Manage columns"
			class="fixed inset-x-0 bottom-0 z-50 flex max-h-[85dvh] flex-col rounded-t-2xl border-2 border-b-0 border-black bg-panel px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-text-main shadow-[0px_-3px_0px_#000]"
		>
			<div class="mb-3 flex shrink-0 items-baseline justify-between">
				<span class="font-main text-3xl font-bold">Manage columns</span>
				<span class="font-main text-lg opacity-60">{draftColumns.length} of {MAX_COLUMNS}</span>
			</div>

			<div class="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pb-2">
				{#each draftColumns as column, i (column.id)}
					{@const isInbox = column.specialType === 'inbox'}
					{@const isJar = column.specialType === 'jar'}
					<div
						class="flex shrink-0 items-center gap-2 rounded-xl border-2 border-dashed border-black/40 p-2 dark:border-white/40"
					>
						<!-- Reorder: up / down -->
						<div class="flex flex-col gap-1">
							<button
								type="button"
								class="{ctrlBtn} h-9 w-10"
								disabled={i === 0}
								aria-label="Move {column.name} up"
								onclick={() => moveDraftColumn(i, -1)}
							>
								<svg
									class="size-5"
									viewBox="0 0 24 24"
									fill="none"
									stroke="currentColor"
									stroke-width="2.5"
									stroke-linecap="round"
									stroke-linejoin="round"><path d="M6 15l6-6 6 6" /></svg
								>
							</button>
							<button
								type="button"
								class="{ctrlBtn} h-9 w-10"
								disabled={i === draftColumns.length - 1}
								aria-label="Move {column.name} down"
								onclick={() => moveDraftColumn(i, 1)}
							>
								<svg
									class="size-5"
									viewBox="0 0 24 24"
									fill="none"
									stroke="currentColor"
									stroke-width="2.5"
									stroke-linecap="round"
									stroke-linejoin="round"><path d="M6 9l6 6 6-6" /></svg
								>
							</button>
						</div>

						<!-- Rename + note count -->
						<div class="flex min-w-0 flex-1 flex-col">
							<div class="flex items-center gap-2">
								{#if isJar}
									<img src={frontJar} alt="" class="h-7 w-auto shrink-0 object-contain" />
								{/if}
								<input
									type="text"
									bind:value={column.name}
									maxlength={MAX_COLUMN_NAME_LENGTH}
									aria-label="Column name"
									use:autofocusIf={column.id === lastAddedId}
									onblur={() => commitName(column)}
									onkeydown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
									class="w-full min-w-0 border-b-2 border-dashed border-black/50 bg-transparent font-main text-2xl font-bold outline-none focus:border-solid focus:border-black dark:border-white/50 dark:focus:border-white"
								/>
							</div>
							<span class="mt-1 font-main text-base opacity-60">
								{column.notes.length}
								{column.notes.length === 1 ? 'note' : 'notes'}
							</span>
						</div>

						<!-- Delete (or lock for the inbox) -->
						{#if isInbox}
							<span
								class="flex size-10 shrink-0 items-center justify-center rounded-lg border-2 border-dashed border-black/40 text-black/50 dark:border-white/40 dark:text-white/60"
								title="The inbox can't be deleted"
							>
								<svg
									class="size-5"
									viewBox="0 0 24 24"
									fill="none"
									stroke="currentColor"
									stroke-width="2.5"
									stroke-linecap="round"
									stroke-linejoin="round"
									aria-label="Inbox can't be deleted"
									><rect x="5" y="11" width="14" height="10" rx="2" /><path
										d="M8 11V7a4 4 0 0 1 8 0v4"
									/></svg
								>
							</span>
						{:else}
							<button
								type="button"
								class="{ctrlBtn} size-10 shrink-0 hover:bg-red-100"
								aria-label="Delete {column.name}"
								onclick={() => removeDraftColumn(column.id)}
							>
								<svg
									class="size-5"
									viewBox="0 0 24 24"
									fill="none"
									stroke="currentColor"
									stroke-width="2.5"
									stroke-linecap="round"
									stroke-linejoin="round"
									><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6" /></svg
								>
							</button>
						{/if}
					</div>
				{/each}

				<!-- Add column -->
				{#if draftColumns.length < MAX_COLUMNS}
					<button
						type="button"
						class="flex shrink-0 items-center justify-center gap-2 rounded-xl border-2 border-dashed border-black/50 py-3 font-main text-xl font-bold text-black/70 transition-all active:bg-white dark:border-white/50 dark:text-white/70 dark:active:text-black"
						aria-expanded={addMenuOpen}
						onclick={() => (draftHasJar ? addDraftColumn('note') : (addMenuOpen = !addMenuOpen))}
					>
						<svg
							class="size-6"
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							stroke-width="2.5"
							stroke-linecap="round"><path d="M12 5v14M5 12h14" /></svg
						>
						Add column
					</button>
					{#if addMenuOpen}
						<div class="grid shrink-0 grid-cols-2 gap-3" transition:fly={{ y: -8, duration: 150 }}>
							<button
								type="button"
								class="{ctrlBtn} py-2 font-main text-xl font-bold active:bg-amber-200"
								onclick={() => addDraftColumn('note')}>Notes</button
							>
							<button
								type="button"
								class="{ctrlBtn} py-2 font-main text-xl font-bold active:bg-amber-200"
								onclick={() => addDraftColumn('jar')}>Jar</button
							>
						</div>
					{/if}
				{:else}
					<span class="shrink-0 text-center font-main text-base opacity-60"
						>Maximum of {MAX_COLUMNS} columns reached</span
					>
				{/if}
			</div>

			<!-- Cancel / Save -->
			<div class="mt-3 grid shrink-0 grid-cols-2 gap-3">
				<button
					type="button"
					class="{ctrlBtn} py-2 font-main text-xl font-bold"
					onclick={cancelEdit}>Cancel</button
				>
				<button
					type="button"
					class="rounded-lg border-2 border-black bg-amber-200 py-2 font-main text-xl font-bold text-black shadow-[2px_2px_0px_#000] transition-all active:translate-y-0.5 active:shadow-none"
					onclick={saveEdit}
					disabled={saving}
				>
					{#if saving}Saving...{:else}Save{/if}
				</button>
			</div>
		</div>
	{/if}
{/if}
