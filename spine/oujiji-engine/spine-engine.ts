import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const read=(path:string)=>readFileSync(path,'utf8')
const json=(path:string)=>JSON.parse(read(path))
export function check(){assert.deepEqual(json('spine/spine.json'),json('spine/spine.yaml'));for(const path of Object.values(json('spine/spine.json').workflows) as string[])assert.ok(read(path))}
