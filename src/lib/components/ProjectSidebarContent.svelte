<script lang="ts">
	import { projectStore } from '$lib/stores/projects.svelte';
	import ProjectItem from './ProjectItem.svelte';
	import { closeProjectSidebarOnMobile, openProjectSetting } from '$lib/stores/dialog';
	import { reorderProject } from '$lib/actions';
	import { notify } from '$lib/stores/notificationStore';
	import {
		draggable,
		dropTargetForElements,
		monitorForElements
	} from '@atlaskit/pragmatic-drag-and-drop/element/adapter';
	import {
		attachClosestEdge,
		extractClosestEdge
	} from '@atlaskit/pragmatic-drag-and-drop-hitbox/closest-edge';

	type DropEdge = 'top' | 'bottom';

	let draggingId = $state<string | null>(null);
	let hoveredDrop = $state<{ id: string; edge: DropEdge } | null>(null);

	let touchDraggingId = $state<string | null>(null);
	let touchDrop = $state<{ id: string; edge: DropEdge } | null>(null);

	const activeDraggingId = $derived(touchDraggingId ?? draggingId);
	const activeDrop = $derived(touchDrop ?? hoveredDrop);

	async function handleDrop(sourceId: string, targetId: string, edge: DropEdge) {
		const result = await reorderProject(sourceId, targetId, edge);
		if (result.type === 'error') notify(result);
	}

	function setHoveredDrop(projectId: string, data: Record<string | symbol, unknown>) {
		const edge = extractClosestEdge(data);
		if (edge === 'top' || edge === 'bottom') {
			hoveredDrop = { id: projectId, edge };
		}
	}

	$effect(() => {
		return monitorForElements({
			onDrop({ source, location }) {
				draggingId = null;
				hoveredDrop = null;

				if (source.data.type !== 'project') return;
				const destination = location.current.dropTargets[0];
				if (!destination || destination.data.type !== 'project') return;

				const sourceId = source.data.projectId;
				const targetId = destination.data.projectId;
				if (typeof sourceId !== 'string' || typeof targetId !== 'string') return;

				const edge: DropEdge = extractClosestEdge(destination.data) === 'bottom' ? 'bottom' : 'top';
				void handleDrop(sourceId, targetId, edge);
			}
		});
	});

	function projectDnd(node: HTMLElement, projectId: string) {
		const cleanupDrag = draggable({
			element: node,
			getInitialData: () => ({ type: 'project', projectId }),
			onDragStart: () => {
				draggingId = projectId;
			},
			onDrop: () => {
				draggingId = null;
			}
		});

		const cleanupDrop = dropTargetForElements({
			element: node,
			getData: ({ input, element }) =>
				attachClosestEdge(
					{ type: 'project', projectId },
					{ element, input, allowedEdges: ['top', 'bottom'] }
				),
			onDragEnter: ({ self }) => setHoveredDrop(projectId, self.data),
			onDrag: ({ self }) => setHoveredDrop(projectId, self.data),
			onDragLeave: () => {
				if (hoveredDrop?.id === projectId) hoveredDrop = null;
			},
			onDrop: () => {
				if (hoveredDrop?.id === projectId) hoveredDrop = null;
			}
		});

		return {
			destroy() {
				cleanupDrag();
				cleanupDrop();
			}
		};
	}

	// Pragmatic drag and drop's element adapter relies on native HTML5 drag events,
	// which touch browsers do not fire. Handle touch dragging directly while
	// routing the drop through the same reorder action.
	function touchProjectDrag(node: HTMLElement, projectId: string) {
		let holdTimer: ReturnType<typeof setTimeout> | null = null;
		let active = false;
		let startX = 0;
		let startY = 0;
		let suppressClick = false;

		function clearHoldTimer() {
			if (holdTimer) {
				clearTimeout(holdTimer);
				holdTimer = null;
			}
		}

		function resetDrag() {
			clearHoldTimer();
			active = false;
			touchDraggingId = null;
			touchDrop = null;
		}

		function onTouchStart(e: TouchEvent) {
			if (e.touches.length !== 1) return;
			if (e.target instanceof Element && e.target.closest('button')) return;

			const touch = e.touches[0];
			startX = touch.clientX;
			startY = touch.clientY;
			clearHoldTimer();
			holdTimer = setTimeout(() => {
				holdTimer = null;
				active = true;
				touchDraggingId = projectId;
			}, 250);
		}

		function onTouchMove(e: TouchEvent) {
			const touch = e.touches[0];
			if (!touch) return;

			if (!active) {
				if (Math.hypot(touch.clientX - startX, touch.clientY - startY) > 10) {
					clearHoldTimer();
				}
				return;
			}

			e.preventDefault();

			const targetEl = document
				.elementFromPoint(touch.clientX, touch.clientY)
				?.closest<HTMLElement>('[data-project-id]');
			const targetId = targetEl?.dataset.projectId;

			if (!targetEl || !targetId || targetId === projectId) {
				touchDrop = null;
				return;
			}

			const rect = targetEl.getBoundingClientRect();
			const edge: DropEdge = touch.clientY < rect.top + rect.height / 2 ? 'top' : 'bottom';
			touchDrop = { id: targetId, edge };
		}

		function finishTouch(e: TouchEvent, cancelled: boolean) {
			const wasActive = active;
			const drop = touchDrop;

			if (wasActive) {
				suppressClick = true;
				setTimeout(() => {
					suppressClick = false;
				}, 400);
				if (e.cancelable) e.preventDefault();
			}

			resetDrag();

			if (wasActive && !cancelled && drop) {
				void handleDrop(projectId, drop.id, drop.edge);
			}
		}

		function onTouchEnd(e: TouchEvent) {
			finishTouch(e, false);
		}

		function onTouchCancel(e: TouchEvent) {
			finishTouch(e, true);
		}

		function onClickCapture(e: MouseEvent) {
			if (!suppressClick) return;
			e.preventDefault();
			e.stopPropagation();
			suppressClick = false;
		}

		function onContextMenu(e: Event) {
			if (active) e.preventDefault();
		}

		node.addEventListener('touchstart', onTouchStart, { passive: true });
		node.addEventListener('touchmove', onTouchMove, { passive: false });
		node.addEventListener('touchend', onTouchEnd, { passive: false });
		node.addEventListener('touchcancel', onTouchCancel, { passive: false });
		node.addEventListener('click', onClickCapture, true);
		node.addEventListener('contextmenu', onContextMenu);

		return {
			destroy() {
				resetDrag();
				node.removeEventListener('touchstart', onTouchStart);
				node.removeEventListener('touchmove', onTouchMove);
				node.removeEventListener('touchend', onTouchEnd);
				node.removeEventListener('touchcancel', onTouchCancel);
				node.removeEventListener('click', onClickCapture, true);
				node.removeEventListener('contextmenu', onContextMenu);
			}
		};
	}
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
			<div
				class="relative w-full select-none"
				data-project-id={project.id}
				use:projectDnd={project.id}
				use:touchProjectDrag={project.id}
			>
				<ProjectItem
					{project}
					isDragging={activeDraggingId === project.id}
					dropEdge={activeDrop?.id === project.id ? activeDrop.edge : null}
				/>
			</div>
		{/each}
	</div>
</div>
