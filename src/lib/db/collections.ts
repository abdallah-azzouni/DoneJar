import type { RxDatabase } from 'rxdb';
import { projectSchema, columnSchema, noteSchema } from './schemas';
import { customConflictHandler } from './conflictHandler';

function toIsoString(value: unknown) {
	if (typeof value === 'number') {
		return new Date(value).toISOString();
	}
	return value;
}

export async function addAppCollections(database: RxDatabase) {
	await database.addCollections({
		projects: {
			schema: projectSchema,
			conflictHandler: customConflictHandler,
			migrationStrategies: {
				1: function (oldDocument) {
					if (!oldDocument.maxCapacity) {
						oldDocument.maxCapacity = 100;
					}
					oldDocument.createdAt = toIsoString(oldDocument.createdAt);
					oldDocument.updatedAt = toIsoString(oldDocument.updatedAt);
					return oldDocument;
				},
				2: function (oldDocument) {
					oldDocument.userId = null;
					return oldDocument;
				},
				3: function (oldDocument) {
					delete oldDocument.type;
					return oldDocument;
				},
				4: function (oldDocument) {
					oldDocument.position = oldDocument.position ?? 0;
					return oldDocument;
				}
			}
		},
		columns: {
			schema: columnSchema,
			conflictHandler: customConflictHandler,
			migrationStrategies: {
				1: function (oldDocument) {
					if (oldDocument.filters && typeof oldDocument.filters === 'object') {
						oldDocument.filters = JSON.stringify(oldDocument.filters);
					}
					oldDocument.filters = oldDocument.filters ?? null;
					oldDocument.sortKey = oldDocument.sortKey ?? null;
					oldDocument.specialType = oldDocument.specialType ?? null;
					oldDocument.userId = null;
					return oldDocument;
				},
				2: function (oldDocument) {
					const now = new Date().toISOString();
					oldDocument.createdAt = oldDocument.createdAt ?? now;
					oldDocument.updatedAt = oldDocument.updatedAt ?? now;
					return oldDocument;
				}
			}
		}
	});
	// Notes migrations (v4) depend on database.columns (DM4).
	// adding Notes after Columns make sure columns migrated first.
	await database.addCollections({
		notes: {
			schema: noteSchema,
			conflictHandler: customConflictHandler,
			migrationStrategies: {
				1: function (oldDocument) {
					delete oldDocument.tags;
					delete oldDocument.projectId;

					if (oldDocument.description && typeof oldDocument.description === 'object') {
						const ops = Array.isArray(oldDocument.description.ops)
							? oldDocument.description.ops
							: [];
						oldDocument.description = ops
							.map((op: { insert?: unknown }) => (typeof op?.insert === 'string' ? op.insert : ''))
							.join('');
					}

					if (oldDocument.dueDate && typeof oldDocument.dueDate === 'object') {
						oldDocument.dueDateHasTime = oldDocument.dueDate.hasTime ?? false;
						if (typeof oldDocument.dueDate.timestamp === 'number') {
							oldDocument.dueDateTimestamp = new Date(oldDocument.dueDate.timestamp).toISOString();
						} else if (oldDocument.dueDate.timestamp) {
							oldDocument.dueDateTimestamp = oldDocument.dueDate.timestamp;
						}
						delete oldDocument.dueDate;
					} else if ('dueDate' in oldDocument) {
						oldDocument.dueDateHasTime = false;
						delete oldDocument.dueDate;
					}

					oldDocument.createdAt = toIsoString(oldDocument.createdAt);
					oldDocument.updatedAt = toIsoString(oldDocument.updatedAt);
					return oldDocument;
				},
				2: function (oldDocument) {
					delete oldDocument.position;
					return oldDocument;
				},
				3: function (oldDocument) {
					oldDocument.description_updatedAt =
						oldDocument.description_updatedAt ?? new Date().toISOString();
					oldDocument.description = oldDocument.description ?? null;
					oldDocument.dueDateHasTime = oldDocument.dueDateHasTime ?? false;
					oldDocument.dueDateTimestamp = oldDocument.dueDateTimestamp ?? null;
					oldDocument.priority = oldDocument.priority ?? null;
					oldDocument.pinned = oldDocument.pinned ?? false;
					oldDocument.userId = null;
					return oldDocument;
				},
				4: async function (oldDoc) {
					const column = oldDoc.columnId
						? await database.columns.findOne(oldDoc.columnId).exec()
						: null;
					oldDoc.projectId = column?.projectId ?? '';
					return oldDoc;
				}
			}
		}
	});
}
