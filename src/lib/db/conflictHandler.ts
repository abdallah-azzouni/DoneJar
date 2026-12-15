import { deepEqual, flatClone } from 'rxdb/plugins/utils';
import type { RxConflictHandler, RxDocumentMeta } from 'rxdb';

export type BaseDocType = {
	description_updatedAt?: string;
	updatedAt?: string;
	_deleted: boolean;
	_rev: string;
	_meta: RxDocumentMeta;
};

export const customConflictHandler: RxConflictHandler<BaseDocType> = {
	isEqual(a, b, _ctx) {
		a = flatClone(a);
		b = flatClone(b);

		return deepEqual(a, b);
	},
	async resolve(i) {
		const master = i.realMasterState;
		const fork = i.newDocumentState;

		// description has its own LWW if available and different
		if (
			fork.description_updatedAt &&
			master.description_updatedAt &&
			fork.description_updatedAt !== master.description_updatedAt
		) {
			return fork.description_updatedAt > master.description_updatedAt ? fork : master;
		}

		// fall back to general LWW
		return (fork.updatedAt ?? '') >= (master.updatedAt ?? '') ? fork : master;
	}
};
