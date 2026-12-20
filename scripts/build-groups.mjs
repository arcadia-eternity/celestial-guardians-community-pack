import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parse } from 'yaml'

const dist = process.argv[2] ?? 'dist'
const { groups, relations } = parse(await readFile('content-groups.yaml', 'utf8'))
const { data } = JSON.parse(await readFile(join(dist, 'content.json'), 'utf8'))
const ids = data.species.map(s => s.id)
assert.deepEqual(groups.flatMap(g => g.species).sort(), ids.sort())
const edges = new Map(relations.map(r => [r.from, r]))
assert.equal(edges.size, relations.length)
assert.equal(edges.size, ids.length - groups.length)
for (const group of groups) {
  let previous = 0
  for (const [i, from] of group.species.slice(0, -1).entries()) {
    const edge = edges.get(from)
    assert.equal(edge.kind, 'evolution')
    assert.equal(edge.to, group.species[i + 1])
    assert.ok(Number.isInteger(edge.level) && edge.level > previous && edge.level <= 100)
    previous = edge.level
  }
}
await writeFile(join(dist, 'content-groups.json'), JSON.stringify({ groups, relations }) + '\n')
