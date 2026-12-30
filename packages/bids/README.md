# @brainshow/bids

Building blocks for apps that explore [BIDS](https://bids.neuroimaging.io)
datasets. [bids-explorer](../../apps/bids-explorer) and
[brainshow-app](../../apps/brainshow) are made with them.

| Export | Content |
| --- | --- |
| `@brainshow/bids/server` | Read-only server: `startServer`, and `runCli` to make a command |
| `@brainshow/bids/client` | Client, authentication and React hooks, without any UI |
| `@brainshow/bids/ui` | Mantine components: tables, filters, previews, login |

## Server

Built on Feathers 6 (pre-release). The index of the files is kept in SQLite: it
is compared with the folders at every start, and updated when files change.
Changes made by other computers in a network folder (e.g. SMB or NFS) are not
notified to the server: whoever can see a dataset can ask for a new comparison,
with the button in its page (`DatasetInfo`, or `refresh()` in the client).

```bash
node packages/bids/dist/server/bin.js [options] [<dataset folder>...]
```

| Option | Default | |
| --- | --- | --- |
| `--port` | `3030` | |
| `--host` | `127.0.0.1` | other addresses require `BIDS_PUBLIC_URL` |
| `--socket` | | Unix socket to listen on, instead of host and port: only the user running the server can connect to it |
| `--db` | `BIDS_DATABASE` or, if missing, `~/.local/share/brainshow-bids/<hash>.sqlite` | index, rebuilt at start if missing, and list of the datasets added later |
| `--ui` | none (the apps have their own) | folder of the web interface; see [Several interfaces](#several-interfaces) |
| `--plugin` | | who can see and change the datasets: see [Plugins](#plugins). It can be repeated |
| `--extension` | | module that adds other services to the server: see [Extensions](#extensions). It can be repeated |
| `--hash-password` | | asks for a [password](#passwords), without starting any server |
| `--read-only` | | nobody can add or remove datasets while running |

| Variable | |
| --- | --- |
| `BIDS_DATABASE` | position of the SQLite file, like `--db`, which comes first. `:memory:` to rebuild the index at every start |
| `BIDS_PUBLIC_URL` | address seen by the browser: makes the server [public](#public-server) |
| `BIDS_OIDC_*`, `BIDS_ADMINS_FILE` | [login](#login-with-a-provider) and [administrators](#users), for the plugin `users` |

For each variable `X`, apart from `BIDS_ADMINS_FILE`, you can set `X_FILE` instead: the path of a file that
contains the value, e.g. `BIDS_OIDC_CLIENT_SECRET_FILE=/run/secrets/bids`.
Setting both is an error. Mind that `BIDS_DATABASE_FILE` is thus a file that
contains the path of the database.

### Several datasets

A process can serve any number of datasets: pass all their folders, or add and
remove them while it is running, from the web interface or the API.

- Adding a root dataset also adds its derivatives, i.e. the datasets in its
  `derivatives` folder, including those that will be created later. They are part of
  it: they cannot be added or removed by themselves.
- A derivative can also be in any other folder: in this case, tell which dataset it is
  a derivative of, because its files do not. It can only be one. It must have
  `"DatasetType": "derivative"`. From then on, it is as if it was in the `derivatives`
  folder: the names of the subjects must be the same, and who can see the dataset, or
  the data of a subject, can also see those of the derivative. The name of its folder
  must be different from those of the other derivatives.
- Besides those of the subjects, a derivative can have the results of groups, in
  `group-<label>/anat` and `group-<label>/func`, whose files have no `sub-` in their
  names. It is not in BIDS: `group` is added to the entities. They have no subject, so
  that whoever can only see a subject does not see them. Surface-based ones
  need surfaces: those of the same group or, if there are none, those of `group-all`, e.g.
  `group-all/anat/hemi-L_space-MNI152NLin6Asym_den-32k_midthickness.surf.gii`. These are
  also used for the subjects that have no surfaces with the same topology.
- Removing a root also removes its derivatives, including those in other folders.
- Datasets added later are remembered at the next start, if the folders in the
  command (or `--db`) are the same. If one cannot be read, e.g. because its
  description is malformed, the others work.
- A dataset or derivative **whose folder does not exist any more is removed**, within
  a few seconds or at the next start, and does not come back by itself. This includes
  disks that are not connected: mount them before starting the server.
- Removing a dataset never deletes its files. Those in the command come back at
  the next start.
- Whoever can add datasets can read any BIDS dataset that is readable by the
  user running the server. The [plugins](#plugins) tell who can. Without them, all
  the users of the machine can: if it is shared, consider `--read-only`.

Processes must not share the same `--db` file: each one removes the datasets it
does not serve. If they have the same `BIDS_DATABASE`, change it.

### Local server

Without `BIDS_PUBLIC_URL`, the server only listens on the local machine. Without plugins,
it shows all the data to all its users. From another computer, use a tunnel and open
<http://localhost:3030>:

```bash
ssh -N -L 3030:localhost:3030 user@server
```

On a computer shared with others, any of them could open that port: use `--socket`, and
`-L 3030:/path/of/the/socket` in the tunnel. The [scripts](#on-a-shared-computer) for Podman do it.

**Never publish a local server through a proxy**: it cannot tell the visitors from
local users, so anyone could read the data.

### Public server

Set `BIDS_PUBLIC_URL`, e.g. to `https://bids.example.org`, and choose who can see the
datasets:

- with `--plugin`, somebody decides for each dataset: see below
- with `--read-only` and no plugins, **everybody can see all the datasets**, that can only be
  those in the command. Without `--read-only`, the server does not start: everybody could
  add any dataset of the machine.

### Plugins

A plugin knows who sends a request, and has a file, to be put in the root of the
datasets, that tells who can see them. It can also tell who can add and remove datasets. A
server can have several plugins:

```bash
node packages/bids/dist/server/bin.js --plugin users --plugin ./my-plugin.js
```

| Plugin | File | Who can see the dataset |
| --- | --- | --- |
| `users` | `access_users.tsv` | the listed users, after logging in |
| path of a module | `access_*` | see [Other plugins](#other-plugins) |

- Each dataset must have the file of exactly one plugin. If there is none, more than one,
  or it is malformed, nobody can see the dataset: the reason is in the log, and in "Manage
  datasets".
- If a file called `access_*` or `access_*.tsv` belongs to a plugin that is not active, nobody
  can see the dataset, so that it is not published by mistake. Only a local server without
  plugins ignores all these files.
- Derivatives follow their root: the same files inside them are ignored.
- Changes have an immediate effect, without a restart.
- A dataset that nobody could see cannot be added while the server is running. Those in
  the command are accepted.
- These files are never served, but whoever can write in the folder of a dataset
  can change who sees it.
- If no plugin tells who can add and remove datasets, only the users of a local server can.
- The data of all datasets are read by the same process. If some are much more
  sensitive than others, consider two servers, each with access to its own folders.

#### Users

`access_users.tsv` has these columns, separated by a tab. Other ones are ignored:

```text
user	credential	role
me@example.org	oidc	read-write
you@example.org	oidc	read-only
anna	scrypt:<salt>:<hash>	read-only
```

| Column | |
| --- | --- |
| `user` | e-mail address, that the provider must have verified; with a password, any name |
| `credential` | how the user logs in: `oidc` for the [provider](#login-with-a-provider), or a [password](#passwords) |
| `role` | `read-only`, or `read-write` to also change the dataset |

Rows that are not valid are ignored, with a warning in the log.

The server never writes in the folders of the datasets. For now, `read-write` users can
add derivatives that are in other folders, and remove them,
in the page of the dataset. They cannot remove the dataset itself, nor the derivatives
that are inside it. Mind that they can thus read **any derivative that is readable by the user running the server**, if
they know its folder, and show it to the others in the list. With `--read-only`, nobody
can do it.

Administrators can add and remove datasets. They are in another file with the columns `user` and `credential`,
whose path is in `BIDS_ADMINS_FILE`: keep it out of the datasets. It is read again when it
changes. They see the folders of all datasets, but not their data, unless they are listed
there too.

#### Passwords

To choose a password of at least 12 characters, whoever will use it can run this command, on any
computer:

```bash
node packages/bids/dist/server/bin.js --hash-password
```

It shows the text for the column `credential`, from which the password cannot be read. Anybody who can
read the list can try to guess it, though: it should not be easy, nor used elsewhere.

- A password only gives access to the datasets whose list contains it, so that whoever writes a list cannot
  choose the password of somebody else for the other datasets. For a user with several datasets, copy the same text
  to all the lists.
- If a password is changed in a list, the old one stops working at once.
- After 10 wrong attempts, a user is blocked for 10 minutes.

The apps only ask for a password if there are any in the lists, or if there is no provider.

#### Login with a provider

It is optional, and requires `BIDS_PUBLIC_URL`. Any OpenID Connect provider works (Google, Microsoft,
Keycloak...). Providers that only support plain OAuth2, such as GitHub, do not. Register
`<BIDS_PUBLIC_URL>/auth/callback` as redirect URI, then set:

| Variable | Example |
| --- | --- |
| `BIDS_OIDC_ISSUER` | `https://accounts.google.com` |
| `BIDS_OIDC_CLIENT_ID` | |
| `BIDS_OIDC_CLIENT_SECRET` | |

Whoever has an account of the provider can log in, but only sees the datasets that
list them.

Sessions are kept in memory: users log in again after a restart.

#### Other plugins

A plugin is a module whose default export returns an `AccessPlugin`. Node.js can also run
those in TypeScript, from version 22.18. For instance, this one lets everybody see the datasets that contain a
file called `access_public`:

```ts
import type { AccessPlugin } from '@brainshow/bids/server'

export default (): AccessPlugin => ({
  name: 'public',
  policies: [
    {
      kind: 'public',
      description: 'Everybody',
      file: 'access_public',
      read: async () => () => ({})
    }
  ]
})
```

- `identify()` tells who sent a request, from its cookies or its `Authorization` header. The
  result is only given to the same plugin.
- `read()` reads the file of a dataset, and returns a function that, given who sent a
  request, tells what they can do: `undefined` for nothing, `{}` to see everything, `{ subject: '01' }`
  to only see a subject, or some of them (`['01', '02']`), `{ canEdit: true }` to also change the dataset.
- `canManage()` tells who can add and remove datasets. `handle()` answers other requests
  under `/auth`, e.g. for a login, which must be declared with `getLogins()`.
- With `unlisted`, the datasets are for an app of their own: `bids-explorer` and
  BrainShow do not list them.

The rest is up to the server: whatever the plugin, it filters the records and files, and
refuses the requests of other websites. Who can only see a subject cannot read the files that
regard all of them, such as `participants.tsv`, apart from the tables of labels, events and
confounds used by the scans of that subject. In the apps, `useAuth().authorize(value)` sends an
`Authorization` header with all the requests. The changes of the datasets that depend on it are not
notified (`/api/events`), because browsers cannot send a header there.

### Extensions

An extension adds other services to the server, with the same users and permissions, or recognizes the
results of analyses. It is the default export of a module, given with `--extension`:

```ts
import type { CreateExtension } from '@brainshow/bids/server'

const notes: CreateExtension = ({ getDataset }) => ({
  name: 'notes',
  services: {
    lists: {
      async get(datasetId: string, params: object) {
        const { folder, canEdit } = await getDataset(datasetId, params)
        // ...
      }
    }
  }
})
export default notes
```

A program that starts the server with `runCli()` or `startServer()` can also give it in `extensions`.

This service is in `/api/notes/lists`: in the app, `client.extension<T>('notes/lists')` calls it. Services
can have the methods `find`, `get`, `create` and `remove`.

- Each method must call `getDataset()`, that throws an error if whoever sent the request cannot see the whole
  dataset. `canEdit` tells if they can also change it: check it before changing anything.
- `findFiles()` lists the files of a dataset with a given extension. The index is always up to date.
- The requests of other websites are refused by the server, as for its own services.

Instead of `services`, or besides them, an extension can have:

- `codeFiles`: extensions of the files in the `code` folder of the datasets, e.g. `notes.json`, that
  `findFiles()` must list, if their name only has letters and numbers. Clients cannot see them.
- `results`: `find()` recognizes the results among the files of a dataset, with the images that belong to
  them, and `read()` gives their contents. They are listed by `bids/results`, for whoever can see their
  subject: see [@brainshow/glm](../glm/src/server).
- `getProject()`: the name of the project that created a derivative, which becomes its `project` in the
  record of the dataset.

`useAuth().extensions` has the names of the extensions: apps only show what the server knows.

### Several interfaces

A server can publish several apps, each in its own folder, with the same data:

```bash
node apps/server/src/bin.js \
  --ui explorer=apps/bids-explorer/dist \
  --ui brainshow=apps/brainshow/dist \
  --viewer ../brainshow/ \
  /data/study
```

They are in `/explorer` and `/brainshow`. `--viewer` is the address of the app that shows the
images, for the links in the other ones: it can also be on another server with the same
datasets, or be omitted. There is a single redirect URI, without
these folders: after the login, users go back to the app they came from. Apps with
the same host name can read each other's data in the browser: to avoid it, give them two host names, with a proxy that
only forwards the folder of one app for each. The login only works on the host name
of `BIDS_PUBLIC_URL`.

### Behind a reverse proxy

The proxy handles HTTPS and talks to the server over HTTP. `BIDS_PUBLIC_URL`
must be the `https://` address seen by the browser: it determines the redirect
URI and makes cookies `Secure`. No `X-Forwarded-*` header is needed. With nginx:

```nginx
location / {
  proxy_pass http://127.0.0.1:3030;
}
```

The address can include a subfolder, e.g. `https://example.org/some/bids`. The
proxy can either keep it in the requests, as here, or remove it:

```nginx
location /some/bids/ {
  proxy_pass http://127.0.0.1:3030;
}
```

- The folder cannot start with `/api`, `/auth` or `/assets`.
- The server writes the folder in the `<base>` element of the page. An app of
  yours must use relative addresses for its files (`base: './'` in Vite) and
  `getBasePath()` for its router; `createBidsClient()` already takes it into
  account.
- Browsers do not isolate the folders of a website: the pages of the other ones
  can read the data of whoever is logged in. If you do not trust them, use a
  separate host name.

If the proxy runs on another machine or container, add `--host 0.0.0.0` and make
sure that only the proxy can reach the port, because that traffic is not
encrypted.

### Docker

The [Dockerfile](../../Dockerfile) in the root of the monorepo makes an image with the
server and both apps, in `/explorer` and `/brainshow`:

```bash
docker build -t brainshow-bids .
docker run -d -p 127.0.0.1:3030:3030 -e BIDS_PUBLIC_URL=https://bids.example.org \
  -v brainshow-bids-data:/data -v /path/to/datasets:/datasets:ro \
  brainshow-bids --read-only /datasets/study
```

- `BIDS_PUBLIC_URL` is required, and so is either `--plugin users`, with its variables and an access
  file in each dataset, or `--read-only`, to let everybody see them.
- The index is in `/data`. Datasets can be read-only, but must be readable by the
  user 1000 of the container.
- Paths, also in "Manage datasets", are those inside the container.

### On a shared computer

If you can only use a Linux computer with SSH and Podman (4.3 or later, with `crun`), without being an
administrator, these scripts start the server there when you need it, and open it in the browser of your computer. You
only need the script, not this repository:

| Your computer | |
| --- | --- |
| Mac or Linux | [brainshow-remote.sh](../../scripts/brainshow-remote.sh) |
| Windows 10 or later | [brainshow-remote.cmd](../../scripts/brainshow-remote.cmd) |

```bash
./brainshow-remote.sh user@server
```

Add the datasets with "Manage datasets", with their paths on that computer: they will be there the next time.

- The container stops with Ctrl+C, or when the connection is lost. Only the list of the datasets and their index
  remain, in `~/.local/share/brainshow-remote`.
- There is no login: only who can log in to that computer as you can reach the server. As long as the script
  runs, though, all the users of **your** computer can open its local port.
- The container has no network. It sees all the folders in the root of that computer, such as `/home`, apart from those of
  the system: read-only, with your permissions and those of your groups.
- Podman downloads the [image](https://github.com/sapienza-brain-imaging-lab/brainshow/pkgs/container/brainshow)
  the first time, and when there is a new one. Each user has their own copy, in their home folder. For another image,
  set `BRAINSHOW_IMAGE`.
- Starting it again replaces the server that is running, if any.

## API

- `GET /api/bids/{datasets,subjects,sessions,tasks,scans,results}`: lists, with filters
  (`?subject=01&suffix[$in][]=T1w&$limit=50&$skip=0`)
- `GET /api/bids/{...}/:id`: a record with its metadata
- `GET /api/bids/sidecars/:id`: for a scan, only the contents of its JSON files, merged
  according to the inheritance principle
- `GET /api/bids/files/:id`: content of a file
- `GET /api/events`: changes of the datasets, as Server-Sent Events
- `GET /api/bids/monitored`: root datasets, each with its `derivatives`
- `POST /api/bids/monitored` with `{ "path": "/full/path" }`: adds a
  root dataset or a derivative, and returns the root. For a derivative that is not in
  the folder of its root, `datasetId` is the ID of the latter
- `DELETE /api/bids/monitored/:id`: removes a root dataset or a derivative

`/auth/status` tells who is the user; `/auth/login` and `/auth/logout` handle the
login. Datasets are only listed if the request can see them: `access` tells why.

### Spaces

Names of files have only one `space`, which is not always enough. Each scan also has:

| Property | |
| --- | --- |
| `coordinateSpace` | what its coordinates in mm refer to: a template, e.g. `MNI152NLin6Asym`, or the anatomy of a subject, e.g. `<dataset>/sub-01` |
| `topology` | what the vertices of a surface, or of a map on it, correspond to: `fsLR-32k`, or the subject |
| `fiducialSpace` | the coordinates of the midthickness surfaces on which it is shown |

- Surfaces called `space-fsLR` in the folder of a subject have the vertices of fsLR, but
  the coordinates of the subject: fMRIPrep creates them so. Those called
  `space-MNI152NLin6Asym_den-32k` also have the vertices of fsLR.
- The anatomy includes the session, if the derivatives have one for each session.
- Images that are not anatomical, and whose names have no space, are not aligned to the
  anatomy: they have a space of their own, e.g. `<dataset>/sub-01/func`.

### Hemispheres

Maps on surfaces can have a file for each hemisphere, e.g. `*_hemi-L_sulc.shape.gii` and
`*_hemi-R_sulc.shape.gii`. There is a scan for each of them, but `otherHemisphereId` gives
the other file, if all the rest of its name is the same: `openScanImage()` opens both as
a single image, whichever of the two is given.

## Client

```tsx
const queryClient = new QueryClient()
const bidsClient = createBidsClient()

<QueryClientProvider client={queryClient}>
  <BidsProvider client={bidsClient}>...</BidsProvider>
</QueryClientProvider>
```

`BidsProvider` refreshes the data when the datasets change. It also contains the
`BrainshowProvider` of `@brainshow/data`: its client reads all the formats of the scans. To
add plugins or hooks, create it outside of the components:

```tsx
const brainshowClient = createBidsBrainshowClient(bidsClient, {
  imageLoadHooks: [spmHook] // from @brainshow/spm
})

<BidsProvider client={bidsClient} brainshowClient={brainshowClient}>...</BidsProvider>
```

Inside `BidsProvider`:

- `useAuth()`: `isReady`, `isOpen`, `logins`, `canManage`, `viewerUrl`, `extensions`; `user`, `login()`,
  `loginError`, `loginWithPassword({ user, password })`, `passwordError`, `logout()`; `subjects`, `authorize(value)`
- `useRecords(service, query)`: pages of records, for growing lists
- `useAllRecords(service, query)`: all the records
- `useListedDatasets()`: the datasets that are not meant for an app of their own
- `useRecord(service, id)`: a record with its metadata
- `useRecordsById(service, ids)`: the same, for a few records
- `useMonitoredDatasets()`, `useAddDataset()`, `useRemoveDataset()`: for administrators
- `useAddDerivative(datasetId)`, `useRemoveDerivative(datasetId)`: also for other users, if the
  record of the dataset has `canEdit`
- `useBidsClient()`: the client itself

Without React, `createBidsClient()` gives `service(name).find()` and `.get()`,
`auth.status()`, `auth.login()`, `auth.loginWithPassword(user, password)`, `auth.logout()`, `auth.setAuthorization(value)`, `listen()`, and
`monitored.list()`, `.add(path)` and `.remove(id)`, `derivatives.add(datasetId, path)` and
`.remove(datasetId, name)`.
`openScanImage(brainshowClient, scan, options)` and `openScanMesh()` turn a scan into an
image or a mesh of `@brainshow/data`, according to its `dataType`. The given options prevail
over those that depend on the scan. The contents of the JSON files are the metadata of the
images, where load hooks can find them.

The server gives the `layer` of each scan that is an image, according to its name:

| Layer | Files |
| --- | --- |
| `atlas` | `*.dlabel.nii`, `*.label.gii`, `*_dseg.nii[.gz]` |
| `region` | `*_mask.*`, `*_probseg.*` |
| `overlay` | `*_boldmap.*` |
| `background` | all the others |

The rules are in `getLayer()`, in `src/server/bids/layer.ts`.

### Results

Images can belong to a result of an analysis, such as a statistical model, that is a record of
`bids/results`: its ID is the `resultId` of the image, and its `resultType` is the name of the
[extension](#extensions) that has recognized it, such as [@brainshow/glm](../glm). Without
extensions, there are no results.

## UI

The components must be inside `BidsProvider` and `MantineProvider`, and the app
must import `@mantine/core/styles.css`.

- Complete: `LoginGate`, `LoginForm`, `LoginButton`, `DatasetManager`, `DatasetInfo`,
  `SubjectTable`, `SessionTable`, `ScanTable` (with filters), `ScanDetails`, `ProjectSelect`
- Basic: `ScanPreview`, `RecordTable`, `RecordDetails`, `PropertyList`,
  `ErrorMessage`. `LabelList` is in [`@brainshow/view/ui`](../view/README.md#brainshowviewui)

## Source code

| Folder | Content |
| --- | --- |
| `src/server/access` | what each request can do, according to the plugins, and the filter on the records |
| `src/server/plugins` | how plugins are loaded, and the one with the lists of users |
| `src/server/extensions.ts` | services and results added by other programs |
| `src/server/bids` | BIDS: from the files of a folder to its records, and their metadata |
| `src/server/datasets` | list of the datasets, and changes in their folders, saved in the index |
| `src/server/services` | a file for each Feathers service |
| `src/server/http` | HTTP server, web interfaces, public address |
| `src/client/api`, `src/client/react` | client without and with React; `api/appearance.ts` is how each kind of scan is shown |
| `src/ui` | components, by topic |

What is specific to BIDS is in `src/server/bids`, which knows nothing about the database and
the requests: the rest of the server only uses its `index.ts`. Everything shares the same
model, in `src/shared`: subjects, sessions, tasks, scans and results, described by the BIDS entities.
