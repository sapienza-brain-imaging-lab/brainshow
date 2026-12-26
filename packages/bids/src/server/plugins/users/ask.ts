import { createInterface } from 'node:readline/promises'
import { Writable } from 'node:stream'
import { text } from 'node:stream/consumers'

/** Asks for a new password in the terminal, without showing it, or reads the input */
export async function askPassword() {
  const { stdin, stderr } = process
  if (!stdin.isTTY) return (await text(stdin)).replace(/\r?\n$/, '')
  const silent = new Writable({ write: (_chunk, _encoding, done) => done() })
  const terminal = createInterface({
    input: stdin,
    output: silent,
    terminal: true
  })
  const ask = async (question: string) => {
    stderr.write(question)
    const answer = await terminal.question('')
    stderr.write('\n')
    return answer
  }
  // Ctrl+C
  terminal.on('SIGINT', () => process.exit(130))
  try {
    const password = await ask('Password: ')
    if ((await ask('Again: ')) !== password)
      throw new Error('The two passwords are different')
    return password
  } finally {
    terminal.close()
  }
}
