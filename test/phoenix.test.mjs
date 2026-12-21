import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { cancelled, nextTurn, prepareContentPack, setGlobalLogger } from '@arcadia-eternity/content-sdk/testing'

const prefix = 'celestial-guardians-community:'
const move = name => prefix + 'skill_' + name
const mark = name => prefix + 'mark_' + name
let project
setGlobalLogger({ debug() {}, info() {}, warn() {}, error() {} })
before(async () => { project = await prepareContentPack(process.cwd(), { environmentId: 'baseline' }) }, { timeout: 180000 })
after(async () => { await project?.dispose() })

async function scenario(t, skills) {
  const players = project.defaultPlayers()
  Object.assign(players[0].team[0], {
    species: prefix + 'pet_ainiweiya', name: '艾妮维娅', skills: skills.map(move),
    ability: mark('ability_shenghuo'), emblem: mark('emblem_lingyan'),
  })
  Object.assign(players[1].team[0], {
    species: prefix + 'pet_hadelasi', name: '哈德拉斯', skills: ['skill_chongzhuang', move('quansuo')],
    ability: mark('ability_beici'), emblem: mark('emblem_xuexi'),
  })
  const battle = await project.createBattle('phoenix', { players, runtimeIds: true })
  const events = []
  battle.random = () => 0.5
  battle.registerListener(event => {
    events.push(event)
    if (event.type === 'FORCED_SWITCH') {
      for (const player of event.data.player)
        battle.setSelection(battle.getAvailableSelection(player).find(option => option.type === 'switch-pet'))
    }
    if (event.type === 'FAINT_SWITCH')
      battle.setSelection(battle.getAvailableSelection(event.data.player).find(option => option.type === 'do-nothing'))
  })
  const running = battle.startBattle().catch(cancelled)
  await battle.waitForInputReady()
  t.after(async () => {
    await battle.cleanup()
    await running
    assert.deepEqual(events.filter(e => ['EFFECT_APPLY_FAIL', 'ERROR'].includes(e.type)), [])
  })
  const { playerA: a, playerB: b } = battle
  async function round(left, right) {
    const start = events.length
    const next = nextTurn(battle)
    for (const [p, id] of [[a, left && move(left)], [b, right]]) {
      if (id) {
        const s = p.activePet.skills.find(s => s.baseId === id)
        assert.ok(s, id)
        assert.ok(battle.setSelection({ type: 'use-skill', player: p.id, skill: s.id, target: s.base.target ?? 'opponent' }))
      } else {
        p.setDisabledSelections(p.getAvailableSkills())
        assert.ok(battle.setSelection({ type: 'do-nothing', player: p.id }))
        p.setDisabledSelections([])
      }
    }
    await next
    return events.slice(start)
  }
  return { battle, a, b, round }
}
const has = (pet, id) => pet.marks.some(m => m.isActive && m.baseId === id)
const data = (events, type) => events.filter(e => e.type === type).map(e => e.data)

test('短连击落空时仍回复体力 怒气和强化只触发一次', async t => {
  const { battle, a, round } = await scenario(t, ['guixiumangzhong', 'liuxiuhuohui', 'zhenxiucaiwei', 'yanleiyu'])
  a.activePet.attributeSystem.updateBaseValue('accuracy', 1)
  battle.random = () => 0.99
  const original = battle.randomInt.bind(battle)
  let hits = 2
  battle.randomInt = (min,max) => min === 2 && max === 5 ? hits : original(min,max)
  for (const [count, healed] of [[4,false], [3,true]]) {
    hits = count
    a.currentRage = 100
    a.activePet.currentHp = 100
    const events = await round('guixiumangzhong')
    assert.equal(data(events, 'SKILL_MISS').length, count)
    assert.equal(a.activePet.currentHp, 100 + (healed ? Math.floor(a.activePet.stat.maxHp * 17 / 100) : 0))
  }
  for (const [id, stat] of [['liuxiuhuohui','spa'], ['zhenxiucaiwei','spe']]) {
    a.currentRage = 100
    await round(id)
    assert.ok(has(a.activePet, 'stat_stage_' + stat + '_up'))
  }
  a.currentRage = 45
  const events = await round('yanleiyu')
  assert.deepEqual(data(events, 'RAGE_CHANGE').filter(e => e.reason === 'effect' && e.player === a.id).map(e => e.after - e.before), [30])
})

test('张宿与翼宿仅在命中且少于四击时弱化对手', async t => {
  const { a,b,battle,round } = await scenario(t, ['zhangxiuzhiyan', 'yixiuchiyu'])
  const original = battle.randomInt.bind(battle)
  let hits = 2
  battle.randomInt = (lo, hi) => lo === 2 && hi === 5 ? hits : original(lo, hi)
  for (const [id,stat] of [['zhangxiuzhiyan','spe'],['yixiuchiyu','atk']]) {
    for (const [count, chance, applied] of [[2,0.99,false],[4,0.5,false],[3,0.5,true]]) {
      hits = count
      battle.random = () => chance
      a.currentRage = 100
      b.activePet.currentHp = b.activePet.stat.maxHp
      await round(id)
      assert.equal(has(b.activePet, 'stat_stage_' + stat + '_down'), applied)
    }
  }
})

