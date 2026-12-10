import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { cancelled, nextTurn, prepareContentPack, setGlobalLogger } from '@arcadia-eternity/content-sdk/testing'

const ns = 'celestial-guardians-community:'
const move = name => ns + 'skill_' + name
const fright = ns + 'mark_danchanxinjing'
let project
setGlobalLogger({ debug() {}, info() {}, warn() {}, error() {} })
before(
  async () => {
    project = await prepareContentPack(process.cwd(), { environmentId: 'baseline' })
  },
  { timeout: 120000 },
)
after(async () => {
  await project?.dispose()
})

async function scenario(t, moves, opposingTiger = false) {
  const players = project.defaultPlayers()
  for (const player of players) player.team.splice(1)
  Object.assign(players[0].team[0], {
    species: ns + 'pet_taigewuci',
    name: '泰格伍茨',
    skills: moves.map(move),
    ability: ns + 'mark_ability_badao',
    emblem: ns + 'mark_emblem_boming',
  })
  Object.assign(players[1].team[0], {
    species: 'pet_xiuxiu',
    name: '休咻',
    skills: ['skill_qili', 'skill_lizhua'],
    ability: 'mark_ability_yanhuo',
    emblem: 'mark_emblem_nuhuo',
  })
  if (opposingTiger) {
    Object.assign(players[1].team[0], {
      species: ns + 'pet_taigewuci',
      name: '泰格伍茨',
      skills: [move('huxiao')],
      ability: ns + 'mark_ability_badao',
      emblem: ns + 'mark_emblem_boming',
    })
  }
  const battle = await project.createBattle('white-tiger', { players, runtimeIds: true })
  const failures = []
  let events = []
  battle.registerListener(event => {
    if (['EFFECT_APPLY_FAIL', 'ERROR'].includes(event.type)) failures.push(event.data)
    events.push(event)
  })
  const running = battle.startBattle().catch(cancelled)
  await battle.waitForInputReady()
  const { playerA: a, playerB: b } = battle
  b.activePet.currentHp = 5000000
  battle.random = () => 0.5
  t.after(async () => {
    await battle.cleanup()
    await running
    assert.deepEqual(failures, [])
  })
  async function round(left, right) {
    events = []
    const next = nextTurn(battle)
    for (const [p, id] of [
      [a, left && move(left)],
      [b, right],
    ]) {
      let action
      if (id) {
        const s = p.activePet.skills.find(skill => skill.baseId === id)
        assert.ok(s, id)
        action = { type: 'use-skill', player: p.id, skill: s.id, target: s.base.target ?? 'opponent' }
      } else {
        p.setDisabledSelections(p.getAvailableSkills())
        action = { type: 'do-nothing', player: p.id }
      }
      assert.equal(battle.setSelection(action), true, JSON.stringify(action))
      if (!id) p.setDisabledSelections([])
    }
    await next
    return events
  }
  return { a, b, battle, round }
}
const data = (events, type) => events.filter(e => e.type === type).map(e => e.data)
const effectRage = (events, player) =>
  data(events, 'RAGE_CHANGE')
    .filter(e => e.player === player.id && e.reason === 'effect')
    .map(e => e.after - e.before)
const marked = (pet, id) => pet.marks.find(m => m.baseId === id && m.isActive)

