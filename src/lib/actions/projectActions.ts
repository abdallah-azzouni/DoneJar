import { nanoid } from 'nanoid';
import type { ActionResult } from '$lib/types';
import { emptyColumn, type NewColumnDocType } from '$lib/types';
import { failure, success } from '$lib/types';
import { goto } from '$app/navigation';
import { ROUTES } from '$lib/constants';
import { resolve } from '$app/paths';
import { projectRepository, projectService, type NewProjectDocType } from '$lib/db/dal';
import { projectStore } from '$lib/stores/projects.svelte';

/**
 * Creates a new project and adds it to the projects store.
 * @param name the project name
 * @param type the project type, determines the initial column structure
 * @param color hex color string
 * @param customColumns only required if type is 'custom'; ignored otherwise
 * @returns ActionResult indicating success or failure and an accompanying message
 */
export async function createProject(
	name: string,
	color: string,
	maxCapacity: number,
	position = projectStore.projects.length + 1
): Promise<ActionResult> {
	const projectId = nanoid();

	const newColumns: NewColumnDocType[] = [
		emptyColumn({ id: nanoid(), projectId, name: 'TODO', position: 0, specialType: 'inbox' }),
		emptyColumn({ id: nanoid(), projectId, name: 'DOING', position: 1 }),
		emptyColumn({ id: nanoid(), projectId, name: 'DONE', position: 2, specialType: 'jar' })
	];

	try {
		// Create project with columns
		const newProject: NewProjectDocType = {
			id: projectId,
			userId: null,
			name,
			color,
			maxCapacity,
			position
		};

		await projectService.createProjectWithColumns(newProject, newColumns);
		setActiveProject(newProject.id);
	} catch (error) {
		return failure(`Error during project creation: ${error}`);
	}

	return success('Project created successfully');
}

/**
 * Sets the active project
 * @param projectId the id of the project to set as active
 * @returns ActionResult indicating success or failure and an accompanying message
 */
export function setActiveProject(projectId: string): ActionResult {
	try {
		goto(resolve(ROUTES.PROJECT(projectId)));
		return success('Active project set successfully');
	} catch (error) {
		return failure(`Error setting active project: ${error}`);
	}
}

/**
 * Edits an existing project
 * @param projectInfo the new project data; must include the id of the project to edit
 * @returns ActionResult indicating success or failure and an accompanying message
 */
export async function editProject(projectInfo: {
	name: string;
	color: string;
	id: string;
}): Promise<ActionResult> {
	try {
		await projectRepository.update(projectInfo);
	} catch (error) {
		return failure(`Error editing project: ${error}`);
	}
	return success('Project edited successfully');
}

/**
 * Deletes a project
 * @param projectId the id of the project to delete
 * @returns ActionResult indicating success or failure and an accompanying message
 */
export async function deleteProject(projectId: string): Promise<ActionResult> {
	try {
		await projectRepository.deleteFullProject(projectId);

		// Keep positions contiguous so a project created with length + 1
		// is always appended at the end.
		const remaining = await projectRepository.getAll();
		for (const [index, project] of remaining.entries()) {
			const position = index + 1;
			if (project.position !== position) {
				await projectRepository.update({ id: project.id, position });
			}
		}
	} catch (error) {
		return failure(`Error deleting project: ${error}`);
	}
	return success('Project deleted successfully');
}

/**
 * Reorders projects after a drag-and-drop operation.
 * @param sourceProjectId the project that was dragged
 * @param targetProjectId the project it was dropped on
 * @param edge whether the dragged project was dropped above or below the target
 * @returns ActionResult indicating success or failure and an accompanying message
 */
export async function reorderProject(
	sourceProjectId: string,
	targetProjectId: string,
	edge: 'top' | 'bottom'
): Promise<ActionResult> {
	try {
		const originalPositions = new Map(
			projectStore.projects.map((project) => [project.id, project.position])
		);

		// Projects migrated from older schema versions all start at position 0.
		// Normalize using the order currently held by the project store.
		let ordered = projectStore.projects.map((project) => ({ ...project }));
		if (ordered.some((project) => project.position === 0)) {
			ordered = ordered.map((project, index) => ({ ...project, position: index + 1 }));
		}

		const dragged = ordered.find((project) => project.id === sourceProjectId);
		if (!dragged) return failure('Project not found');

		if (sourceProjectId !== targetProjectId) {
			const remaining = ordered.filter((project) => project.id !== sourceProjectId);
			const targetIndex = remaining.findIndex((project) => project.id === targetProjectId);
			if (targetIndex === -1) return failure('Target project not found');

			const insertIndex = edge === 'top' ? targetIndex : targetIndex + 1;
			remaining.splice(insertIndex, 0, dragged);
			ordered = remaining;
		}

		const finalProjects = ordered.map((project, index) => ({
			...project,
			position: index + 1
		}));

		for (const project of finalProjects) {
			if (originalPositions.get(project.id) !== project.position) {
				await projectRepository.update({ id: project.id, position: project.position });
			}
		}
	} catch (error) {
		return failure(`Error reordering project: ${error}`);
	}
	return success('Projects reordered successfully');
}
