<script lang="ts">
	import { createProject, editProject } from '$lib/actions';
	import { textColorFromHex } from '$lib/UiHelper';
	import { Dialog } from 'bits-ui';
	import ModEnterHint from '$lib/components/ModEnterHint.svelte';
	import { focusNextFocusable, isModEnter } from '$lib/keyboard';
	import { notify } from '$lib/stores/notificationStore';
	import { type ProjectDocType } from '$lib/db/schemas';
	import {
		MAX_PROJECT_NAME_LENGTH,
		DEFAULT_PROJECT_COLOR,
		DEFAULT_MENU_COLORS
	} from '$lib/constants';
	import { projectSettingStore, closeProjectSetting } from '$lib/stores/dialog';
	import { projectStore } from '$lib/stores/projects.svelte';
	import { MediaQuery } from 'svelte/reactivity';

	const isWide = new MediaQuery('(min-width: 640px)');

	let project = $derived(projectSettingStore.data);
	let isOpen = $derived(projectSettingStore.isOpen);

	let newProject = $state({} as ProjectDocType);
	let projectFormEl = $state<HTMLFormElement>();

	$effect(() => {
		if (isOpen) {
			newProject = project
				? { ...project }
				: {
						id: '',
						userId: null,
						name: '',
						color: DEFAULT_PROJECT_COLOR,
						maxCapacity: 100,
						position: projectStore.projects.length + 1,
						createdAt: '',
						updatedAt: ''
					};
		}
	});

	function leaveFieldOnEnter(e: KeyboardEvent) {
		if (e.key !== 'Enter' || e.isComposing) return;
		e.preventDefault();
		const input = e.currentTarget as HTMLElement;
		focusNextFocusable(input, input.closest('form') ?? document);
	}

	async function handleSubmit(e: Event) {
		e.preventDefault();
		let pass = true;

		newProject.maxCapacity = Number(newProject.maxCapacity);

		if (newProject.id === '') {
			const result = await createProject(
				newProject.name,
				newProject.color,
				newProject.maxCapacity,
				newProject.position
			);
			notify(result);
			pass &&= result.type === 'success';
		} else {
			const result = await editProject(newProject);
			notify(result);
			pass &&= result.type === 'success';
		}

		if (pass) {
			closeProjectSetting();
		}
	}

	$effect(() => {
		if (!isOpen) return;

		const handleKeydown = (e: KeyboardEvent) => {
			if (!isModEnter(e) || e.isComposing || e.repeat) return;
			e.preventDefault();
			e.stopPropagation();
			projectFormEl?.requestSubmit();
		};

		window.addEventListener('keydown', handleKeydown, true);
		return () => window.removeEventListener('keydown', handleKeydown, true);
	});
</script>

<Dialog.Root
	open={isOpen}
	onOpenChange={(o) => {
		if (!o) closeProjectSetting();
	}}
