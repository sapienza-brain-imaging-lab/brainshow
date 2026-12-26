import { mkdtemp, mkdir, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { gzipSync } from 'node:zlib'

const description = (name: string, type: string) =>
  JSON.stringify({ Name: name, BIDSVersion: '1.9.0', DatasetType: type })

const contents: Record<string, string> = {
  'dataset_description.json': description('Test dataset', 'raw'),
  'participants.tsv': 'participant_id\tage\tsex\nsub-01\t25\tF\nsub-02\tn/a\tM\n',
  'task-rest_bold.json': '{"RepetitionTime": 2, "TaskName": "rest"}',
  'sub-01/ses-a/sub-01_ses-a_scans.tsv':
    'filename\tacq_time\nanat/sub-01_ses-a_T1w.nii.gz\tmorning\n',
  'sub-01/ses-a/anat/sub-01_ses-a_T1w.nii.gz': 'T1 of sub-01',
  'sub-01/ses-a/anat/sub-01_ses-a_T1w.json': '{"EchoTime": 0.003}',
  'sub-01/ses-a/func/sub-01_ses-a_task-rest_run-01_bold.nii.gz': 'bold',
  'sub-01/ses-a/func/sub-01_ses-a_task-rest_run-01_bold.json':
    '{"RepetitionTime": 1.5}',
  'sub-01/ses-a/func/sub-01_ses-a_task-rest_run-01_events.tsv':
    'onset\tduration\n1\t2\n',
  'sub-02/anat/sub-02_T1w.nii.gz': 'T1 of sub-02',
  'sourcedata/sub-01/anat/sub-01_T1w.nii.gz': 'ignored',
  'derivatives/prep/dataset_description.json': description('Prep', 'derivative'),
  'derivatives/prep/sub-01/ses-a/anat/sub-01_ses-a_desc-preproc_T1w.nii.gz':
    'native',
  'derivatives/prep/sub-01/ses-a/anat/sub-01_ses-a_space-MNI_desc-preproc_T1w.nii.gz':
    'mni',
  'derivatives/prep/sub-01/ses-a/anat/sub-01_ses-a_hemi-L_space-fsLR_den-32k_midthickness.surf.gii':
    'mid',
  'derivatives/prep/sub-01/ses-a/anat/sub-01_ses-a_hemi-L_space-fsLR_den-32k_pial.surf.gii':
    'pial',
  'derivatives/prep/sub-01/ses-a/func/sub-01_ses-a_task-rest_run-01_desc-confounds_timeseries.tsv':
    'x\n1\n',
  'derivatives/prep/sub-01/ses-a/func/sub-01_ses-a_task-rest_run-01_space-MNI_desc-preproc_bold.nii.gz':
    'bold mni'
}

export async function addFile(root: string, path: string, text: string) {
  await mkdir(dirname(join(root, path)), { recursive: true })
  await writeFile(join(root, path), path.endsWith('.gz') ? gzipSync(text) : text)
}

export async function createDataset() {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'brainshow-bids-')))
  for (const [path, text] of Object.entries(contents))
    await addFile(root, path, text)
  return { root, remove: () => rm(root, { recursive: true, force: true }) }
}
