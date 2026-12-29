import { HEX_COLOR_REGEX, MAX_NOTE_TITLE_LENGTH, MAX_PROJECT_NAME_LENGTH } from '$lib/constants';

const ISO = '2025-01-01T00:00:00.000Z';

const id = { type: 'string', maxLength: 21 };
const str = { type: 'string' };
const num = { type: 'number' };
const nullableStr = { type: ['string', 'null'] };
const date = { type: 'string', format: 'date-time' };
const nullableDate = { type: ['string', 'null'], format: 'date-time' };
const color = { type: 'string', pattern: HEX_COLOR_REGEX.source };

const base = { keyCompression: true, primaryKey: 'id', type: 'object' };

// ───────────── PROJECTS ─────────────
const projectBase = {
	...base,
	title: 'project schema',
	description: 'describes a project in DoneJar'
};
const projectName = { type: 'string', maxLength: MAX_PROJECT_NAME_LENGTH };
const projectType = { type: 'string', enum: ['default', 'blank', 'custom'] };
const maxCapacity = { type: 'number', minimum: 1, maximum: 500, default: 100 };
const indexedDate = { ...date, maxLength: 40 };

const projectVersions = {
	0: {
		schema: {
			...projectBase,
			version: 0,
			properties: {
				id,
				name: projectName,
				type: projectType,
				color,
				createdAt: num,
				updatedAt: num
			},
			required: ['id', 'name', 'type', 'color', 'createdAt', 'updatedAt'],
			indexes: []
		},
		doc: {
			id: 'project1',
			name: 'Home',
			type: 'default',
			color: '#ff0000',
			createdAt: 1735689600000,
			updatedAt: 1735689600000
		}
	},
	1: {
		schema: {
			...projectBase,
			version: 1,
			properties: {
				id,
				name: projectName,
				type: projectType,
				color,
				maxCapacity,
				createdAt: date,
				updatedAt: date
			},
			required: ['id', 'name', 'type', 'color', 'maxCapacity', 'createdAt', 'updatedAt'],
			indexes: []
		},
		doc: {
			id: 'project1',
			name: 'Home',
			type: 'default',
			color: '#ff0000',
			maxCapacity: 100,
			createdAt: ISO,
			updatedAt: ISO
		}
	},
	2: {
		schema: {
			...projectBase,
			version: 2,
			properties: {
				id,
				userId: nullableStr,
				name: projectName,
				type: projectType,
				color,
				maxCapacity,
				createdAt: indexedDate,
				updatedAt: date
			},
			required: ['id', 'userId', 'name', 'type', 'color', 'maxCapacity', 'createdAt', 'updatedAt'],
			indexes: ['createdAt']
		},
		doc: {
			id: 'project1',
			userId: null,
			name: 'Home',
			type: 'default',
			color: '#ff0000',
			maxCapacity: 100,
			createdAt: ISO,
			updatedAt: ISO
		}
	},
	3: {
		schema: {
			...projectBase,
			version: 3,
			properties: {
				id,
				userId: nullableStr,
				name: projectName,
				color,
				maxCapacity,
				createdAt: indexedDate,
				updatedAt: date
			},
			required: ['id', 'userId', 'name', 'color', 'maxCapacity', 'createdAt', 'updatedAt'],
			indexes: ['createdAt']
		},
		doc: {
			id: 'project1',
			userId: null,
			name: 'Home',
			color: '#ff0000',
			maxCapacity: 100,
			createdAt: ISO,
			updatedAt: ISO
		}
	},
	4: {
		schema: {
			...projectBase,
			version: 4,
			properties: {
				id,
				userId: nullableStr,
				name: projectName,
				color,
				maxCapacity,
				position: num,
				createdAt: indexedDate,
				updatedAt: date
			},
			required: [
				'id',
				'userId',
				'name',
				'color',
				'maxCapacity',
				'position',
				'createdAt',
				'updatedAt'
			],
			indexes: ['createdAt']
		},
		doc: {
			id: 'project1',
			userId: null,
			name: 'Home',
			color: '#ff0000',
			maxCapacity: 100,
			position: 0,
			createdAt: ISO,
			updatedAt: ISO
		}
	}
};

// ───────────── COLUMNS ─────────────
const columnBase = {
	...base,
	title: 'column schema',
	description: 'describes a column in DoneJar'
};

const columnVersions = {
	0: {
		schema: {
			...columnBase,
			version: 0,
			properties: {
				id,
				projectId: id,
				name: str,
				sortKey: str,
				filters: { type: 'object', additionalProperties: { type: 'array', items: str } },
				position: num,
				specialType: { type: 'string', enum: ['jar', 'inbox'] }
			},
			required: ['id', 'projectId', 'name', 'position'],
			indexes: []
		},
		doc: {
			id: 'column1',
			projectId: 'project1',
			name: 'To do',
			sortKey: 'a0',
			filters: { tags: ['work'] },
			position: 0,
			specialType: 'inbox'
		}
	},
	1: {
		schema: {
			...columnBase,
			version: 1,
			properties: {
				id,
				userId: nullableStr,
				projectId: id,
				name: str,
				sortKey: nullableStr,
				filters: nullableStr,
				position: num,
				specialType: { type: ['string', 'null'], enum: ['jar', 'inbox', null] }
			},
			required: [
				'id',
				'userId',
				'projectId',
				'name',
				'sortKey',
				'filters',
				'position',
				'specialType'
			],
			indexes: ['projectId']
		},
		doc: {
			id: 'column1',
			userId: null,
			projectId: 'project1',
			name: 'To do',
			sortKey: 'a0',
			filters: null,
			position: 0,
			specialType: 'inbox'
		}
	},
	2: {
		schema: {
			...columnBase,
			version: 2,
			properties: {
				id,
				userId: nullableStr,
				projectId: id,
				name: str,
				sortKey: nullableStr,
				filters: nullableStr,
				position: num,
				createdAt: date,
				updatedAt: date,
				specialType: { type: ['string', 'null'], enum: ['jar', 'inbox', null] }
			},
			required: [
				'id',
				'userId',
				'projectId',
				'name',
				'sortKey',
				'filters',
				'position',
				'createdAt',
				'updatedAt',
				'specialType'
			],
			indexes: ['projectId']
		},
		doc: {
			id: 'column1',
			userId: null,
			projectId: 'project1',
			name: 'To do',
			sortKey: 'a0',
			filters: null,
			position: 0,
			createdAt: ISO,
			updatedAt: ISO,
			specialType: 'inbox'
		}
	}
};

