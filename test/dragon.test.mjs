import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { cancelled, EffectTrigger as T, nextTurn, prepareContentPack, setGlobalLogger } from '@arcadia-eternity/content-sdk/testing'

const ns = 'celestial-guardians-community:'
const skill = id => id.startsWith('skill_') ? id : ns + 'skill_' + id
const mark = id => ns + 'mark_' + id
const liveMark = (pet, id) => pet.marks.find(mark => mark.baseId === id && mark.isActive)
let project
before(async () => { project = await prepareContentPack(process.cwd(), { environmentId: 'baseline' }) }, { timeout: 180000 })
after(async () => { await project?.dispose() })
setGlobalLogger({ debug() {}, info() {}, warn() {}, error() {} })

async function dragons(t, aMoves, bMoves, rival = {}) {
  const players = project.defaultPlayers()
  const template = players.flatMap(p => p.team).find(p => p.species === ns + 'pet_safeilong')
  assert.ok(template)
  for (const [index, moves] of [aMoves, bMoves].entries())
    players[index].team = [{ ...template, ...(index === 1 ? rival : {}), skills: moves.map(skill) }]
  const battle = await project.createBattle('celestial-dragon', { players, runtimeIds: true })
  const errors = []
  battle.registerListener(message => {
    if (message.type === 'EFFECT_APPLY_FAIL' || message.type === 'ERROR') errors.push(message)
  })
  const running = battle.startBattle().catch(cancelled)
  await battle.waitForInputReady()
  t.after(async () => {
    await battle.cleanup()
    await running
    assert.deepEqual(errors, [])
  })
  const { playerA: a, playerB: b } = battle
  // Keep accuracy and critical rolls reproducible; tests can choose a different sample per turn.
  let sample = 0.5
  battle.random = () => sample
  const casts = []
  const apply = battle.applyEffects.bind(battle)
  battle.applyEffects = (event, trigger, ...rest) => {
    const result = apply(event, trigger, ...rest)
    if (trigger === T.SkillUseEnd) casts.push(event)
    return result
  }
  async function round(left, right, roll = 0.5) {
    casts.length = 0
    sample = roll
    const next = nextTurn(battle)
    for (const [player, id] of [[a, left], [b, right]]) {
      if (id) {
        const move = player.activePet.skills.find(move => move.baseId === skill(id))
        assert.ok(move, id)
        assert.ok(battle.setSelection({ type: 'use-skill', player: player.id, skill: move.id, target: move.target }))
      } else {
        player.setDisabledSelections(player.getAvailableSkills())
        assert.ok(battle.setSelection({ type: 'do-nothing', player: player.id }))
        player.setDisabledSelections([])
      }
    }
    await next
    return casts.slice()
  }
  return { a, b, round }
}

test('负担 increases non-climax costs and enables the power, accuracy and critical bonuses', async t => {
  const { a, b, round } = await dragons(t,
    ['konghejianxiao', 'jieshituxi', 'suodingzhuiji', 'qiangshituxi'], ['panxuan_tegong', 'dakongyi'])
  a.currentRage = 100
  await round('konghejianxiao')
  assert.ok(liveMark(b.activePet, mark('fudan')))
  b.currentRage = b.maxRage
  const [climax] = await round(undefined, 'dakongyi')
  assert.equal(climax.rage, 100)
  const [buff] = await round(undefined, 'panxuan_tegong')
  assert.equal(buff.rage, 15)
  assert.ok(liveMark(b.activePet, 'stat_stage_spa_up'))
  b.activePet.currentHp = b.activePet.stat.maxHp
  await round('konghejianxiao')
  b.activePet.currentHp = b.activePet.stat.maxHp
  const [bonus] = await round('jieshituxi')
  assert.equal(bonus.power, 115)
  assert.ok(bonus.damageSummary.hits[0].trace.some(step =>
    step.kind === 'modifier' && step.id.includes('boost-damage-against-strengthened') && step.after > step.before))
  b.activePet.currentHp = b.activePet.stat.maxHp
  const [lock] = await round('suodingzhuiji')
  assert.ok(lock.hitOverrides.some(o => o.willHit))
  b.activePet.currentHp = b.activePet.stat.maxHp
  const [critical] = await round('qiangshituxi')
  assert.equal(critical.critRate, a.activePet.stat.critRate + 35)
})

test('怂恿 consumes only on a critical strike and its weakening increases power and rage', async t => {
  const { a, b, round } = await dragons(t, ['songyong', 'jufengshan'], ['jianyikongxi', 'xunubaofa'])
  await round('songyong')
  await round(undefined, 'jianyikongxi')
  assert.ok(liveMark(b.activePet, mark('songyong')))
  a.activePet.currentHp = a.activePet.stat.maxHp
  const [critical] = await round(undefined, 'jianyikongxi', 0.01)
  assert.equal(critical.crit, true)
  assert.equal(liveMark(b.activePet, mark('songyong')), undefined)
  for (const stat of ['atk', 'spa']) assert.equal(liveMark(b.activePet, 'stat_stage_' + stat + '_down')?.stack, 1)
  a.activePet.currentHp = a.activePet.stat.maxHp
  const [weakened] = await round(undefined, 'jianyikongxi')
  assert.equal(weakened.power, 145)
  a.activePet.currentHp = a.activePet.stat.maxHp
  b.currentRage = 20
  await round(undefined, 'xunubaofa')
  assert.ok(b.currentRage >= 55)
  await round('jufengshan')
  assert.equal(liveMark(b.activePet, 'mark_mingzhongxiajiang_5_rounds')?.stack, 25)
  b.activePet.currentHp = b.activePet.stat.maxHp
  const [mitigated] = await round('songyong')
  assert.ok(mitigated.damageSummary.hits[0].trace.some(step =>
    step.kind === 'modifier' && step.id.includes('reduce-incoming-damage-while-weakened') && step.after < step.before))
})

test('武装 supplies two stages for 强攻连袭 and 闪翼偷袭 restores 50 HP', async t => {
  const { a, b, round } = await dragons(t, ['qianggonglianxi', 'shanyitouxi'], ['wuzhuang'])
  await round(undefined, 'wuzhuang')
  for (const stat of ['spa', 'def']) assert.equal(liveMark(b.activePet, 'stat_stage_' + stat + '_up')?.stack, 1)
  const [multi] = await round('qianggonglianxi')
  assert.equal(multi.multihitResult, 3)
  a.activePet.currentHp = 70
  b.activePet.currentHp = b.activePet.stat.maxHp
  await round('shanyitouxi')
  assert.equal(a.activePet.currentHp, 120)
})

test('低空突袭 gains priority and guaranteed accuracy when its user has a speed reduction', async t => {
  const { a, b, round } = await dragons(t, ['dikongtuxi'], ['skill_chanrao'], {
    species: 'pet_teluyi', ability: 'mark_ability_senlin', emblem: 'mark_emblem_zhufu',
  })
  a.currentRage = a.maxRage
  b.currentRage = b.maxRage
  const [normal] = await round('dikongtuxi')
  assert.ok(!normal.hitOverrides.some(o => o.willHit))
  b.currentRage = b.maxRage
  await round(undefined, 'skill_chanrao')
  assert.ok(liveMark(a.activePet, 'stat_stage_spe_down'))
  a.currentRage = a.maxRage
  b.currentRage = b.maxRage
  b.activePet.currentHp = b.activePet.stat.maxHp
  const [priority] = await round('dikongtuxi', 'skill_chanrao')
  assert.equal(priority.pet, a.activePet)
  assert.ok(priority.hitOverrides.some(o => o.willHit))
})
