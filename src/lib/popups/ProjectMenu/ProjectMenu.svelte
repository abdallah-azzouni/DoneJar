<script lang="ts">
	import { DropdownMenu } from 'bits-ui';
	import { deleteProject } from '$lib/actions';
	import { projectStore } from '$lib/stores/projects.svelte';
	import {
		closeProjectMenu,
		closeProjectSidebarOnMobile,
		confirmMenu,
		editModeStore,
		openProjectSetting,
		projectMenuStore
	} from '$lib/stores/dialog';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { ROUTES } from '$lib/constants';
	import { notify } from '$lib/stores/notificationStore';

	let data = $derived(projectMenuStore.data);

	async function handleDeleteProject() {
		if (!data?.project?.id) {
			notify({ type: 'error', message: 'No project selected for deletion.' });
			return;
		}
		closeProjectMenu();
		const confirm = await confirmMenu({
			title: 'Delete Project?',
			body: `The "${data.project.name}" project and all of its tasks will be permanently deleted.`,
			actionLabel: 'Delete',
			cancelLabel: 'Cancel',
			actionColor: 'danger'
		});
		if (confirm) {
			const res = await deleteProject(data.project.id);
			if (res.type !== 'error') {
				projectStore.select(null);
				goto(resolve(ROUTES.APP));
			} else {
				notify(res);
			}
		}
	}
</script>

<DropdownMenu.Root
	open={projectMenuStore.isOpen}
	onOpenChange={(open) => {
		if (!open) closeProjectMenu();
	}}
>
	<!-- 1. Portal directly to document body to escape parent stacking contexts -->
	<DropdownMenu.Portal to="body">
		<DropdownMenu.Content
			forceMount
			class="z-9999 text-text-main focus:outline-none"
			style="position: fixed; top: {data?.position.y ?? 0}px; left: {data?.position.x ?? 0}px;"
		>
			{#snippet child({ props, open })}
				{#if open}
					<div
						{...props}
						class="z-9999 flex w-48 flex-col overflow-hidden rounded-xl border-2 border-black bg-panel text-text-main shadow-[4px_4px_0px_rgba(0,0,0,0.15)]"
					>
						<DropdownMenu.Item
							class="w-full cursor-pointer border-b-2 border-black/5 px-4 py-3 text-left font-bold transition-colors outline-none data-highlighted:bg-gray-200"
							onSelect={() => {
								closeProjectSidebarOnMobile();
								closeProjectMenu();
								openProjectSetting(data?.project);
							}}
						>
							Edit Project
						</DropdownMenu.Item>

						<DropdownMenu.Item
							class="w-full cursor-pointer border-b-2 border-black/5 px-4 py-3 text-left font-bold transition-colors outline-none data-highlighted:bg-gray-200"
							onSelect={() => {
								closeProjectSidebarOnMobile();
								closeProjectMenu();
								if (data?.project?.id !== projectStore.current?.id) {
									goto(resolve(ROUTES.PROJECT(data!.project!.id)));
								}

								editModeStore.open(data!.project!.id);
							}}
						>
							Edit Columns
						</DropdownMenu.Item>

						<DropdownMenu.Item
							class="w-full cursor-pointer px-4 py-3 text-left font-bold text-red-600 transition-colors outline-none data-highlighted:bg-red-100 data-highlighted:text-red-700"
							onSelect={async () => {
								closeProjectSidebarOnMobile();
								await handleDeleteProject();
							}}
						>
							Delete Project
						</DropdownMenu.Item>
					</div>
				{/if}
			{/snippet}
		</DropdownMenu.Content>
	</DropdownMenu.Portal>
</DropdownMenu.Root>
