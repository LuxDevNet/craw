import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const read=(path:string)=>readFileSync(path,'utf8')
const json=(path:string)=>JSON.parse(read(path))
export function check(){for(const row of read('oujiji/direct-proof.jsonl').trim().split('\n')){const proof=JSON.parse(row);assert.equal(proof.exit,0);assert.equal(proof.node_modules,false);assert.ok(proof.records.length)}}