// ───────────── NOTES ─────────────
const noteBase = { ...base, title: 'note schema', description: 'describes a note in DoneJar' };
const noteTitle = { type: 'string', maxLength: MAX_NOTE_TITLE_LENGTH };
const priority = { type: 'string', enum: ['low', 'medium', 'high'] };
const flag = { type: 'boolean', default: false };

// shared by versions 3 and 4
const nullableFlag = { type: ['boolean', 'null'], default: false };
const noteProps = {
	id,
	userId: nullableStr,
	columnId: id,
	title: noteTitle,
	description: nullableStr,
	description_updatedAt: nullableDate,
	color,
	dueDateHasTime: nullableFlag,
	dueDateTimestamp: nullableDate,
	priority: { type: ['string', 'null'], enum: ['low', 'medium', 'high', null] },
	pinned: nullableFlag,
	createdAt: date,
	updatedAt: date
};
const noteRequired = [
	'id',
	'userId',
	'columnId',
	'title',
	'description',
	'description_updatedAt',
	'color',
	'dueDateHasTime',
	'dueDateTimestamp',
	'priority',
	'pinned',
	'createdAt',
	'updatedAt'
];

const noteDoc = {
	id: 'note1',
	columnId: 'column1',
	title: 'Buy milk',
	description: 'Two bottles',
	color: '#ff0000',
	dueDateHasTime: false,
	dueDateTimestamp: ISO,
	priority: 'low',
	pinned: false,
	createdAt: ISO,
	updatedAt: ISO
};

const noteVersions = {
	0: {
		schema: {
			...noteBase,
			version: 0,
			properties: {
				id,
				columnId: id,
				projectId: id,
				title: noteTitle,
				tags: { type: 'array', items: str },
				description: {
					type: 'object',
					properties: {
						ops: { type: 'array', items: { type: 'object', additionalProperties: true } }
					},
					required: ['ops']
				},
				color,
				dueDate: {
					type: 'object',
					properties: { timestamp: num, hasTime: { type: 'boolean' } },
					required: ['timestamp', 'hasTime']
				},
				priority,
				position: num,
				pinned: flag,
				createdAt: num,
				updatedAt: num
			},
			required: [
				'id',
				'columnId',
				'projectId',
				'title',
				'color',
				'position',
				'createdAt',
				'updatedAt'
			],
			indexes: []
		},
		doc: {
			id: 'note1',
			columnId: 'column1',
			projectId: 'project1',
			title: 'Buy milk',
			tags: ['home'],
			description: { ops: [{ insert: 'Two bottles\n' }] },
			color: '#ff0000',
			dueDate: { timestamp: 1735689600000, hasTime: false },
			priority: 'low',
			position: 0,
			pinned: false,
			createdAt: 1735689600000,
			updatedAt: 1735689600000
		}
	},
	1: {
		schema: {
			...noteBase,
			version: 1,
			properties: {
				id,
				columnId: id,
				title: noteTitle,
				description: str,
				color,
				dueDateHasTime: flag,
				dueDateTimestamp: date,
				priority,
				position: num,
				pinned: flag,
				createdAt: date,
				updatedAt: date
			},
			required: ['id', 'columnId', 'title', 'color', 'position', 'createdAt', 'updatedAt'],
			indexes: []
		},
		doc: { ...noteDoc, position: 0 }
	},
	2: {
		schema: {
			...noteBase,
			version: 2,
			properties: {
				id,
				columnId: id,
				title: noteTitle,
				description: str,
				color,
				dueDateHasTime: flag,
				dueDateTimestamp: date,
				priority,
				pinned: flag,
				createdAt: date,
				updatedAt: date
			},
			required: ['id', 'columnId', 'title', 'color', 'createdAt', 'updatedAt'],
			indexes: []
		},
		doc: noteDoc
	},
	3: {
		schema: {
			...noteBase,
			version: 3,
			properties: noteProps,
			required: noteRequired,
			indexes: ['columnId']
		},
		doc: { ...noteDoc, userId: null, description_updatedAt: ISO }
	},
	4: {
		schema: {
			...noteBase,
			version: 4,
			properties: { ...noteProps, projectId: id },
			required: [
				'id',
				'userId',
				'projectId',
				'columnId',
				'title',
				'description',
				'description_updatedAt',
				'color',
				'dueDateHasTime',
				'dueDateTimestamp',
				'priority',
				'pinned',
				'createdAt',
				'updatedAt'
			],
			indexes: ['columnId', 'projectId']
		},
		doc: { ...noteDoc, userId: null, description_updatedAt: ISO, projectId: 'project1' }
	}
};

// ───────────── used by the test ─────────────
export const versions = {
	projects: Object.values(projectVersions),
	columns: Object.values(columnVersions),
	notes: Object.values(noteVersions)
};
