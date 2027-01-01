# Architecture

Status: design, not implemented yet. It replaces the extensions of version 0.4, i.e. `results`, `getProject()`
and `codeFiles`.

Four rules explain most of what follows:

1. **The database tells what exists.** What is written in the files is read from them, when somebody asks for it.
2. **A file that changes only changes the records that are about it**, usually one. Nothing else is computed again.
3. **Links between records are not stored**: they are found with a query, by whoever knows their meaning.
4. **Everything has a type**, from the database to the components. There is no `any`: what is not known, such as the contents
   of a JSON file, is checked before it is used.

## Parts

| Part | What it knows |
| --- | --- |
| `@brainshow/bids` | the core: folders, files, BIDS, permissions, database, events |
| An extension, e.g. `@brainshow/glm` | its own tables, queries and services, and the React components that show them |
| An app, e.g. BrainShow | which extensions and components it uses |

The core does not know any extension. BIDS is not an extension: everything here is about BIDS datasets.

## The core

### Tables

| Table | A record is | Comes from |
| --- | --- | --- |
| `datasets` | a monitored dataset | its folder and `dataset_description.json` |
| `derivatives` | a derivative of a dataset, in its folder or elsewhere | its folder and `dataset_description.json` |
| `files` | a file that is not ignored, with its full path | its name |
| `scans` | an image or a surface | its name |
| `subjects`, `sessions`, `tasks` | what at least one file is about | the names of the files |

- `.bidsignore` and the usual folders (`sourcedata`, hidden files...) are ignored by the core.
- The files directly in `code` are always in `files`, if their name is valid. Only the server can see them.
- Each table is a Feathers service. Clients can only read, and do not receive the paths, with one exception: who is allowed to
  manage the datasets.
- To add a dataset, or a derivative that is elsewhere, is to create its record in `datasets` or `derivatives`: the core then
  starts to follow its folder. To remove the record is to stop. The record remains if the folder is not available for a
  while, e.g. because a network disk is not connected.
- All the other records are an index: they can always be rebuilt. What cannot, such as the log of a run, is kept elsewhere by
  whoever needs it.

### Images

The record of an image only depends on its name, so images do not depend on each other. This includes its space: if it is
the native one, it is that of the subject, whose name is always in that of the file.

What was stored with each image is found when it is needed:

| What | When | By |
| --- | --- | --- |
| JSON sidecars, original image, events, confounds, labels | an image is opened | the core, with the inheritance principle of BIDS |
| the other hemisphere, the surfaces on which it can be shown | the images of a subject are listed | the client, among those that it has already loaded |

### Changes

When the system notifies a change, the core does not read the folder again:

1. It creates or removes the record of that file, with those that depend on it: its image, and its subject, session or task
   if it is the first or the last one.
2. The hooks of the extensions on `bids/files` do the same with their own records.
3. The events are sent.

The first two are in the same transaction: nobody can see new files with old results.

The changes of a dataset are handled in order, one group at a time. Those that arrive together, e.g. while files are being
copied, make a group. Those that arrive while the folders are being read wait for the end, so that none is lost.

The folders are only read, and compared with `files`, in these cases. Only the differences then follow the same steps.

| When | What is read |
| --- | --- |
| The server starts | everything, in the background: the saved index can be used at once |
| Somebody asks to check the files | the dataset, or only one of its derivatives |
| A folder is added or renamed | that folder |
| `.bidsignore` changes | the dataset |

In network folders the changes made by other computers are not notified: whoever knows which derivative has changed,
e.g. because it has just run a project, can ask to check only that one.

A file whose contents change, but not its name, changes no record: it is only told as `modified`. Its date is not stored,
so this is not noticed when the folders are compared. Whoever opens it again gets the new contents, as the server always
checks the file.

### Events

