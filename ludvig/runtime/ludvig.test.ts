import { validate } from './validate.ts'
if (process.env.VITEST) {
  const { test } = await import('vitest')
  test('Craw theme registry matches browser output',()=>{validate()})
} else {
  const { test } = await import('node:test')
  test('Craw theme registry matches browser output',()=>{validate()})
}
