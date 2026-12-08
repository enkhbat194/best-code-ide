import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
const read = path => readFile(new URL('../../'+path, import.meta.url),'utf8')
test('PWA starts in AI chat and keeps 4B diagnostics outside main tabs',async()=>{
  const mission = await read('frontend/src/components/mission/MissionWorkspace.tsx')
  const settings = await read('frontend/src/components/settings/SettingsView.tsx')
  assert.match(mission,/useState<WorkspaceMode>\('chat'\)/)
  assert.doesNotMatch(mission,/Phase4BOwnerCloseout/)
  assert.match(settings,/<Phase4BOwnerCloseout \/>/)
})
test('repository AI bridge has explicit allowlist and approval boundaries',async()=>{
  const bridge = await read('frontend/src/lib/repoAgent.ts')
  const agent = await read('frontend/src/lib/localAgent.ts')
  const scope = bridge.slice(bridge.indexOf('export type AgentRepoAction'), bridge.indexOf('// Owner UI only;'))
  assert.doesNotMatch(scope,/['"](?:repository_commit|repository_push|repository_create_pull_request|approval_granted|deployment_start)['"]/)
  assert.match(scope,/window\.confirm/)
  assert.match(scope,/branch\.startsWith\('agent\/'\)/)
  assert.match(scope,/repository_stage_changes/)
  assert.match(agent,/runAgentRepoAction/)
  assert.match(agent,/Explicit file paths are required/)
})