They are those of the Feathers services: writing in a table tells which records have been `created`, `updated` and `removed`.
They are sent after the transaction, all together: to the server, and to the clients that can see the dataset. Clients are
told the IDs, or only the name of the table if they are too many. `bids/files` also has `modified`.

### Permissions

- The plugins of the server decide who can see each dataset, or only some of its subjects. They are not extensions, and
  they do not change.
- Who can see the whole dataset can read all the tables, also those of the extensions.
- Who can only see some subjects has **the images and the surfaces of those subjects, with the names of their regions**, i.e.
  the TSV file of a segmentation, also if it is in common with other subjects. It is found with the same query as above.
  Nothing else: no metadata, events or confounds, no other file, nothing of the extensions. Besides them, they only get what
  is needed to list them, i.e. the names of their dataset, derivatives, subjects, sessions and tasks.

## Extensions

An extension has its tables, other services if it needs them, and a function that adds its hooks to the services of the core.
Hooks are those of Feathers: there is no other mechanism to learn.

```ts
export type Glm = { id: string; datasetId: string; folder: string; task: string /* ... */ }
export type GlmContents = { design: Design; events: GlmEvent[] }

// The services of the extension, with their types: app.service('glm/glms') has them everywhere
declare module '@brainshow/bids' {
  interface Services {
    'glm/glms': TableService<Glm, GlmContents>
    'glm/scans': GlmScans
  }
}

export const glmExtension = defineExtension({
  tables: {
    'glm/glms': defineTable<Glm, GlmContents>({
      // One for each property of Glm, or it is an error
      columns: { id: 'text', datasetId: 'text', folder: 'text', task: 'text' /* ... */ },
      // Added to a record when a client gets it by its ID: what is written in its files
      read: (glm, app) => readGlm(glm, app)
    })
  },
  services: {
    'glm/scans': (app) => new GlmScans(app)
  },
  setup(app) {
    app.service('bids/files').hooks({
      after: { create: [updateGlms], remove: [updateGlms] }
    })
  }
})
```

- Hooks receive the files of a group all together, and the core waits for them. They can read all the tables, and only write
  those of their extension. It is the same after a notification and on start.
- Files arrive in any order. A record made of many files is thus made again from all of them, which are found with a
  query, whenever one of them changes.
- If an extension is added, or its columns change, the index is rebuilt.
- The services of the tables are made by the core: clients can use `find` and `get`, and the permissions are checked.
- The methods of the other services call `getDataset(app, id, params)`, which throws an error if whoever sent the request
  cannot see the whole dataset, and tells whether they can change it.
- Clients import the same types, without the code of the server: `useRecords('glm/glms', { datasetId })` gives a `Glm[]`.

### GLMs

| Table | Columns |
| --- | --- |
| `glm/glms` | `id`, `datasetId`, `derivative`, `folder`, `subject` or `group`, `session`, `task`, `space`, `files` |

- The name of a file tells to which GLM it belongs. If one changes, only that GLM is updated: it exists if it has all the
  files that it needs.
- `read()` gives the design, the events and the other tables.
- The images of a GLM are those in the same folder, with the same space and task. `glm/scans` finds them, given the GLM:
  nobody else has to know this rule.

### Projects

