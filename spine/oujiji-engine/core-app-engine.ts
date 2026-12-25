import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const read=(path:string)=>readFileSync(path,'utf8')
const json=(path:string)=>JSON.parse(read(path))
export function check(){for(const path of json('spine/modules/code.json'))assert.ok(read(path));assert.equal(json('wrangler.jsonc').routes[0].pattern,json('spine/spine.json').host);assert.match(read('.github/workflows/release.yml'),/runs-on: boat-small/)}
