// data access layer
import { db, closeDb, resetDb } from '$lib/db/db.svelte';
import { switchMap, map } from 'rxjs/operators';
import { combineLatest, of, from } from 'rxjs';
import { removeRxDatabase } from 'rxdb';
import { getRxStorageDexie } from 'rxdb/plugins/storage-dexie';
import { wrappedKeyCompressionStorage } from 'rxdb/plugins/key-compression';

import { DB_NAME } from '$lib/constants';

import type { ProjectDocType, ColumnDocType, NoteDocType, BackupDocType } from '$lib/db/schemas';
import { nanoid } from 'nanoid';
import type { ColumnWithNotes } from '$lib/types';

export async function clearDatabase() {
	await closeDb();
	const rawDexie = getRxStorageDexie();
	const compressedDexie = wrappedKeyCompressionStorage({ storage: rawDexie });
	await removeRxDatabase(DB_NAME, compressedDexie);

	resetDb();
}

export const noteRepository = {
	get: async (id: string): Promise<NoteDocType | null> => {
		const db$ = await db();
		return await db$.notes.findOne(id).exec();
	},
	getByColumnId: async (columnId: string): Promise<NoteDocType[]> => {
		const db$ = await db();
		return await db$.notes.find({ selector: { columnId } }).exec();
	},
	getProjectId: async (noteId: string): Promise<string | null> => {
		const db$ = await db();
		const note = await db$.notes.findOne(noteId).exec();

		if (!note || !note.columnId) return null;

		const column = await db$.columns.findOne(note.columnId).exec();
		return column ? column.projectId : null;
	},
	add: async (note: NoteDocType) => {
		const db$ = await db();
		await db$.notes.insert(note);
	},
	update: async (note: Partial<NoteDocType> & Pick<NoteDocType, 'id'>): Promise<void> => {
		const db$ = await db();
		const doc = await db$.notes.findOne(note.id).exec();
		if (!doc) return;
		await doc.incrementalPatch(note);
	},
	getBulkByIds: async (ids: string[]): Promise<NoteDocType[]> => {
		const db$ = await db();
		const map = await db$.notes.findByIds(ids).exec();
		return [...map.values()];
	},
	bulkUpsert: async (notes: NoteDocType[]) => {
		const db$ = await db();
		await db$.notes.bulkUpsert(notes);
	},

	deleteFullNote: async (noteId: string) => {
		const db$ = await db();
		const note = await db$.notes.findOne(noteId).exec();
		if (note) await note.incrementalRemove();
	}
};

export const columnRepository = {
	get: async (id: string): Promise<ColumnDocType | null> => {
		const db$ = await db();
		return await db$.columns.findOne(id).exec();
	},

	getByProjectId: async (projectId: string): Promise<ColumnDocType[]> => {
		const db$ = await db();
		return await db$.columns.find({ selector: { projectId } }).exec();
	},

	add: async (column: ColumnDocType): Promise<void> => {
		const db$ = await db();
		await db$.columns.insert(column);
	},

	addAll: async (columns: ColumnDocType[]): Promise<void> => {
		const db$ = await db();
		await db$.columns.bulkInsert(columns);
	},

	bulkUpsert: async (columns: ColumnDocType[]): Promise<void> => {
		const db$ = await db();
		await db$.columns.bulkUpsert(columns);
	},

	update: async (column: Partial<ColumnDocType> & Pick<ColumnDocType, 'id'>): Promise<void> => {
		const db$ = await db();
		const doc = await db$.columns.findOne(column.id).exec();
		if (!doc) return;
		await doc.incrementalPatch(column);
	},

	getBulkByIds: async (ids: string[]): Promise<ColumnDocType[]> => {
		const db$ = await db();
		const map = await db$.columns.findByIds(ids).exec();
		return [...map.values()];
	},

	findInboxColumn: async (projectId: string): Promise<ColumnDocType | null> => {
		const db$ = await db();
		return await db$.columns.findOne({ selector: { projectId, specialType: 'inbox' } }).exec();
	},

	deleteFullColumn: async (columnId: string): Promise<void> => {
		const db$ = await db();
		const notes = await db$.notes.find({ selector: { columnId } }).exec();
		for (const note of notes) {
			await note.incrementalRemove();
		}
		const col = await db$.columns.findOne(columnId).exec();
		if (col) await col.incrementalRemove();
	}
};