test('霸道在首回合抢先命中 胆颤心惊阻止暴击并持续五回合', async t => {
  const { a, b, battle, round } = await scenario(t, ['baqi', 'huxiao', 'siken'])
  a.activePet.attributeSystem.updateBaseValue('atk', 75)
  a.activePet.attributeSystem.updateBaseValue('spa', 75)
  a.activePet.attributeSystem.updateBaseValue('spe', 1)
  a.activePet.attributeSystem.updateBaseValue('accuracy', 1)
  battle.random = () => 0.99
  const entry = await round('baqi', 'skill_qili')
  assert.deepEqual(
    data(entry, 'SKILL_USE').map(e => e.user),
    [a.activePet.id, b.activePet.id],
  )
  assert.ok(marked(b.activePet, fright))
  assert.equal(data(entry, 'SKILL_MISS').length, 0)
  a.activePet.attributeSystem.updateBaseValue('accuracy', 100)
  b.activePet.attributeSystem.updateBaseValue('critRate', 100)
  battle.random = () => 0.5
  const second = await round('huxiao', 'skill_lizhua')
  assert.deepEqual(
    data(second, 'SKILL_USE').map(e => e.user),
    [b.activePet.id, a.activePet.id],
  )
  assert.equal(data(second, 'DAMAGE')[0].isCrit, false)
  assert.ok(marked(a.activePet, 'stat_stage_atk_up'))
  assert.ok(marked(a.activePet, 'stat_stage_def_up'))
  a.activePet.attributeSystem.updateBaseValue('accuracy', 1)
  battle.random = () => 0.99
  assert.equal(data(await round('siken'), 'SKILL_MISS').length, 0)
  await round()
  assert.ok(marked(b.activePet, fright))
  await round()
  await round()
  assert.equal(marked(b.activePet, fright), undefined)
  assert.equal(data(await round('siken'), 'SKILL_MISS').length, 1)
})

test('蓄怒蛮袭只在对手先出招后回复30怒气', async t => {
  const { a, b, round } = await scenario(t, ['xunumanxi'])
  await round()
  for (const [speed, rival, expected] of [
    [1, 'skill_qili', [30]],
    [999, 'skill_qili', []],
    [1, undefined, []],
  ]) {
    a.currentRage = 30
    a.activePet.attributeSystem.updateBaseValue('spe', speed)
    b.activePet.currentHp = b.activePet.stat.maxHp
    assert.deepEqual(effectRage(await round('xunumanxi', rival), a), expected)
  }
})

test('暴怒盘踞在支付前检查70点界限 按最大体力回复17%', async t => {
  const { a, b, round } = await scenario(t, ['baonupanju'])
  for (const [rage, heal] of [
    [70, false],
    [71, true],
  ]) {
    a.currentRage = rage
    a.activePet.currentHp = 100
    b.activePet.currentHp = b.activePet.stat.maxHp
    await round('baonupanju')
    assert.equal(a.activePet.currentHp, 100 + (heal ? Math.floor((a.activePet.stat.maxHp * 17) / 100) : 0))
  }
})

test('拼死一搏落空依然降至1体力 搏命回怒 已经1体力时失去先制', async t => {
  const { a, b, battle, round } = await scenario(t, ['pinsiyibo'])
  await round()
  a.activePet.attributeSystem.updateBaseValue('spe', 1)
  a.activePet.attributeSystem.updateBaseValue('accuracy', 1)
  battle.random = () => 0.99
  a.currentRage = 35
  let events = await round('pinsiyibo', 'skill_qili')
  assert.equal(data(events, 'SKILL_USE')[0].user, a.activePet.id)
  assert.equal(data(events, 'SKILL_MISS')[0].user, a.activePet.id)
  assert.equal(a.activePet.currentHp, 1)
  assert.deepEqual(effectRage(events, a), [30])
  events = await round('pinsiyibo', 'skill_qili')
  assert.equal(data(events, 'SKILL_USE')[0].user, b.activePet.id)
  assert.deepEqual(effectRage(events, a), [30])
})

test('野蛮缠斗把本回合实际受伤的35%加在同一次伤害上', async t => {
  const { a, b, round } = await scenario(t, ['yemanchandou'])
  await round()
  a.activePet.attributeSystem.updateBaseValue('spe', 1)
  async function hit(rival) {
    a.currentRage = b.currentRage = 50
    a.activePet.currentHp = a.activePet.stat.maxHp
    b.activePet.currentHp = b.activePet.stat.maxHp
    return data(await round('yemanchandou', rival), 'DAMAGE')
  }
  const [ordinary] = await hit('skill_qili')
  const [incoming, counter] = await hit('skill_lizhua')
  assert.equal(incoming.target, a.activePet.id)
  assert.equal(counter.target, b.activePet.id)
  assert.equal(counter.damage, ordinary.damage + Math.floor((incoming.result.hpLoss * 35) / 100))
  assert.equal((await hit())[0].damage, ordinary.damage)
})

