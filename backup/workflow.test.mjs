// @vitest-environment node
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'

const workflow = readFileSync('backup/daily.yml', 'utf8')

test('the backup job uses exactly the Supabase version the app is tested with', () => {
  const { version } = JSON.parse(readFileSync('package-lock.json', 'utf8')).packages['node_modules/@supabase/supabase-js']
  expect(workflow).toContain(`@supabase/supabase-js@${version}\n`)
})
test('cleaning up comes after the backup has been pushed, and only if that worked', () => {
  const [push, clean] = [workflow.indexOf('git push'), workflow.indexOf('--clean-up')]
  expect(push).toBeGreaterThan(0)
  expect(clean).toBeGreaterThan(push)
  const step = workflow.slice(workflow.lastIndexOf('- name:', clean), clean)
  expect(step).toMatch(/if: .*steps\.save\.outcome == 'success'/)
})
test('before anything else, the job stops unless its repository is private', () => {
  const [check, checkout] = [workflow.indexOf('--jq .private'), workflow.indexOf('actions/checkout')]
  expect(check).toBeGreaterThan(0)
  expect(checkout).toBeGreaterThan(check)
  const run = workflow.slice(workflow.indexOf('run: |', workflow.indexOf('GH_TOKEN')) + 6, workflow.lastIndexOf('- uses', checkout))
  const stops = (answer) => spawnSync('bash', ['-e', '-c', `gh() { ${answer}; }; ${run}`], { encoding: 'utf8', env: { ...process.env, GITHUB_REPOSITORY: 'a/b' } })
  expect(stops('echo true')).toMatchObject({ status: 0, stdout: '' })
  expect(stops('echo false').status).toBe(1)
  expect(stops('echo false').stdout).toMatch(/not private/)
  expect(stops('return 1').status).toBe(1)
  expect(stops('return 1').stdout).toMatch(/Could not check/)
})
