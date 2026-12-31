<script lang="ts">
	import { createNote, editNote, moveNote, deleteNote } from '$lib/actions';
	import { columnRepository } from '$lib/db/dal';
	import { Dialog } from 'bits-ui';
	import DatePicker from './DatePicker.svelte';
	import QEditor from '$lib/components/QEditor.svelte';
	import ModEnterHint from '$lib/components/ModEnterHint.svelte';
	import { formatDueDate, isDueDatePast } from '$lib/UiHelper';
	import { isModEnter } from '$lib/keyboard';
	import { now } from '$lib/stores/timer';
	import { notify } from '$lib/stores/notificationStore';
	import { emptyNote, failure, type ActionResult } from '$lib/types';
	import type { NoteDocType } from '$lib/db/schemas/index';
	import { MAX_NOTE_TITLE_LENGTH, DEFAULT_NOTE_COLOR, DEFAULT_MENU_COLORS } from '$lib/constants';
	import { confirmMenu, confirmMenuStore, noteMenu } from '$lib/stores/dialog';
	import { projectStore } from '$lib/stores/projects.svelte';
	import { untrack } from 'svelte';
	import { onMount } from 'svelte';
	import { textColorFromHex } from '$lib/UiHelper';
	import { MediaQuery } from 'svelte/reactivity';

	// ─── Working Note State ───────────────────────────
	let workingNote = $state(
		untrack(() => {
			if (noteMenu.data?.note) return { ...noteMenu.data.note };
			let newNote: NoteDocType = emptyNote;
			newNote.color = DEFAULT_NOTE_COLOR;

			return newNote;
		})
	);

	const isCustomColor = $derived(!DEFAULT_MENU_COLORS.includes(workingNote.color));

	let original_description = $state('');

	let showDatePicker = $state(false);
	let settingsExpanded = $state(false);
	let qeditor = $state<{ focusContent: () => void }>();
	let noteFormEl = $state<HTMLFormElement>();

	// ─── Handlers ────────────────────────────────────
	function handleTitleKeydown(e: KeyboardEvent) {
		if (e.isComposing) return;
		if (e.key === 'Tab' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
			e.preventDefault();
			qeditor?.focusContent();
			return;
		}
		if (e.key !== 'Enter') return;
		e.preventDefault();
		qeditor?.focusContent();
	}

	async function handleSubmit() {
		workingNote.projectId = noteProjectId;
		let col = workingNote.columnId ? await columnRepository.get(workingNote.columnId) : undefined;
		if (workingNote.columnId === '' || col?.projectId !== noteProjectId) {
			col = await columnRepository.findInboxColumn(noteProjectId);
			workingNote.columnId = col?.id || '';
		}

		if (original_description != workingNote.description) {
			workingNote.description_updatedAt = new Date().toISOString();
		}

		const plain = $state.snapshot(workingNote) as unknown as NoteDocType; // snapshot to unwarp any proxies made by $state

		let result: ActionResult;
		if (workingNote.id === '') {
			result = await createNote(plain);
		} else {
			result = await editNote(plain);
		}

		if (result.type === 'error') {
			notify(result);
			return;
		}

		noteMenu.close();
	}

	function handleCancel() {
		noteMenu.close();
	}

	async function handleRestore() {
		const col = await columnRepository.findInboxColumn(noteProjectId);
		if (!col) {
			notify(failure('No inbox column found for this project.'));
			return;
		}
		const plain = $state.snapshot(workingNote) as unknown as NoteDocType;
		await moveNote(plain.id, col.id);
		noteMenu.close();
		notify({ type: 'success', message: 'Note restored successfully' });
	}

	let noteProjectId: string = $state('');
	onMount(async () => {
		original_description = workingNote.description || '';

		noteProjectId = projectStore.current?.id || '';
	});

	async function handleDeleteNote() {
		if (workingNote.id === '') {
			notify({
				type: 'error',
				message: 'Cannot delete a note that has not been saved yet.'
			});
			return;
		}
		const result = await confirmMenu({
			title: 'Delete Note?',
			body: `The "${workingNote.title}" note and all of its data will be permanently deleted.`,
			actionLabel: 'Delete',
			cancelLabel: 'Cancel',
			actionColor: 'danger'
		});
		if (result) {
			noteMenu.close();
			const res = await deleteNote(workingNote.id);
			notify(res);
		}
	}

	const readOnly = $derived(noteMenu.data?.readOnly === true);
	const isWide = new MediaQuery('(min-width: 640px)');

	// On mobile, settings start collapsed every time a note is opened.
	$effect(() => {
		if (noteMenu.isOpen) settingsExpanded = false;
	});

	$effect(() => {
		if (!noteMenu.isOpen) return;

		const handleKeydown = (e: KeyboardEvent) => {
			if (!isModEnter(e) || e.isComposing || e.repeat) return;
			if (readOnly || showDatePicker || confirmMenuStore.isOpen) return;
			e.preventDefault();
			e.stopPropagation();
			noteFormEl?.requestSubmit();
		};

		window.addEventListener('keydown', handleKeydown, true);
		return () => window.removeEventListener('keydown', handleKeydown, true);
	});
