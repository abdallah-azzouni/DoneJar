import 'fake-indexeddb/auto';
import { expect, test } from 'vitest';
import { addRxPlugin, createRxDatabase } from 'rxdb/plugins/core';
import { getRxStorageDexie } from 'rxdb/plugins/storage-dexie';
import { wrappedKeyCompressionStorage } from 'rxdb/plugins/key-compression';
import { RxDBMigrationSchemaPlugin } from 'rxdb/plugins/migration-schema';
import { wrappedValidateAjvStorage } from 'rxdb/plugins/validate-ajv';
import { addAppCollections } from './collections';
import { versions } from './old-schemas';

addRxPlugin(RxDBMigrationSchemaPlugin);

// Only used to write the old data. Nothing is migrated at this step.
const noop = (version: number) =>
	Object.fromEntries(Array.from({ length: version }, (_, i) => [i + 1, (d: any) => d]));

// Every projects × columns × notes version combination
const cases = versions.projects.flatMap((project) =>
	versions.columns.flatMap((column) =>
		versions.notes.map((note) => ({
			p: project.schema.version,
			c: column.schema.version,
			n: note.schema.version,
			project,
			column,
			note
		}))
	)
);
test.each(cases)(
	'upgrade from projects v$p, columns v$c, notes v$n',
	async ({ p, c, n, project, column, note }) => {
		let stage = 'write old data';
		try {
			const storage = wrappedValidateAjvStorage({
				storage: wrappedKeyCompressionStorage({ storage: getRxStorageDexie() })
			});
			// Each case needs its own database, or it would open the previous case's data
			const name = `upgrade_test_${p}_${c}_${n}`;

			const old: any = await createRxDatabase({ name, storage });
			await old.addCollections(
				Object.fromEntries(
					Object.entries({ projects: project, columns: column, notes: note }).map(
						([key, { schema }]: [string, any]) => [
							key,
							{ schema, migrationStrategies: noop(schema.version) }
						]
					)
				)
			);
			await old.projects.insert(project.doc);
			await old.columns.insert(column.doc);
			await old.notes.insert(note.doc);
			await old.close();

			const db: any = await createRxDatabase({ name, storage });

			try {
				stage = 'upgrade';
				await addAppCollections(db);
				stage = 'check results';
				const migrated = await db.notes.findOne(note.doc.id).exec();
				expect(migrated?.projectId).toBe(project.doc.id);
				expect(await db.projects.find().exec()).toHaveLength(1);
				expect(await db.columns.find().exec()).toHaveLength(1);
			} finally {
				await db.close();
			}
		} catch (e: any) {
			const p = e.parameters ?? {};
			const detail = JSON.stringify(p.errors ?? p.error?.message ?? e.message).slice(0, 200);
			throw new Error(`${stage}: ${e.code} ${p.collection ?? ''} ${detail}`);
		}
	}
);
