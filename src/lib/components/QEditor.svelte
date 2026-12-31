<script lang="ts">
	import type QuillType from 'quill';
	import { onMount } from 'svelte';
	import { notify } from '$lib/stores/notificationStore';
	import Quill from 'quill';
	import 'quill/dist/quill.snow.css';

	let editor: HTMLElement;
	let {
		description = $bindable(),
		isReadOnly
	}: { description: string | null; isReadOnly: boolean | undefined } = $props();

	let toolbarOptions = [
		[{ align: [] }, 'bold', 'italic', 'underline', 'strike'],
		[{ header: 1 }, { header: 2 }],
		[{ list: 'ordered' }, { list: 'bullet' }, { list: 'check' }],
		['blockquote', 'code', 'link'],
		['video', 'clean']
	];

	let quillInstance: QuillType | undefined;

	// Lets the note title hand focus straight to the end of the description body.
	export function focusContent() {
		if (!quillInstance) return;
		const end = Math.max(0, quillInstance.getLength() - 1);
		quillInstance.setSelection(end, 0);
		quillInstance.scrollSelectionIntoView();
	}

	onMount(() => {
		if (!editor) return;

		var formats = [
			'background',
			'bold',
			'color',
			'font',
			'code',
			'italic',
			'link',
			'size',
			'strike',
			'script',
			'underline',
			'blockquote',
			'header',
			'indent',
			'list',
			'align',
			'direction',
			'code-block',
			'formula',
			'video'
			// 'image' excluded intentionally
		];
		const quill: QuillType = new Quill(editor, {
			readOnly: isReadOnly,
			modules: {
				toolbar: isReadOnly ? [] : toolbarOptions
			},
			theme: 'snow',
			placeholder: isReadOnly ? 'No text' : 'Write something...',
			formats: formats
		});
		quillInstance = quill;

		// Keep the formatting toolbar out of the Tab order so Tab goes from the
		// note title straight into the description body. The toolbar stays usable
		// with the pointer and through Quill's own shortcuts (e.g. Ctrl+B).
		const toolbar = editor.parentElement?.querySelector('.ql-toolbar');
		toolbar?.querySelectorAll<HTMLElement>('button, select, input, [tabindex]').forEach((el) => {
			el.setAttribute('tabindex', '-1');
		});

		if (!isReadOnly) {
			quill.root.tabIndex = 0;
		}

		// Notify when image insertion is blocked
		const notifyBlocked = () => {
			notify({ type: 'error', message: 'Images not supported' });
		};

		// 1. Detect images via Paste
		quill.root.addEventListener('paste', (e: ClipboardEvent) => {
			const hasImage = Array.from(e.clipboardData?.items || []).some((item) =>
				item.type.includes('image')
			);

			if (hasImage) notifyBlocked();
		});

		// 2. Detect images via Drag & Drop
		quill.root.addEventListener('drop', (e: DragEvent) => {
			const hasImage = Array.from(e.dataTransfer?.files || []).some((file) =>
				file.type.includes('image')
			);

			if (hasImage) notifyBlocked();
		});

		quill.setContents(description ? JSON.parse(description) : { ops: [] });
		description = JSON.stringify(quill.getContents());

		quill.on('text-change', () => {
			description = JSON.stringify(quill.getContents());
		});
	});
</script>

<div
	class="editor-wrapper doodle-border h-full max-h-full w-full overflow-hidden bg-panel text-text-main"
>
	<div bind:this={editor}></div>
</div>

<style>
	.editor-wrapper {
		display: flex;
		flex-direction: column;
		min-height: 0;
	}

	.editor-wrapper :global(.ql-toolbar.ql-snow) {
		border: none;
		border-bottom: 1px solid #ccc;
		flex-shrink: 0; /* Prevents the toolbar from disappearing/squishing */
		display: flex;
		flex-wrap: nowrap;
		align-items: center;
		overflow-x: auto;
		overflow-y: hidden;
		scrollbar-width: none;
		-webkit-overflow-scrolling: touch;
	}

	.editor-wrapper :global(.ql-toolbar.ql-snow::-webkit-scrollbar) {
		display: none;
	}

	/* Fallback: when a dropdown picker opens, stop clipping so its menu is visible. */
	.editor-wrapper :global(.ql-toolbar.ql-snow:has(.ql-picker.ql-expanded)) {
		overflow: visible;
	}

	.editor-wrapper :global(.ql-toolbar.ql-snow .ql-formats) {
		display: inline-flex;
		align-items: center;
		flex-shrink: 0;
	}

	.editor-wrapper :global(.ql-toolbar.ql-snow button),
	.editor-wrapper :global(.ql-toolbar.ql-snow .ql-picker) {
		flex-shrink: 0;
	}

	.editor-wrapper :global(.ql-container.ql-snow) {
		border: none;
		flex-grow: 1; /* Tells the container to take up all remaining space */
		display: flex;
		flex-direction: column;
		min-height: 0;
		overflow: hidden;
	}

	.editor-wrapper :global(.ql-editor) {
		flex-grow: 1; /* Tells the typing area to fill the container */
		overflow-y: auto;
		font-size: large;
		word-break: break-word;
		padding: 1rem;
	}
</style>
