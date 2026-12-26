import { readFile } from 'node:fs/promises'
import { type AccessPlugin, NotAuthenticated } from '../src/server'

export const PUBLIC_FILE = 'access_public'
export const SUBJECT_FILE = 'access_subject'

/** The header is "Secret <subject>": the file tells which one can be seen */
export default (): AccessPlugin<{ secret: string }> => ({
  name: 'test',
  policies: [
    {
      kind: 'public',
      description: 'Everybody',
      unlisted: true,
      file: PUBLIC_FILE,
      read: async () => () => ({})
    },
    {
      kind: 'subject',
      description: 'One subject',
      file: SUBJECT_FILE,
      async read(path) {
        const subject = (await readFile(path, 'utf8')).trim()
        return (identity) =>
          identity?.secret === subject ? { subject } : undefined
      }
    }
  ],
  identify({ authorization }) {
    const secret = /^Secret (.+)$/.exec(authorization ?? '')?.[1]
    return secret ? { secret } : undefined
  },
  verify(_, subjects) {
    if (subjects.length !== 1) throw new NotAuthenticated('Wrong secret')
  }
})
