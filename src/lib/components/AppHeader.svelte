<script lang="ts">
	import menu from '$lib/assets/icons/menu.svg';
	import sidebarRight from '$lib/assets/icons/sidebar-right-svgrepo-com.svg';
	import sidebarLeft from '$lib/assets/icons/sidebar-left-svgrepo-com.svg';
	import { projectStore } from '$lib/stores/projects.svelte';
	import { sideMenuStore } from '$lib/stores/dialog';
	import { projectSideBarStore } from '$lib/stores/dialog';
	import SideMenu from '$lib/popups/sideMenu/sideMenu.svelte';

	import { searchQuery } from '$lib/stores/search';

	let searchOpen = $state(false);
	function toggleSearch() {
		searchOpen = !searchOpen;
		if (!searchOpen) {
			searchQuery.set('');
		}
	}

	function focus(node: HTMLElement) {
		node.focus();
	}
</script>

<SideMenu />

<header class="doodle-border relative bg-panel px-4">
	<span
		class="text-xxs absolute -top-3 -left-3 rounded-full border border-black bg-sky-100 px-2 py-0.5 font-extrabold tracking-widest text-sky-900 uppercase shadow-[1.5px_1.5px_0px_0px_rgba(0,0,0,1)] select-none"
	>
		BETA
	</span>
	<div class="flex h-16 items-center justify-between text-text-main">
		<div class="flex items-center gap-4 {searchOpen ? 'hidden sm:flex' : ''}">
			<button
				onclick={() => {
					projectSideBarStore.toggle();
				}}
				aria-label={projectSideBarStore.isOpen ? 'Close project sidebar' : 'Open project sidebar'}
			>
				{#if projectSideBarStore.isOpen}
					<img
						src={sidebarLeft}
						alt="sidebarLeft"
						class="pointer-events-none size-10 select-none dark:invert"
					/>{:else}
					<img
						src={sidebarRight}
						alt="sidebarRight"
						class="pointer-events-none size-10 select-none dark:invert"
					/>
				{/if}
			</button>
			{#if projectStore.current}
				<h1 class="line-clamp-1 w-[25vw] text-3xl font-bold" style="overflow-wrap: break-word;">
					{projectStore.current.name}
				</h1>
			{:else}
				<div
					class="flex size-14 items-center justify-center rounded-full border border-dashed border-gray-300"
				></div>
				<h1 class="font-main text-3xl font-bold text-gray-400">No project selected</h1>
			{/if}
		</div>
		<div class="flex min-w-0 flex-1 items-center justify-end">
			<button
				class="shrink-0 rounded-xl border border-border-main {searchOpen
					? 'bg-gray-200'
					: 'bg-panel'} p-3 backdrop-blur-md"
				onclick={() => toggleSearch()}
			>
				<span>🔍</span>
			</button>

			{#if searchOpen}
				<div class="ml-1 min-w-0 flex-1 sm:flex-none">
					<input
						onkeydown={(e) => {
							if (e.key === 'Escape') toggleSearch();
						}}
						use:focus
						type="text"
						class="w-full rounded-xl border border-border-main bg-white/20 p-3 backdrop-blur-md focus:ring-0 focus:outline-none sm:w-[clamp(16rem,40vw,26rem)]"
						placeholder="Search or filter: color:red, priority:high"
						bind:value={$searchQuery}
					/>
				</div>
			{/if}

			<button
				class="ml-3 size-12 shrink-0 rounded-full border border-border-main bg-transparent p-2 hover:bg-gray-100"
				onclick={() => sideMenuStore.open()}
			>
				<img src={menu} alt="menu" class="pointer-events-none size-full select-none dark:invert" />
			</button>
		</div>
	</div>
</header>
