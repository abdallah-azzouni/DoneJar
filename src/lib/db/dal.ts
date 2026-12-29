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
import type { ColumnWithNotes, NewColumnDocType } from '$lib/types';

export type NewNoteDocType = Omit<NoteDocType, 'createdAt' | 'updatedAt'>;
export type NoteUpdateDocType = Partial<Omit<NoteDocType, 'id' | 'createdAt' | 'updatedAt'>> &
	Pick<NoteDocType, 'id'>;
export type NewProjectDocType = Omit<ProjectDocType, 'createdAt' | 'updatedAt'>;
export type ProjectUpdateDocType = Partial<Omit<ProjectDocType, 'id' | 'createdAt' | 'updatedAt'>> &
	Pick<ProjectDocType, 'id'>;
export type ColumnUpdateDocType = Partial<Omit<ColumnDocType, 'id' | 'createdAt' | 'updatedAt'>> &
	Pick<ColumnDocType, 'id'>;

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
	add: async (note: NewNoteDocType) => {
		const db$ = await db();
		const now = new Date().toISOString();
		await db$.notes.insert({ ...note, createdAt: now, updatedAt: now });
	},
	update: async (note: NoteUpdateDocType): Promise<void> => {
		const db$ = await db();
		const doc = await db$.notes.findOne(note.id).exec();
		if (!doc) return;
		const {
			id: _id,
			createdAt: _createdAt,
			updatedAt: _updatedAt,
			...changes
		} = note as Partial<NoteDocType> & Pick<NoteDocType, 'id'>;
		await doc.incrementalPatch({ ...changes, updatedAt: new Date().toISOString() });
	},
	getBulkByIds: async (ids: string[]): Promise<NoteDocType[]> => {
		const db$ = await db();
		const map = await db$.notes.findByIds(ids).exec();
		return [...map.values()];
	},
	bulkUpsert: async (notes: NoteDocType[]) => {
		const db$ = await db();
		// Restore path: preserve the timestamps stored in the backup.
		await db$.notes.bulkUpsert(notes);
	},

	deleteFullNote: async (noteId: string) => {
		const db$ = await db();
		const note = await db$.notes.findOne(noteId).exec();
		if (note) {
			await note.incrementalPatch({ updatedAt: new Date().toISOString() });
			await note.incrementalRemove();
		}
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

	add: async (column: NewColumnDocType): Promise<void> => {
		const db$ = await db();
		const now = new Date().toISOString();
		await db$.columns.insert({ ...column, createdAt: now, updatedAt: now });
	},

	addAll: async (columns: NewColumnDocType[]): Promise<void> => {
		const db$ = await db();
		const now = new Date().toISOString();
		await db$.columns.bulkInsert(
			columns.map((column) => ({ ...column, createdAt: now, updatedAt: now }))
		);
	},

	bulkUpsert: async (columns: ColumnDocType[]): Promise<void> => {
		const db$ = await db();
		// Restore path: preserve the timestamps stored in the backup.
		await db$.columns.bulkUpsert(columns);
	},

	update: async (column: ColumnUpdateDocType): Promise<void> => {
		const db$ = await db();
		const doc = await db$.columns.findOne(column.id).exec();
		if (!doc) return;
		const {
			id: _id,
			createdAt: _createdAt,
			updatedAt: _updatedAt,
			...changes
		} = column as Partial<ColumnDocType> & Pick<ColumnDocType, 'id'>;
		await doc.incrementalPatch({ ...changes, updatedAt: new Date().toISOString() });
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
			await note.incrementalPatch({ updatedAt: new Date().toISOString() });
			await note.incrementalRemove();
		}
		const col = await db$.columns.findOne(columnId).exec();
		if (col) {
			await col.incrementalPatch({ updatedAt: new Date().toISOString() });
			await col.incrementalRemove();
		}
	}
};

export const projectRepository = {
	get: async (id: string): Promise<ProjectDocType | null> => {
		const db$ = await db();
		return await db$.projects.findOne(id).exec();
	},

	getAll: async (): Promise<ProjectDocType[]> => {
		const db$ = await db();
		const docs = await db$.projects
			.find({ sort: [{ position: 'asc' }, { createdAt: 'asc' }] })
			.exec();
		return docs.map((doc) => doc.toJSON());
	},

	add: async (project: NewProjectDocType): Promise<void> => {
		const db$ = await db();
		const now = new Date().toISOString();
		await db$.projects.insert({ ...project, createdAt: now, updatedAt: now });
	},

	update: async (project: ProjectUpdateDocType): Promise<void> => {
		const db$ = await db();
		const doc = await db$.projects.findOne(project.id).exec();
		if (!doc) return;
		const {
			id: _id,
			createdAt: _createdAt,
			updatedAt: _updatedAt,
			...changes
		} = project as Partial<ProjectDocType> & Pick<ProjectDocType, 'id'>;
		await doc.incrementalPatch({ ...changes, updatedAt: new Date().toISOString() });
	},

	getBulkByIds: async (ids: string[]): Promise<ProjectDocType[]> => {
		const db$ = await db();
		const map = await db$.projects.findByIds(ids).exec();
		return [...map.values()];
	},

	bulkUpsert: async (projects: ProjectDocType[]): Promise<void> => {
		const db$ = await db();
		// Restore path: preserve the timestamps stored in the backup.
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
		if (project) {
			await project.incrementalPatch({ updatedAt: new Date().toISOString() });
			await project.incrementalRemove();
		}
	}
};

export const projectService = {
	/**
	 * Orchestrates project & column creation in one atomic step.
	 * Uses existing repos to maintain consistency.
	 */
	createProjectWithColumns: async (project: NewProjectDocType, columns: NewColumnDocType[]) => {
		await projectRepository.add(project);
		await columnRepository.addAll(columns);
	},
	observeAll: () =>
		from(db()).pipe(
			switchMap((database) => {
				return database.projects
					.find({ sort: [{ position: 'asc' }, { createdAt: 'asc' }] })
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
