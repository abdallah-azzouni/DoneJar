<script lang="ts">
	import { projectStore } from '$lib/stores/projects.svelte';
	import ProjectItem from './ProjectItem.svelte';
	import { closeProjectSidebarOnMobile, openProjectSetting } from '$lib/stores/dialog';
</script>

<div class="flex max-h-full flex-col items-center gap-2 text-sm">
	<div>
		<button
			class="doodle-border relative bg-[repeating-linear-gradient(45deg,#05df72_0,#05df72_2px,transparent_0,transparent_50%)] bg-size-[10px_10px] bg-fixed dark:bg-[repeating-linear-gradient(45deg,#1a7a45_0,#1a7a45_2px,transparent_0,transparent_50%)]"
			onclick={() => {
				closeProjectSidebarOnMobile();
				openProjectSetting();
			}}
		>
			<span class="font-main text-xl font-bold text-text-main">Create ➕</span>
		</button>
	</div>
	<div class="w-full border-t-2 border-dashed border-gray-500"></div>
	<div class="overflow-x-clip overflow-y-auto">
		{#each projectStore.projects as project (project.id)}
			<ProjectItem {project} />
		{/each}
	</div>
</div>