In [bil-project-server](https://github.com/sapienza-brain-imaging-lab/bil-project-server).

| Table | Columns |
| --- | --- |
| `project/projects` | `id`, `datasetId`, `name` |

- Projects are the files `code/<name>.fmriproject.json`. The ID of a project remains that of its file: the runs that have
  been saved refer to it.
- The derivatives of a project are those called `project-<name>_...`: a service of the extension finds them.
- What is written in a project, its state and its runs are other services, as now.

### DCMs

They are not planned now, but they must be possible without changing the core. The extension would have two tables,
`dcms` and `pebs`, like that of the GLMs: a file that changes only changes its DCM, or its PEB. They have no maps. The
regions of a DCM, and the DCMs of a PEB, are written in their files: `read()` gives them.

## Servers

Whoever builds an app starts the server from TypeScript:

```ts
import { startServer, usersPlugin } from '@brainshow/bids/server'
import { glmExtension } from '@brainshow/glm/server'

const server = await startServer({
  folders: ['/data/study'],
  database: '.data/index.sqlite',
  ui: 'dist',
  plugins: [usersPlugin()], // who can see the datasets
  extensions: [glmExtension] // what else the server knows
})
process.once('SIGTERM', () => server.close())
```

The command line and the Docker image remain, for those who use the apps as they are. They do the same things.

## Apps

There are three ways to make one, from the simplest:

1. **BIDS explorer with other pages.** It is a component:

   ```tsx
   <BidsExplorer pages={[glmPage, projectsPage]} />
   ```

2. **Any other app, with the components of the core and of the extensions**, such as `<SubjectTable>`, `<ScanTable>` or
   `<GlmTable>`. They only need to be inside `<BidsProvider>`, and the ID of a dataset: they know nothing about the app, its
   menus or its addresses.
3. **Any other app, with its own components**, and the hooks of the client, e.g. `useRecords('glm/glms', { datasetId })`.

The data of the hooks are requested again when an event tells that their table has changed, whether it is of the core or
of an extension. The queries of an extension tell which tables they depend on.

### Pages

An extension can export pages for BIDS explorer, made with the components of the second way:

```ts
type DatasetPage = {
  /** In /datasets/<id>/<path>. The page can have others inside */
  path: string
  label: string
  Icon: ComponentType
  /** The page is only shown if this has something about the dataset */
  service: keyof Services
  Page: ComponentType<{ datasetId: string }>
}
```

- This is the only rule about when a page is shown: it also covers servers without the extension, and users who cannot
  see its tables. The pages of the core follow it too.
- Pages are chosen when the app is built, by importing them. They are not loaded by the server.
- Extensions cannot add anything else, e.g. filters, to the pages of others.

### The apps we have

| App | Made of |
| --- | --- |
| bids-explorer | `BidsExplorer` with the page of the GLMs |
| BrainShow | its own interface. It imports `@brainshow/glm` for the signal of the maps of a GLM |
| bil-project-server | `BidsExplorer` with the pages of the GLMs and of the projects, or an interface of its own |

The filters only are about the core: derivative, subject, session, task and type. "Project" and "Results" disappear. In
BrainShow, the filter by derivative accepts many of them (`&derivative=a&derivative=b`): "Open in BrainShow" uses it for
a GLM, and for all the derivatives of a project.

## What changes for users

- Who can only see some subjects of a dataset sees their images and surfaces, with the names of the regions, but no
  longer their metadata, events, confounds and GLMs, nor the signal of their maps.
- The links with `&project=` and `&result=` no longer work.
- The native space is that of the subject, also if each of its sessions has its own anatomical images.

## Steps

In a branch. After each step the apps work, and the tests pass.

1. **Core**. First, a small test of what the rest relies on: with Feathers and SQLite, the hooks of a change and all that they
   write are in one transaction, and the events are only sent after it. Then: no `any`, checked by Biome, which now allows it; a table for the derivatives, links found with queries, changes by file, events by table. On the same datasets,
   it must find the same images as version 0.4, with the same files linked to each. After any sequence of changes, the
   tables must be the same as those made from scratch. On a simulated dataset of 28,000 files, where version 0.4 takes 1.4 s
   for any change, the time for a single file must not depend on how many others there are.
2. **Extensions**: the new API, and the GLMs moved out of the core.
3. **Apps**: the hooks follow the events; `BidsExplorer` and its pages; the filters.
4. **Documentation**: the README of `@brainshow/bids` starts from `startServer()`, a complete extension and its use in an
   app. The command line comes after.
5. **bil-project-server**: its extension, and the page of the projects.

Later: BrainShow downloads again an image that it is showing, when its file changes. Now it keeps the one in memory.
