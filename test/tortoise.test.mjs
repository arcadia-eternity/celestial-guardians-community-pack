import assert from 'node:assert/strict'
import { before, after, test } from 'node:test'
import { AttackTargetOpinion, cancelled, nextTurn, prepareContentPack, setGlobalLogger } from '@arcadia-eternity/content-sdk/testing'

const ns = 'celestial-guardians-community:'
const move = name => ns + 'skill_' + name
const mark = name => ns + 'mark_' + name
let project
setGlobalLogger({ debug() {}, info() {}, warn() {}, error() {} })
before(async () => { project = await prepareContentPack(process.cwd(), { environmentId: 'baseline' }) }, { timeout: 180000 })
after(async () => { await project?.dispose() })

async function pair(t, skills, { fast = false, reserve = false, rivalSkills = ['skill_chongzhuang'] } = {}) {
  const players = project.defaultPlayers()
  for (const [i, player] of players.entries()) {
    const template = player.team[0]
    player.team = [{
      ...template,
      name: i ? '对手' : '玄武',
      species: ns + 'pet_hadelasi',
      skills: i ? rivalSkills : skills.map(move),
      ability: mark('ability_beici'),
      emblem: mark('emblem_xuexi'),
      evs: { ...template.evs, spe: (i === 0) === fast ? 252 : 0 },
    }]
  }
  if (reserve) players[0].team.push({ ...players[0].team[0], id: undefined })
  const battle = await project.createBattle('tortoise-skills', { players, runtimeIds: true })
  const events = []
  battle.random = () => 0.5
  battle.registerListener(e => events.push(e))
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
    for (const [player, name] of [[a, left], [b, right]]) {
      if (name === 'switch') {
        const replacement = player.team.find(pet => pet !== player.activePet && pet.isAlive)
        assert.ok(replacement)
        assert.ok(battle.setSelection({ type: 'switch-pet', player: player.id, pet: replacement.id }))
      } else if (name) {
        const id = player === a ? move(name) : name
        const skill = player.activePet.skills.find(s => s.baseId === id)
        assert.ok(skill, id)
        assert.ok(battle.setSelection({ type: 'use-skill', player: player.id, skill: skill.id,
          target: skill.base.target ?? AttackTargetOpinion.opponent }))
      } else {
        player.setDisabledSelections(player.getAvailableSkills())
        assert.ok(battle.setSelection({ type: 'do-nothing', player: player.id }))
        player.setDisabledSelections([])
      }
    }
    await next
    return events.slice(start)
  }
  return { a, b, battle, round }
}

const active = (p, id) => p.marks.find(m => m.baseId === id && m.isActive)
const damage = events => events.filter(e => e.type === 'DAMAGE').map(e => e.data.result)

test('蜷缩滚刺从两击起算 计入双防强化并封顶五击', async t => {
  const { a, b, round } = await pair(t, ['quansuo', 'quansuogunci'])
  for (const expected of [2, 4, 5]) {
    a.currentRage = 100
    b.activePet.currentHp = b.activePet.stat.maxHp
    const hits = damage(await round('quansuogunci')).filter(r => r.origin.skillId === move('quansuogunci'))
    assert.equal(hits[0]?.origin.hitCount, expected)
    if (expected < 5) await round('quansuo')
  }
})

test('双方出手时先后顺序决定尖刺背甲反伤与鳞尾缠绕流血', async t => {
  for (const fast of [true, false]) {
    const { a, b, round } = await pair(t, ['jiancibeijia', 'linweichanrao'], { fast })
    a.currentRage = 100
    await round('jiancibeijia')
    assert.ok(active(a.activePet, mark('jiancibeijia')))
    const events = damage(await round('linweichanrao', 'skill_chongzhuang'))
    const incoming = events.find(r => r.origin.skillId === 'skill_chongzhuang')
    assert.ok(incoming)
    const reflected = events.find(r => r.origin.trigger === 'effect' && r.targetId === b.activePet.id &&
      r.origin.effectId?.includes('reflect-quarter-if-attacker-first'))
    assert.equal(reflected?.hpLoss ?? 0, fast ? 0 : Math.floor(incoming.hpLoss / 4))
    assert.equal(active(b.activePet, 'mark_liuxie')?.stack ?? 0, fast ? 0 : 50)
  }
})

test('元气转换治愈75点且降速只保留当回合 元气回荡只兑换一次', async t => {
  const { a, battle, round } = await pair(t, ['yuanqizhuanhuan', 'yuanqihuidang'])
  a.currentRage = 100
  a.activePet.currentHp = 100
  const before = a.activePet.stat.spe
  let speedDuringHeal
  battle.registerListener(e => {
    if (e.type === 'HEAL' && e.data.amount === 75) speedDuringHeal = a.activePet.stat.spe
  })
  const events = await round('yuanqizhuanhuan')
  assert.ok(events.some(e => e.type === 'HEAL' && e.data.amount === 75))
  assert.equal(speedDuringHeal, before - 75)
  assert.equal(a.activePet.stat.spe, before)
  await round('yuanqihuidang')
  assert.ok(active(a.activePet, mark('yuanqihuidang')))
  a.currentRage = 0
  const hit = damage(await round(undefined, 'skill_chongzhuang')).find(r => r.origin.skillId === 'skill_chongzhuang')
  assert.ok(hit.hpLoss > 0)
  assert.equal(Boolean(active(a.activePet, mark('yuanqihuidang'))), false)
  assert.equal(a.currentRage, a.activePet.stat.ragePerTurn + Math.floor(hit.hpLoss * 49 / a.activePet.stat.maxHp) + Math.floor(hit.hpLoss / 2))
})

