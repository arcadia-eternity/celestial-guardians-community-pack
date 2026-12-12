import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const read = async path => JSON.parse(await readFile(new URL(path, import.meta.url), 'utf8'))

test('推荐配置装备所属精灵的纹章', async () => {
  const { data } = await read('../dist/content.json')
  assert.ok(data.presets.length)
  for (const preset of data.presets) {
    const pet = data.species.find(row => `celestial-guardians-community:${row.id}` === preset.species)
    const { projectId, id } = pet.emblem[0].$ref
    assert.equal(preset.fields.emblem, `${projectId}:${id}`, preset.id)
  }
})

test('进化形态继承已学招式并解锁自己的技能', async () => {
  const { data } = await read('../dist/content.json')
  const byNumber = new Map(data.species.map(pet => [pet.num, pet]))
  for (const first of [361, 379, 416, 535]) {
    for (const next of [first + 1, first + 2]) {
      const parent = byNumber.get(next - 1)
      const child = byNumber.get(next)
      assert.ok(parent && child, String(next))
      const lookup = new Map(child.learnable_skills.map(move => [JSON.stringify(move.skill_id), move]))
      assert.equal(lookup.size, child.learnable_skills.length)
      for (const move of parent.learnable_skills) {
        assert.deepEqual(lookup.get(JSON.stringify(move.skill_id)), move)
      }
      assert.ok(child.learnable_skills.length > parent.learnable_skills.length)
      assert.deepEqual(child.ability, parent.ability)
      assert.deepEqual(child.emblem, parent.emblem)
    }
    const finalMoves = byNumber.get(first + 2).learnable_skills
    assert.ok(finalMoves.some(move => move.level === 60 && !move.hidden))
    assert.deepEqual(finalMoves.filter(move => move.hidden).map(move => move.level), [60, 60, 60, 60])
  }
})

test('每个普通形态可解析头像、立绘、叫声和战斗动画', async () => {
  const { data } = await read('../dist/content.json')
  const { bindings, resources } = await read('../dist/presentation.json')
  const local = new Map(resources.map(resource => [resource.id, resource]))
  const bySpecies = new Map(bindings.filter(binding => binding.target.kind === 'species').map(binding => [binding.target.id, binding]))
  for (const resource of resources) {
    assert.equal(resource.kind, 'http', resource.id)
    assert.match(resource.source, /^https:\/\//)
    assert.match(resource.sha256, /^[a-f0-9]{64}$/)
  }
  for (const pet of data.species) {
    const binding = bySpecies.get(pet.id)
    assert.equal(binding.battle.renderer, 'seer2-swf')
    for (const [ref, mime] of [[binding.icon, 'image/png'], [binding.portrait, 'image/png'], [binding.cry, 'audio/mpeg'], [binding.battle.source, 'application/x-shockwave-flash']]) {
      assert.equal(local.get(ref)?.mime, mime, pet.id)
    }
    assert.equal(binding.battle.fallback, binding.portrait)
  }
})