test('变相突袭先出手时追加对方最大体力的13%并合并结算', async t => {
  const { a, b, round } = await scenario(t, ['bianxiangtuxi'])
  await round()
  async function strike(speed) {
    a.currentRage = b.currentRage = 60
    b.activePet.currentHp = b.activePet.stat.maxHp
    a.activePet.attributeSystem.updateBaseValue('spe', speed)
    const hits = data(await round('bianxiangtuxi', 'skill_qili'), 'DAMAGE')
    assert.equal(hits.length, 1)
    return hits[0].damage
  }
  const late = await strike(1)
  const first = await strike(999)
  assert.equal(first - late, Math.min(a.activePet.stat.maxHp, Math.floor((b.activePet.stat.maxHp * 13) / 100)))
})

test('利爪撕裂在胆颤心惊时具有100点下限', async t => {
  const { a, b, round } = await scenario(t, ['lizhaosilie', 'baqi'])
  a.activePet.attributeSystem.updateBaseValue('atk', 1)
  b.activePet.attributeSystem.updateBaseValue('def', 999)
  a.currentRage = 100
  const [before] = data(await round('lizhaosilie'), 'DAMAGE')
  assert.ok(before.damage < 100)
  await round('baqi')
  b.activePet.currentHp = b.activePet.stat.maxHp
  const [after] = data(await round('lizhaosilie'), 'DAMAGE')
  assert.equal(after.damage, 100)
})

test('霸天虎啸击在攻击命中时施加50点流血', async t => {
  const { a, b, battle, round } = await scenario(t, ['batianhuxiaoji'])
  a.currentRage = 100
  a.activePet.attributeSystem.updateBaseValue('atk', 1)
  a.activePet.attributeSystem.updateBaseValue('spa', 1)
  battle.random = () => 0.05
  await round('batianhuxiaoji')
  assert.equal(marked(b.activePet, 'mark_liuxie')?.stack, 50)
})

test('亡命追击在严格低于四分之一体力时威力翻倍', async t => {
  const { a, b, round } = await scenario(t, ['wangmingzhuiji'])
  a.activePet.attributeSystem.updateBaseValue('maxHp', 400)
  a.activePet.attributeSystem.updateBaseValue('atk', 100)
  const damage = []
  for (const hp of [101, 100, 99]) {
    a.activePet.currentHp = hp
    a.currentRage = 80
    b.activePet.currentHp = b.activePet.stat.maxHp
    damage.push(data(await round('wangmingzhuiji'), 'DAMAGE')[0].damage)
  }
  assert.equal(damage[0], damage[1])
  assert.ok(damage[2] > damage[1] * 1.8)
})

test('猛虎意志阻止弱化 嗜血搏击按实际扣除的体力恢复四分之一', async t => {
  const { a, b, battle, round } = await scenario(t, ['menghuyizhi', 'shixueboji'])
  a.currentRage = 100
  battle.random = () => 0.01
  await round('menghuyizhi', 'skill_lizhua')
  assert.ok(marked(a.activePet, 'mark_mianyiruohua'))
  assert.equal(marked(a.activePet, 'stat_stage_atk_down'), undefined)
  a.activePet.currentHp = 30
  b.activePet.currentHp = b.activePet.stat.maxHp
  battle.random = () => 0.5
  const [hit] = data(await round('shixueboji'), 'DAMAGE')
  assert.equal(a.activePet.currentHp, 30 + Math.floor(hit.result.hpLoss / 4))
})

test('奋力迫击仅在胆颤心惊时无视尚存的物防强化', async t => {
  const { a, b, round } = await scenario(t, ['fenlipoji', 'baqi'], true)
  a.activePet.attributeSystem.updateBaseValue('atk', 190)
  a.activePet.attributeSystem.updateBaseValue('spa', 90)
  async function strike() {
    a.currentRage = 80
    b.activePet.currentHp = b.activePet.stat.maxHp
    return data(await round('fenlipoji'), 'DAMAGE')[0].damage
  }
  const baseline = await strike()
  await round(undefined, move('huxiao'))
  assert.ok(marked(b.activePet, 'stat_stage_def_up'))
  assert.ok((await strike()) < baseline)
  await round('baqi')
  assert.equal(await strike(), baseline)
  assert.ok(marked(b.activePet, 'stat_stage_def_up'))
})