</script>

<DatePicker
	bind:isOpen={showDatePicker}
	initialDate={workingNote.dueDateTimestamp
		? {
				timestamp: workingNote.dueDateTimestamp,
				hasTime: workingNote.dueDateHasTime ?? false
			}
		: undefined}
	onSave={(date) => {
		workingNote.dueDateTimestamp = date?.timestamp ?? null;
		workingNote.dueDateHasTime = date?.hasTime ?? false;
	}}
/>
<Dialog.Root bind:open={noteMenu.isOpen}>
	<Dialog.Portal to="body">
		<Dialog.Overlay class="fixed inset-0 z-9998 bg-black/50 backdrop-blur-[1px]" />
		<Dialog.Content
			interactOutsideBehavior="ignore"
			onOpenAutoFocus={(e) => {
				if (!isWide.current) e.preventDefault();
			}}
			class="fixed top-1/2 left-1/2 z-9998 h-[95vh] w-[90vw] -translate-1/2 rounded-2xl p-6 text-text-main shadow-lg sm:h-5/6 sm:w-5/6"
		>
			<div class="flex h-full flex-col sm:flex-row">
				<form
					id="title-description-form"
					bind:this={noteFormEl}
					class="flex min-h-0 w-full flex-1 flex-col space-y-2 pr-2 sm:max-h-full sm:min-h-full sm:flex-initial"
					onsubmit={handleSubmit}
				>
					<input
						type="text"
						class="doodle-border w-full bg-panel text-2xl font-bold outline-none disabled:pointer-events-none"
						placeholder="Note title..."
						maxlength={MAX_NOTE_TITLE_LENGTH}
						bind:value={workingNote.title}
						onkeydown={handleTitleKeydown}
						required
						disabled={readOnly}
					/>
					<hr class=" border border-gray-500" />

					<div class="min-h-0 flex-1 overflow-hidden">
						<QEditor
							bind:this={qeditor}
							bind:description={workingNote.description}
							isReadOnly={readOnly}
						/>
					</div>
					{#if isWide.current}
						<div class="mx-2 mt-auto flex justify-end gap-3 border-t-2 border-gray-200 pt-4">
							<button
								class="rounded-2xl border-2 border-black bg-panel px-6 py-2 font-bold transition-transform active:translate-y-1"
								type="button"
								onclick={handleCancel}
							>
								Cancel
							</button>
							{#if !readOnly}
								<button
									class="inline-flex items-center justify-center gap-2 rounded-2xl border-2 border-black bg-green-400 px-8 py-2 font-bold shadow-[4px_4px_0px_rgba(0,0,0,1)] transition-all active:translate-x-0.5 active:translate-y-0.5 active:shadow-none"
									type="submit"
									form="title-description-form"
								>
									Save Note
									<ModEnterHint />
								</button>
							{:else}
								<button
									class="rounded-2xl border-2 border-black bg-yellow-400 px-8 py-2 font-bold"
									type="button"
									onclick={() => handleRestore()}
								>
									Restore
								</button>
							{/if}
						</div>
					{/if}
				</form>
				{#if !isWide.current}
					<button
						type="button"
						class="flex w-full shrink-0 items-center justify-between gap-2 border-t-2 border-gray-200 py-2 font-main text-lg"
						aria-expanded={settingsExpanded}
						aria-controls="note-settings-panel"
						onclick={() => (settingsExpanded = !settingsExpanded)}
					>
						<span class="flex shrink-0 items-center gap-2">
							<svg
								class="size-5 shrink-0"
								viewBox="0 0 24 24"
								fill="none"
								stroke="currentColor"
								stroke-width="2"
								stroke-linecap="round"
								aria-hidden="true"
							>
								<line x1="21" x2="14" y1="4" y2="4" />
								<line x1="10" x2="3" y1="4" y2="4" />
								<line x1="21" x2="12" y1="12" y2="12" />
								<line x1="8" x2="3" y1="12" y2="12" />
								<line x1="21" x2="16" y1="20" y2="20" />
								<line x1="12" x2="3" y1="20" y2="20" />
								<line x1="14" x2="14" y1="2" y2="6" />
								<line x1="8" x2="8" y1="10" y2="14" />
								<line x1="16" x2="16" y1="18" y2="22" />
							</svg>
							Settings
						</span>
						<span class="flex min-w-0 items-center gap-2 text-base">
							<span
								class="size-3 shrink-0 rounded-full border border-black"
								style:background-color={workingNote.color}
							></span>
							{#if workingNote.priority}
								<span
									class="shrink-0 font-bold {workingNote.priority === 'low'
										? 'text-blue-700'
										: workingNote.priority === 'medium'
											? 'text-amber-600'
											: 'text-red-600'}"
								>
									{workingNote.priority === 'low'
										? 'Low'
										: workingNote.priority === 'medium'
											? 'Medium'
											: 'High'}
								</span>
							{/if}
							{#if workingNote.priority && workingNote.dueDateTimestamp}
								<span class="shrink-0 text-gray-400">·</span>
							{/if}
							{#if workingNote.dueDateTimestamp}
								<span
									class="truncate {isDueDatePast(
										workingNote.dueDateTimestamp,
										workingNote.dueDateHasTime,
										new Date()
									)
										? 'text-red-500'
										: ''}"
								>
									{formatDueDate(workingNote.dueDateTimestamp, workingNote.dueDateHasTime, $now)}
								</span>
							{/if}
							<svg
								class="size-4 shrink-0 transition-transform {settingsExpanded ? 'rotate-180' : ''}"
								viewBox="0 0 24 24"
								fill="none"
								stroke="currentColor"
								stroke-width="2"
								stroke-linecap="round"
								stroke-linejoin="round"
								aria-hidden="true"
							>
								<path d="m6 9 6 6 6-6" />
							</svg>
						</span>
					</button>
				{/if}
				{#if isWide.current || settingsExpanded}
					<div
						id="note-settings-panel"
						class="flex max-h-[45%] w-full shrink-0 flex-col gap-1 overflow-y-auto border-gray-500 pl-4 font-main text-xl sm:max-h-none sm:w-5/6 sm:shrink sm:overflow-hidden sm:border-l-2 md:w-2/3 lg:w-1/2 xl:w-2/5 2xl:w-1/3"
					>
						<div
							class="space-y-2 overflow-x-hidden overflow-y-auto *:flex *:flex-row *:gap-3 sm:space-y-0 sm:*:flex-col sm:*:gap-0"
						>
							<div>
								<span class="mb-1 block">Project</span>
								<div class="relative">
									<span class="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2">📁</span>
									<select
										bind:value={noteProjectId}
										disabled={readOnly}
										class="doodle-border w-full cursor-pointer bg-panel pr-4 pl-10 disabled:appearance-none"
									>
										{#each projectStore.projects as project (project.id)}
											<option value={project.id}>{project.name}</option>
										{/each}
									</select>
								</div>
							</div>
							<div>
								<span class="mb-1 block">Color</span>
								<div class="flex gap-1 p-1">
									{#if !readOnly}
										<div class="grid grid-cols-[repeat(4,auto)_auto] justify-start gap-2">
											{#each DEFAULT_MENU_COLORS as paletteColor (paletteColor)}
												<button
													type="button"
													class="size-9 rounded-xl border-2 border-black transition-all hover:scale-110 active:scale-100 dark:border-white"
													style:background-color={paletteColor}
													class:border-4={workingNote.color === paletteColor}
													onclick={() => (workingNote.color = paletteColor)}
													title="Select color {paletteColor}"
												></button>
											{/each}
	
											<label
												class="relative col-start-5 row-span-2 row-start-1 flex w-9 cursor-pointer items-center justify-center rounded-xl border-2 border-border-main transition-all hover:scale-105 active:scale-100"
												class:border-dashed={!isCustomColor}
												class:hover:bg-black={!isCustomColor}
												class:border-4={isCustomColor}
												style:background-color={isCustomColor ? workingNote.color : 'transparent'}
												title="Pick a custom color"
											>
												<span
													class="text-xl font-bold"
													style:color={isCustomColor
														? textColorFromHex(workingNote.color)
														: 'var(--text-main)'}
												>
													+
												</span>
												<input
													type="color"
													bind:value={workingNote.color}
													class="absolute inset-0 size-full cursor-pointer opacity-0"
												/>
											</label>
										</div>
									{:else}
										<button
											type="button"
											disabled={true}
											class="pointer-events-none size-10 rounded-xl border-2 border-black transition-all"
											style:background-color={workingNote.color}
											title="Color {workingNote.color}"
										>
										</button>
									{/if}
								</div>
							</div>
	
							<div>
								<span class="mb-1 block">Due Date</span>
								<button
									disabled={readOnly}
									class="doodle-border flex w-full items-center justify-center gap-2 bg-panel py-2 disabled:pointer-events-none"
									onclick={() => (showDatePicker = true)}
								>
									{#if workingNote.dueDateTimestamp}
										<span
											class={isDueDatePast(
												workingNote.dueDateTimestamp,
												workingNote.dueDateHasTime,
												new Date()
											)
												? 'text-red-500'
												: ''}
										>
											{formatDueDate(workingNote.dueDateTimestamp, workingNote.dueDateHasTime, $now)}
										</span>
									{:else if !readOnly}
										<span class="text-gray-400">Set Date...</span>
									{:else}
										<span class="text-gray-400">No Due Date</span>
									{/if}
								</button>
							</div>
							<div>
								<span class="mb-1 block"
									>{readOnly && !workingNote.priority ? 'No Priority' : 'Priority'}</span
								>
								<div class="flex w-full items-center gap-2 font-main text-2xl">
									<button
										class="doodle-border flex-1 disabled:pointer-events-none {workingNote.priority ===
										'low'
											? 'bg-blue-100 text-blue-800'
											: readOnly
												? 'hidden'
												: 'bg-panel'}"
										disabled={readOnly}
										onclick={() => {
											workingNote.priority = workingNote.priority === 'low' ? null : 'low';
										}}>Low</button
									>
									<button
										class=" doodle-border flex-1 disabled:pointer-events-none {workingNote.priority ===
										'medium'
											? 'bg-amber-100 text-amber-800'
											: readOnly
												? 'hidden'
												: 'bg-panel'}"
										disabled={readOnly}
										onclick={() => {
											workingNote.priority = workingNote.priority === 'medium' ? null : 'medium';
										}}>Medium</button
									>
									<button
										class=" doodle-border flex-1 disabled:pointer-events-none {workingNote.priority ===
										'high'
											? 'bg-red-100 text-red-800'
											: readOnly
												? 'hidden'
												: 'bg-panel'}"
										disabled={readOnly}
										onclick={() => {
											workingNote.priority = workingNote.priority === 'high' ? null : 'high';
										}}>High</button
									>
								</div>
							</div>
						</div>
						<div class="mt-auto flex justify-end gap-3 border-t-2 border-gray-200 pt-2">
							<button
								class="mt-auto ml-auto w-full rounded-2xl bg-red-700 px-5 py-3 font-bold text-white sm:size-fit"
								class:hidden={workingNote.id === ''}
								onclick={async () => await handleDeleteNote()}>Delete</button
							>
						</div>
					</div>
				{/if}
				{#if !isWide.current}
					<div class="mt-auto flex shrink-0 justify-between border-t-2 border-gray-200 pt-4">
						<button
							class="rounded-2xl border-2 border-black bg-panel px-6 py-2 font-bold transition-transform active:translate-y-1"
							type="button"
							onclick={handleCancel}
						>
							Cancel
						</button>
						{#if !readOnly}
							<button
								class="inline-flex items-center justify-center gap-2 rounded-2xl border-2 border-black bg-green-400 px-8 py-2 font-bold shadow-[4px_4px_0px_rgba(0,0,0,1)] transition-all active:translate-x-0.5 active:translate-y-0.5 active:shadow-none"
								type="submit"
								form="title-description-form"
							>
								Save Note
								<ModEnterHint />
							</button>
						{:else}
							<button
								class="rounded-2xl border-2 border-black bg-yellow-400 px-8 py-2 font-bold"
								type="button"
								onclick={() => handleRestore()}
							>
								Restore
							</button>
						{/if}
					</div>
				{/if}
			</div>
		</Dialog.Content>
	</Dialog.Portal>
</Dialog.Root>