test('玄武换下后队友受击不消耗元气回荡，换回后受击才消耗', async t => {
  const { a, round } = await pair(t, ['yuanqihuidang'], { reserve: true })
  const owner = a.activePet
  const id = mark('yuanqihuidang')
  a.currentRage = 100
  await round('yuanqihuidang')
  const stored = active(owner, id)
  assert.ok(stored)
  await round('switch', 'skill_chongzhuang')
  assert.equal(active(a.activePet, id), undefined)
  assert.equal(active(owner, id)?.id, stored.id)
  await round('switch')
  assert.equal(a.activePet, owner)
  assert.equal(active(owner, id)?.id, stored.id)
  await round(undefined, 'skill_chongzhuang')
  assert.equal(active(owner, id), undefined)
})

test('元气冲撞与煞气冲撞分别按扣费后的剩余和空白怒气追加暴击率', async t => {
  const { a, b, round } = await pair(t, ['yuanqichongzhuang', 'shaqichongzhuang'])
  for (const [skill, startingRage, critical] of [
    ['yuanqichongzhuang', 95, true], ['yuanqichongzhuang', 20, false],
    ['shaqichongzhuang', 95, false], ['shaqichongzhuang', 20, true],
  ]) {
    b.activePet.currentHp = b.activePet.stat.maxHp
    a.currentRage = startingRage
    const hit = damage(await round(skill)).find(r => r.origin.skillId === move(skill))
    assert.equal(hit?.intent.crit, critical)
  }
})

test('血袭只在小于100的出伤时生效 背刺在大于100的来袭时随机弱化一项攻击', async t => {
  const { a, b, battle, round } = await pair(t, ['yuanqichongzhuang', 'qiankundanuoyi'], {
    rivalSkills: [move('qiankundanuoyi'), 'skill_chongzhuang'],
  })
  a.currentRage = 20
  a.activePet.currentHp -= 80
  const small = await round('yuanqichongzhuang')
  const low = damage(small).find(r => r.origin.skillId === move('yuanqichongzhuang'))
  assert.ok(low.hpLoss > 0 && low.hpLoss < 100)
  assert.ok(small.some(e => e.type === 'HEAL' && e.data.target === a.activePet.id && e.data.amount === 30))
  b.currentRage = 100
  battle.random = () => 0
  const large = await round(undefined, move('qiankundanuoyi'))
  const high = damage(large).find(r => r.origin.skillId === move('qiankundanuoyi'))
  assert.ok(high.hpLoss > 100)
  assert.ok(active(b.activePet, 'stat_stage_atk_down'))
  assert.equal(Boolean(active(b.activePet, 'stat_stage_spa_down')), false)
  assert.equal(large.some(e => e.type === 'HEAL' && e.data.target === b.activePet.id), false)
})

test('尖颚撕咬按背甲增威 吮血背刺按实际扣血量吸取四分之一', async t => {
  const { a, b, round } = await pair(t, ['jiancibeijia', 'jianesiyao', 'shunxuebeici'])
  const loss = events => damage(events).find(r => r.targetId === b.activePet.id).hpLoss
  a.currentRage = 100
  const plain = loss(await round('jianesiyao'))
  await round('jiancibeijia')
  b.activePet.currentHp = b.activePet.stat.maxHp
  assert.ok(loss(await round('jianesiyao')) > plain)
  a.activePet.currentHp = 100
  const drained = await round('shunxuebeici')
  assert.ok(drained.some(e => e.type === 'HEAL' && e.data.target === a.activePet.id && e.data.amount === Math.floor(loss(drained) / 4)))
})

test('玄之净化清除敌方强化 玄云硬甲清除弱化并提供五回合异常免疫', async t => {
  const { a, b, battle, round } = await pair(t, ['xuanzhijinghua', 'xuanyunyingjia'], {
    fast: true, rivalSkills: [move('zhuangjia'), 'skill_zhongji'],
  })
  a.currentRage = b.currentRage = 100
  await round(undefined, move('zhuangjia'))
  assert.ok(active(b.activePet, 'stat_stage_atk_up'))
  await round('xuanzhijinghua')
  assert.equal(Boolean(active(b.activePet, 'stat_stage_atk_up')), false)
  battle.random = () => 0.01
  await round(undefined, 'skill_zhongji')
  assert.ok(active(a.activePet, 'stat_stage_def_down'))
  battle.random = () => 0.5
  await round('xuanyunyingjia')
  assert.equal(Boolean(active(a.activePet, 'stat_stage_def_down')), false)
  assert.ok(active(a.activePet, 'mark_mianyiyichang'))
  for (let remaining = 4; remaining > 0; remaining--) {
    assert.equal(active(a.activePet, 'mark_mianyiyichang').duration, remaining)
    await round()
  }
  assert.equal(Boolean(active(a.activePet, 'mark_mianyiyichang')), false)
})

test('尖刺背甲换场保留在原精灵身上', async t => {
  const { a, round } = await pair(t, ['jiancibeijia'], { reserve: true })
  const pet = a.activePet
  a.currentRage = 100
  await round('jiancibeijia')
  const shell = active(pet, mark('jiancibeijia'))
  assert.ok(shell)
  await round('switch')
  assert.equal(active(a.activePet, mark('jiancibeijia')), undefined)
  await round('switch')
  assert.equal(a.activePet, pet)
  assert.equal(active(pet, mark('jiancibeijia'))?.id, shell.id)
})
