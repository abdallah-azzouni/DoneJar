<script lang="ts">
	import { createNote, editNote, moveNote, saveNoteAttachments, deleteNote } from '$lib/actions';
	import { attachmentRepository, columnRepository } from '$lib/db/dal';
	import { Dialog } from 'bits-ui';
	import DatePicker from './DatePicker.svelte';
	import QEditor from '$lib/components/QEditor.svelte';
	import { formatDueDate, isDueDatePast } from '$lib/UiHelper';
	import { now } from '$lib/stores/timer';
	import { notify } from '$lib/stores/notificationStore';
	import { emptyNote, failure, type ActionResult } from '$lib/types';
	import type { NoteDocType, AttachmentDocType } from '$lib/db/schemas/index';
	import { MAX_NOTE_TITLE_LENGTH, DEFAULT_NOTE_COLOR, DEFAULT_MENU_COLORS } from '$lib/constants';
	import { confirmMenu, noteMenu } from '$lib/stores/dialog';
	import { projectStore } from '$lib/stores/projects.svelte';
	import { untrack } from 'svelte';
	import { nanoid } from 'nanoid';
	import { onMount, onDestroy } from 'svelte';
	import { textColorFromHex } from '$lib/UiHelper';
	import { SvelteMap, MediaQuery } from 'svelte/reactivity';
	import { MAX_NOTE_ATTACHMENTS_SIZE } from '$lib/constants';
	import { subscriptionStore } from '$lib/stores/subscription.svelte';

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

	// ─── Handlers ────────────────────────────────────
	async function handleSubmit() {
		let col = workingNote.columnId ? await columnRepository.get(workingNote.columnId) : undefined;
		if (workingNote.columnId === '' || col?.projectId !== noteProjectId) {
			col = await columnRepository.findInboxColumn(noteProjectId);
			workingNote.columnId = col?.id || '';
		}

		if (original_description != workingNote.description) {
			workingNote.description_updatedAt = new Date().toISOString();
		}

		const plain = $state.snapshot(workingNote) as unknown as NoteDocType; // snapshot to unwarp any proxies made by $state

		const plainAttachments = $state.snapshot(attachments) as unknown as AttachmentDocType[]; // snapshot to unwarp any proxies made by $state
		const newAttachments = plainAttachments.filter((a) => !a.createdAt); // only save new attachments.

		let result: ActionResult;
		if (workingNote.id === '') {
			result = await createNote(plain, {
				attachments: newAttachments,
				deletedIds: deletedAttachmentIds,
				blobs
			});
		} else {
			result = await editNote(plain);

			const attachmentResults = await saveNoteAttachments(
				workingNote.id,
				newAttachments,
				deletedAttachmentIds,
				blobs
			);
			if (attachmentResults.type === 'error') {
				notify(attachmentResults);
				return;
			}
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

	let attachments = $state([] as AttachmentDocType[]);
	let blobs = $state(new Map<string, Blob>());
	const deletedAttachmentIds = [] as string[];

	let noteProjectId: string = $state('');
	onMount(async () => {
		original_description = workingNote.description || '';

		const items = await attachmentRepository.getManyByNoteId(workingNote.id);

		// load attachments in cache
		for (const item of items) {
			if (!item.doc) continue; // skip if doc is missing for some reason
			attachments.push(item.doc);

			if (item.blob) {
				blobs.set(item.doc.id, item.blob);
				blobUrlCache.set(item.doc.id, URL.createObjectURL(item.blob));
			} // if no local blob, getPreviewUrl will fallback to the server URL.
		}

		noteProjectId = projectStore.current?.id || '';
	});

	let fileInput: HTMLInputElement;

	// ─── Attachments ─────────────────────────────────
	function handleAddAttachment() {
		fileInput.click();
	}

	function handlePinAttachment(attachmentId: string) {
		const target = attachments.find((a) => a.id === attachmentId);
		if (!target) return;

		const toggled = { ...target, pinned: !target.pinned };
		const rest = attachments.filter((a) => a.id !== attachmentId);

		if (toggled.pinned) {
			attachments = [toggled, ...rest];
		} else {
			attachments = [...rest, toggled];
		}
	}

	function getTotalAttachmentsSize() {
		return attachments.reduce((sum, a) => sum + a.size, 0);
	}

	function handleFileSelected(event: Event) {
		const files = (event.target as HTMLInputElement).files;
		if (!files) return;

		for (const file of files) {
			if (getTotalAttachmentsSize() + file.size > MAX_NOTE_ATTACHMENTS_SIZE) {
				notify(
					failure(
						`Adding ${file.name} would exceed the ${MAX_NOTE_ATTACHMENTS_SIZE / (1024 * 1024)}MB total limit`
					)
				);
				break;
			}

			const id = nanoid();
			const newAttachment: AttachmentDocType = {
				id: id,
				userId: null,
				noteId: workingNote.id,
				filename: file.name,
				mimeType: file.type,
				size: file.size,
				url: null,
				createdAt: '',
				updatedAt: '',
				pinned: false
			};

			blobs.set(id, file);
			addAttachment(newAttachment);
		}

		// Reset so the same files can be re-selected if needed
		(event.target as HTMLInputElement).value = '';
	}

	const blobUrlCache = new SvelteMap<string, string>();

	function addAttachment(attachment: AttachmentDocType) {
		const blob = blobs.get(attachment.id);
		if (!blob) {
			notify(
				failure(`Attachment ${attachment.filename} is missing its file data and cannot be added.`)
			);
			return;
		}
		if (blob && !blobUrlCache.has(attachment.id)) {
			blobUrlCache.set(attachment.id, URL.createObjectURL(blob));
		}
		attachments = [...attachments, attachment];
	}

	function getPreviewUrl(attachment: AttachmentDocType): string | null {
		return blobUrlCache.get(attachment.id) ?? attachment.url;
	}

	function handleDeleteAttachment(attachmentId: string) {
		const url = blobUrlCache.get(attachmentId);
		if (url) {
			URL.revokeObjectURL(url); // Clean up blob URL
			blobUrlCache.delete(attachmentId);
		}
		deletedAttachmentIds.push(attachmentId); // track attachments to delete
		attachments = attachments.filter((a) => a.id !== attachmentId); // Update local state to remove the attachment
	}

	onDestroy(() => {
		// Clean up any remaining blob URLs when the component is destroyed
		for (const url of blobUrlCache.values()) {
			URL.revokeObjectURL(url);
		}
		blobUrlCache.clear();
	});

	function formatSize(bytes: number): string {
		if (bytes === 0) return '0 MB';
		const mb = bytes / (1024 * 1024);
		// Use .toFixed(1) for "1.5 MB" or .toFixed(2) for "1.45 MB"
		return mb < 0.1 ? '< 0.1 MB' : `${mb.toFixed(1)} MB`;
	}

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
</script>

{#snippet attachmentsSection()}
	<div class="mt-2 flex min-h-0 flex-1 flex-col sm:mt-4">
		<!-- Header Divider -->
		<div class="flex w-full items-center gap-3 opacity-60">
			<div class="flex-1 border-t-2 border-dashed border-gray-400"></div>
			<span class="text-xs font-bold tracking-widest text-gray-500 uppercase"
				>Attachments {subscriptionStore.isPro ? '' : '(Pro)'}</span
			>
			<!-- The "Add" Action -->
			<input
				bind:this={fileInput}
				type="file"
				multiple
				class="hidden"
				onchange={handleFileSelected}
			/>
			<button
				type="button"
				title="Add file or image"
				class="flex size-7 {readOnly
					? 'hidden'
					: ''} items-center justify-center rounded-full border-2 border-black bg-amber-400 text-xl font-bold shadow-[2px_2px_0px_rgba(0,0,0,1)] transition-all hover:bg-amber-300 active:translate-y-px active:shadow-none"
				onclick={() => {
					if (subscriptionStore.isPro) {
						handleAddAttachment();
					} else {
						confirmMenu({
							title: 'Coming Soon',
							body: 'Adding attachments is a Pro feature. Pro plans are coming soon!',
							actionLabel: 'Got it',
							actionColor: 'primary'
						});
					}
				}}
			>
				+
			</button>
			<div class="flex-1 border-t-2 border-dashed border-gray-400"></div>
		</div>

		{#if subscriptionStore.isPro}
			<div class=" gap-2 py-4 pr-2">
				<!-- BIG PREVIEW: Image/Screenshot -->
				<div class="flex w-full flex-wrap gap-3">
					{#each attachments.filter( (a) => a.mimeType.startsWith('image/') ) as attachment (attachment.id)}
						<div class="group relative mt-2 self-start">
							<!-- Washi Tape Effect -->
							<div
								class="absolute -top-3 left-1/2 z-10 h-6 w-16 -translate-x-1/2 rotate-2 border border-blue-300 bg-blue-200/50 opacity-80 shadow-sm"
							></div>

							<div
								class="doodle-border flex w-64 flex-col overflow-hidden bg-white p-2 transition-transform hover:rotate-1"
							>
								<div class="aspect-video w-full overflow-hidden border border-gray-200 bg-gray-100">
									<img
										src={getPreviewUrl(attachment)}
										alt="Preview"
										class="h-full w-full object-contain"
									/>
									<!-- File Size Badge -->
									<span
										class="text-xxs absolute top-1 right-1 rounded bg-black/70 px-1 py-0.5 font-bold text-white"
									>
										{formatSize(attachment.size)}
									</span>
								</div>
								<div class="mt-2 flex items-center justify-between">
									<span class="truncate text-xs font-bold italic">{attachment.filename}</span>
									<div class="flex gap-1">
										<button
											type="button"
											onclick={(e) => {
												e.stopPropagation();
												handlePinAttachment(attachment.id);
											}}
											class="size-6 rounded border border-black {attachment.pinned
												? 'bg-amber-400'
												: 'bg-white'} text-xs hover:bg-amber-200">📌</button
										>
										<button
											type="button"
											class="size-6 rounded border border-black bg-white text-xs hover:bg-red-200"
											onclick={(e) => {
												e.stopPropagation();
												handleDeleteAttachment(attachment.id);
											}}>x</button
										>
									</div>
								</div>
							</div>
						</div>
					{:else}
						<span class="text-center text-sm italic text-gray-400">No image attachments...</span>
					{/each}
				</div>
				<div class="mt-4 border-t-2 border-dashed border-gray-300 pt-4">
					<!-- LIST ROW: Standard File -->
					{#each attachments.filter((a) => !a.mimeType.startsWith('image/')) as attachment (attachment.id)}
						<div class="doodle-border flex items-center gap-3 bg-white p-2 hover:bg-gray-50">
							<span class="text-2xl">📄</span>
							<div class="flex flex-1 flex-col">
								<span class="text-sm leading-tight font-bold">{attachment.filename}</span>
								<span class="text-xxs font-black text-gray-500 uppercase"
									>{formatSize(attachment.size)}</span
								>
							</div>
							<button
								type="button"
								class="size-8 rounded-full border border-black {attachment.pinned
									? 'bg-amber-400'
									: 'bg-white'} hover:bg-amber-200"
								onclick={(e) => {
									e.stopPropagation();
									handlePinAttachment(attachment.id);
								}}
								title="Pin attachment">📌</button
							>
							<button
								type="button"
								class="size-8 rounded-full border border-black bg-white hover:bg-red-200"
								onclick={(e) => {
									e.stopPropagation(); // Prevent triggering parent click events
									handleDeleteAttachment(attachment.id);
								}}
								title="Delete">x</button
							>
						</div>
					{:else}
						<span class="text-center text-sm italic text-gray-400">No file attachments...</span>
					{/each}
				</div>
			</div>
		{/if}
	</div>
{/snippet}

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
					class="flex max-h-[48%] min-h-[36%] w-full flex-col space-y-2 pr-2 sm:max-h-full sm:min-h-full"
					onsubmit={handleSubmit}
				>
					<input
						type="text"
						class="doodle-border w-full bg-panel text-2xl font-bold outline-none disabled:pointer-events-none"
						placeholder="Note title..."
						maxlength={MAX_NOTE_TITLE_LENGTH}
						bind:value={workingNote.title}
						required
						disabled={readOnly}
					/>
					<hr class=" border border-gray-500" />

					<div class="overflow-y-auto">
						<QEditor bind:description={workingNote.description} isReadOnly={readOnly} />
						{#if isWide.current}
							{@render attachmentsSection()}
						{/if}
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
									class="rounded-2xl border-2 border-black bg-green-400 px-8 py-2 font-bold shadow-[4px_4px_0px_rgba(0,0,0,1)] transition-all active:translate-x-0.5 active:translate-y-0.5 active:shadow-none"
									type="submit"
									form="title-description-form"
								>
									Save Note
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
				<div
					class="flex w-full flex-col gap-1 overflow-y-auto border-gray-500 pl-4 font-patrick-hand text-xl sm:w-5/6 sm:overflow-hidden sm:border-l-2 md:w-2/3 lg:w-1/2 xl:w-2/5 2xl:w-1/3"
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
							<div class="flex w-full items-center gap-2 font-patrick-hand text-2xl">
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
						<div>
							{#if !isWide.current}
								{@render attachmentsSection()}
							{/if}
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
				{#if !isWide.current}
					<div class="mt-auto flex justify-between border-t-2 border-gray-200 pt-4">
						<button
							class="rounded-2xl border-2 border-black bg-panel px-6 py-2 font-bold transition-transform active:translate-y-1"
							type="button"
							onclick={handleCancel}
						>
							Cancel
						</button>
						{#if !readOnly}
							<button
								class="rounded-2xl border-2 border-black bg-green-400 px-8 py-2 font-bold shadow-[4px_4px_0px_rgba(0,0,0,1)] transition-all active:translate-x-0.5 active:translate-y-0.5 active:shadow-none"
								type="submit"
								form="title-description-form"
							>
								Save Note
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