export const projectRepository = {
	get: async (id: string): Promise<ProjectDocType | null> => {
		const db$ = await db();
		return await db$.projects.findOne(id).exec();
	},

	getAll: async (): Promise<ProjectDocType[]> => {
		const db$ = await db();
		return await db$.projects.find({ sort: [{ createdAt: 'asc' }] }).exec();
	},

	add: async (project: ProjectDocType): Promise<void> => {
		const db$ = await db();
		await db$.projects.insert(project);
	},

	update: async (project: Partial<ProjectDocType> & Pick<ProjectDocType, 'id'>): Promise<void> => {
		const db$ = await db();
		const doc = await db$.projects.findOne(project.id).exec();
		if (!doc) return;
		await doc.incrementalPatch(project);
	},

	getBulkByIds: async (ids: string[]): Promise<ProjectDocType[]> => {
		const db$ = await db();
		const map = await db$.projects.findByIds(ids).exec();
		return [...map.values()];
	},

	bulkUpsert: async (projects: ProjectDocType[]): Promise<void> => {
		const db$ = await db();
		await db$.projects.bulkUpsert(projects);
	},

	hasElements: async (): Promise<boolean> => {
		const db$ = await db();
		const count = await db$.projects.count().exec();
		return count > 0;
	},

	deleteFullProject: async (projectId: string): Promise<void> => {
		const db$ = await db();
		const columns = await db$.columns.find({ selector: { projectId } }).exec();
		await Promise.all(columns.map((c) => columnRepository.deleteFullColumn(c.id)));
		const project = await db$.projects.findOne(projectId).exec();
		if (project) await project.incrementalRemove();
	}
};

export const projectService = {
	/**
	 * Orchestrates project & column creation in one atomic step.
	 * Uses existing repos to maintain consistency.
	 */
	createProjectWithColumns: async (project: ProjectDocType, columns: ColumnDocType[]) => {
		await projectRepository.add(project);
		await columnRepository.addAll(columns);
	},
	observeAll: () =>
		from(db()).pipe(
			switchMap((database) => {
				return database.projects
					.find({ sort: [{ createdAt: 'asc' }] })
					.$.pipe(map((docs) => docs.map((d) => d.toJSON())));
			})
		)
};

export const columnService = {
	observeColumnsByProjectIdWithNotes: (projectId: string) =>
		from(db()).pipe(
			switchMap((database) =>
				combineLatest([
					database.columns.find({ selector: { projectId }, sort: [{ position: 'asc' }] }).$,
					database.notes.find({ selector: { projectId } }).$
				])
			),
			map(([cols, noteDocs]): ColumnWithNotes[] => {
				const inboxId = cols.find((c) => c.specialType === 'inbox')?.id;
				const liveIds = new Set(cols.map((c) => c.id));
				const byColumn = new Map<string, NoteDocType[]>();

				for (const doc of noteDocs) {
					const note = doc.toJSON();
					// A note whose column no longer exists belongs to the project's inbox
					const columnId = liveIds.has(note.columnId) ? note.columnId : inboxId;
					if (!columnId) continue; // no inbox, so there's nowhere to show it
					const list = byColumn.get(columnId) ?? [];
					list.push(columnId === note.columnId ? note : { ...note, columnId });
					byColumn.set(columnId, list);
				}

				return cols.map((col) => ({ ...col.toJSON(), notes: byColumn.get(col.id) ?? [] }));
			})
		)
};

export const backupService = {
	import: async (backup: BackupDocType) => {
		// Add projects
		const projectIdMap: Record<string, string> = {};
		const projectsToInsert = backup.projects.map((project) => {
			const newId = nanoid();
			projectIdMap[project.id] = newId;
			return { ...project, id: newId };
		});

		if (projectsToInsert.length) await projectRepository.bulkUpsert(projectsToInsert);

		// Add columns
		const columnIdMap: Record<string, string> = {};
		const columnsToInsert = backup.columns.map((column) => {
			const newId = nanoid();
			columnIdMap[column.id] = newId;
			return { ...column, id: newId, projectId: projectIdMap[column.projectId] };
		});
		if (columnsToInsert.length) await columnRepository.bulkUpsert(columnsToInsert);

		// Add notes
		const noteIdMap: Record<string, string> = {};
		const notesToInsert = backup.notes.map((note) => {
			const newId = nanoid();
			noteIdMap[note.id] = newId;
			return {
				...note,
				id: newId,
				columnId: columnIdMap[note.columnId]
			};
		});
		if (notesToInsert.length) await noteRepository.bulkUpsert(notesToInsert);
	},

	export: async (projectIds: string[]): Promise<BackupDocType> => {
		const db$ = await db();

		const projects = await db$.projects
			.findByIds(projectIds)
			.exec()
			.then((map) => [...map.values()]);

		const columns = await db$.columns.find({ selector: { projectId: { $in: projectIds } } }).exec();

		const columnIds = columns.map((c) => c.id);
		const notes = await db$.notes.find({ selector: { columnId: { $in: columnIds } } }).exec();

		const noteIds = notes.map((note) => note.id);

		return {
			projects: projects.map((p) => p.toJSON()),
			columns: columns.map((c) => c.toJSON()),
			notes: notes.map((n) => n.toJSON())
		};
	}
};

function blobToBase64(blob: Blob): Promise<string> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onloadend = () => resolve(reader.result as string);
		reader.onerror = reject;
		reader.readAsDataURL(blob);
	});
}
