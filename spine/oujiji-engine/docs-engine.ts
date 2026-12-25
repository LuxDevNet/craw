import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const read=(path:string)=>readFileSync(path,'utf8')
const json=(path:string)=>JSON.parse(read(path))
export function check(){for(const p of ['index.md','plan.md','objective.md','todo.md','issues.md','questions.md','changelog.csv','agents/spine.md','agents/ludvig.md','archive/stale-documentation.md','archive/completed-plans.md'])assert.ok(read('docs/'+p).trim())}