>
	<Dialog.Portal to="body">
		<Dialog.Overlay class="fixed inset-0 z-9998 bg-black/50 backdrop-blur-[1px]" />
		<Dialog.Content
			interactOutsideBehavior="ignore"
			onOpenAutoFocus={(e) => {
				if (!isWide.current) e.preventDefault();
			}}
			class="fixed top-[7.5vh] left-1/2 z-9998 mx-auto h-[85vh] max-w-[90vw] -translate-x-1/2 overflow-hidden rounded-xl border-2 border-black p-6 shadow-[6px_6px_0px_rgba(0,0,0,0.15)]"
		>
			<form
				bind:this={projectFormEl}
				onsubmit={handleSubmit}
				class="flex h-full min-h-0 flex-col text-text-main"
			>
				<h1 class="text-center font-main text-3xl font-bold tracking-wide uppercase">
					{#if newProject.id === ''}Create Project{:else}Edit Project{/if}
				</h1>
				<div class="flex-1 overflow-y-auto p-4">
					<div class="flex min-h-0 flex-1 flex-col gap-6 pr-2">
						<!-- Name Input -->
						<div>
							<input
								type="text"
								bind:value={newProject.name}
								class="w-full rounded-xl border-2 border-black bg-panel px-4 py-3 text-lg font-bold placeholder-gray-400 shadow-[2px_2px_0px_rgba(0,0,0,1)] transition-all focus:ring-2 focus:ring-amber-200 focus:outline-none"
								required
								placeholder="Project Name..."
								maxlength={MAX_PROJECT_NAME_LENGTH}
								onkeydown={leaveFieldOnEnter}
							/>
						</div>

						<!-- Project Color (Imported from Note Component) -->
						<div>
							<span class="mb-2 block font-main text-xl font-bold">Project Color</span>
							<div class="flex flex-wrap gap-2">
								{#each DEFAULT_MENU_COLORS as paletteColor (paletteColor)}
									<button
										type="button"
										class="size-10 rounded-xl border-2 border-black shadow-[2px_2px_0px_rgba(0,0,0,1)] transition-transform hover:-translate-y-0.5"
										style:background-color={paletteColor}
										class:border-4={newProject.color === paletteColor}
										onclick={() => (newProject.color = paletteColor)}
										title="Select color {paletteColor}"
									>
									</button>
								{/each}

								<label
									class="relative flex size-10 transform cursor-pointer items-center justify-center rounded-full border-2 border-black shadow-[2px_2px_0px_rgba(0,0,0,1)] transition-transform hover:-translate-y-0.5"
									style:background-color={newProject.color}
									class:border-4={!DEFAULT_MENU_COLORS.includes(newProject.color)}
								>
									<span class="text-xl font-bold" style:color={textColorFromHex(newProject.color)}
										>+</span
									>
									<input
										type="color"
										bind:value={newProject.color}
										class="absolute inset-0 cursor-pointer opacity-0"
									/>
								</label>
							</div>
						</div>

						<!-- Max Capacity (Range + Number Input) -->
						<div>
							<div class="mb-2 flex items-center gap-3">
								<span class="font-main text-xl font-bold">Max Capacity</span>
								<input
									type="number"
									bind:value={newProject.maxCapacity}
									class="w-20 rounded-lg border-2 border-black bg-panel px-2 py-1 text-center font-bold shadow-[1px_1px_0px_rgba(0,0,0,1)] focus:ring-2 focus:ring-amber-200 focus:outline-none"
									min="1"
									max="500"
									required
									onkeydown={leaveFieldOnEnter}
								/>
								<span class="ml-auto font-main text-sm text-gray-500"
									>Items auto-resize to fit in the jar</span
								>
							</div>
							<input
								type="range"
								bind:value={newProject.maxCapacity}
								class="mt-2 h-2 w-full cursor-pointer appearance-none rounded-lg bg-gray-200 accent-amber-400"
								min="1"
								max="500"
							/>
						</div>
					</div>
				</div>
				<!-- Action Buttons -->
				<div class="shrink-0 border-t-2 border-black/20 px-4 pt-3">
					<div class="flex justify-end gap-4">
						<button
							class="rounded-xl border-2 border-black bg-white px-6 py-2.5 font-bold text-black shadow-[2px_2px_0px_rgba(0,0,0,1)] transition-transform hover:-translate-y-0.5"
							type="button"
							onclick={() => closeProjectSetting()}
						>
							Cancel
						</button>
						<button
							type="submit"
							class="inline-flex items-center justify-center gap-2 rounded-xl border-2 border-black bg-[#00E571] px-6 py-2.5 font-bold text-black shadow-[2px_2px_0px_rgba(0,0,0,1)] transition-transform hover:-translate-y-0.5"
						>
							{#if newProject.id === ''}Create{:else}Save Changes{/if}
							<ModEnterHint />
						</button>
					</div>
				</div>
			</form>
		</Dialog.Content>
	</Dialog.Portal>
</Dialog.Root>
