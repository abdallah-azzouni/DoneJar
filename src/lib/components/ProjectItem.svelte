<script lang="ts">
	import kebabMenu from '$lib/assets/elements/kebabMenu.svg';
	import grayBG from '$lib/assets/elements/grayBG.svg';
	import {
		closeProjectSidebarOnMobile,
		openProjectMenu,
		projectMenuStore
	} from '$lib/stores/dialog';
	import { textColorFromHex } from '$lib/UiHelper';
	import type { ProjectDocType } from '$lib/db/schemas';
	import { projectStore } from '$lib/stores/projects.svelte';
	import { resolve } from '$app/paths';
	import { ROUTES } from '$lib/constants';

	let {
		project,
		isDragging = false,
		dropEdge = null
	}: {
		project: ProjectDocType;
		isDragging?: boolean;
		dropEdge?: 'top' | 'bottom' | null;
	} = $props();

	let isMenuOpen = $derived(
		projectMenuStore.data?.project?.id === project.id && projectMenuStore.isOpen
	);
</script>

<div
	class="doodle-border relative {projectStore.current?.id === project.id
		? 'bg-panel'
		: 'is-hidden'} {isMenuOpen ? 'is-menu-open' : ''} {isDragging ? 'opacity-40' : ''} *:z-10"
>
	{#if dropEdge === 'top'}
		<div
			class="pointer-events-none absolute -top-1 left-0 h-1 w-full rounded-full bg-amber-400"
			style="z-index: 30"
		></div>
	{/if}
	{#if dropEdge === 'bottom'}
		<div
			class="pointer-events-none absolute -bottom-1 left-0 h-1 w-full rounded-full bg-amber-400"
			style="z-index: 30"
		></div>
	{/if}
	<a
		class="relative flex cursor-pointer items-center gap-8"
		href={resolve(ROUTES.PROJECT(project.id))}
		tabindex="0"
		draggable="false"
		aria-label={`Select project ${project.name}`}
		onclick={() => closeProjectSidebarOnMobile()}
	>
		<img
			src={grayBG}
			alt=""
			aria-hidden="true"
			draggable="false"
			class="bg pointer-events-none absolute inset-0 -z-10 h-full w-full scale-[1.2] object-cover object-center dark:invert"
		/>

		<!-- Project Avatar -->
		<span
			class="flex size-14 items-center justify-center rounded-full border border-black text-3xl font-bold"
			style="
			background-color: {project.color};
			color: {textColorFromHex(project.color)};
		"
		>
			{(project.name?.[0] ?? '?').toUpperCase()}
		</span>

		<!-- Project Menu -->
		<div class="is-pa-hidden">
			<button
				class="project-actions"
				onclick={(e) => {
					e.preventDefault();
					e.stopPropagation();
					openProjectMenu({
						project: project,
						position: { x: e.clientX, y: e.clientY }
					});
				}}
				aria-label={`Project Menu ${project.name}`}
			>
				<img
					src={kebabMenu}
					alt="Menu"
					draggable="false"
					class="pointer-events-none select-none dark:invert"
				/>
			</button>
		</div>
	</a>
</div>

<style>
	/* Doodle Border */
	.is-hidden:not(:hover):not(.is-menu-open) {
		border-image-source: none !important;
		border-color: transparent !important;
	}

	/* 3 Dot button */
	.is-hidden:not(:hover):not(.is-menu-open) .is-pa-hidden {
		visibility: hidden;
	}

	/* Background Image */
	.is-hidden img.bg {
		display: none;
	}
</style>
