import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const run = promisify(execFile)

export async function cleanup(key: string) {
  await run('uv', ['run', '--frozen', 'python', '-m', 'tests.cleanup', key])
}