test('生命焚化消耗低于半血的剩余体力 火翎怒放附加扣费后怒气值', async t => {
  const { a,b,round } = await scenario(t, ['shengmingfenhua','huolingnufang'])
  const pet = a.activePet
  const hp = Math.ceil(pet.stat.maxHp / 2)
  pet.currentHp = hp
  a.currentRage = 100
  await round('shengmingfenhua')
  assert.equal(pet.currentHp, hp)
  pet.currentHp = 100
  await round('shengmingfenhua')
  assert.equal(pet.currentHp, 1)
  a.currentRage = 75
  b.activePet.currentHp = b.activePet.stat.maxHp
  const events = await round('huolingnufang')
  const fixed = data(events,'DAMAGE').filter(hit => hit.result.origin.trigger === 'effect')
  assert.equal(fixed[0]?.result.hpLoss, 55)
})

test('六狱圣火焰的连击保留至下一次攻击 灵焰在攻击命中使对手烧伤', async t => {
  const { a,b,battle,round } = await scenario(t, ['liuyushenghuoyan','shenghuoling','chiyan'])
  a.currentRage = 100
  battle.random = () => 0
  await round('liuyushenghuoyan')
  const combo = mark('lianji_xiayicigongji')
  assert.ok(has(a.activePet, combo))
  assert.ok(has(b.activePet, 'mark_shaoshang'))
  a.currentRage = 100
  await round('shenghuoling')
  assert.ok(has(a.activePet, combo))
  battle.random = () => 0.5
  b.activePet.currentHp = b.activePet.stat.maxHp
  const attack = await round('chiyan')
  assert.equal(data(attack,'DAMAGE').find(e => e.result.origin.skillId === move('chiyan'))?.result.origin.hitCount, 2)
  assert.equal(has(a.activePet, combo), false)
})

test('火雀灵只在持有者造成暴击时使其烧伤', async t => {
  const { a,b,battle,round } = await scenario(t, ['huoqueling'])
  a.currentRage = 100
  await round('huoqueling')
  assert.ok(has(b.activePet, mark('huoqueling')))
  await round(undefined, 'skill_chongzhuang')
  assert.equal(has(b.activePet, 'mark_shaoshang'), false)
  battle.random = () => 0
  await round(undefined,'skill_chongzhuang')
  assert.ok(has(b.activePet, 'mark_shaoshang'))
})

test('井宿烈焰比较本回合双方实际造成的伤害', async t => {
  const { a,b,round } = await scenario(t, ['jingxiulieyan'])
  a.activePet.attributeSystem.updateBaseValue('spa', 1)
  a.currentRage = 100
  await round('jingxiulieyan')
  assert.equal(has(b.activePet, 'mark_shaoshang'), false)
  await round('jingxiulieyan', 'skill_chongzhuang')
  assert.ok(has(b.activePet, 'mark_shaoshang'))
})

test('圣火在战败时施加烧伤且只封锁对手一回合', async t => {
  const { a,b,round } = await scenario(t, ['chiyan'])
  a.activePet.currentHp = 1
  const previous = a.activePet.id
  await round(undefined, 'skill_chongzhuang')
  assert.notEqual(a.activePet.id, previous)
  assert.ok(has(b.activePet, 'mark_shaoshang'))
  const blocked = await round(undefined, move('quansuo'))
  assert.ok(data(blocked, 'SKILL_USE_FAIL').some(e => e.reason === 'disabled'))
  const normal = await round(undefined, move('quansuo'))
  assert.ok(data(normal, 'SKILL_USE').some(e => e.user === b.activePet.id))
})

test('张宿与翼宿首击落空后仍在首次命中时弱化一次', async t => {
  const { a, b, battle, round } = await scenario(t, ['zhangxiuzhiyan', 'yixiuchiyu'])
  const original = battle.randomInt.bind(battle)
  battle.randomInt = (lo, hi) => lo === 2 && hi === 5 ? 3 : original(lo, hi)
  battle.registerListener(event => {
    if (event.type === 'SKILL_MISS') battle.random = () => 0.5
  })
  for (const [id, stat] of [['zhangxiuzhiyan', 'spe'], ['yixiuchiyu', 'atk']]) {
    a.currentRage = 100
    b.activePet.currentHp = b.activePet.stat.maxHp
    battle.random = () => 0.99
    const events = await round(id)
    assert.equal(data(events, 'SKILL_MISS').length, 1)
    const drop = b.activePet.marks.find(m => m.baseId === 'stat_stage_' + stat + '_down')
    assert.equal(drop?.level, -1, id)
  }
})
