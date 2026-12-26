import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { prepareContentPack, setGlobalLogger } from '@arcadia-eternity/content-sdk/testing'
import { prepareSandboxContent } from '@arcadia-eternity/battle/sandbox/effects'
import { BattleStartPhase, TurnContext, UseSkillContext, SkillPhase } from '@arcadia-eternity/battle/engine'

const ns = 'celestial-guardians-community:'
let project, sandbox
before(async () => {
  setGlobalLogger({ debug() {}, info() {}, warn() {}, error: console.error })
  project = await prepareContentPack(process.cwd(), { environmentId: 'baseline' })
  sandbox = await prepareSandboxContent(project.environment.sandbox, {
    skillParameters: project.effectiveRules.skillParameters,
  })
})
after(async () => {
  sandbox?.dispose()
  await project?.dispose()
})

// Identical stats and unrelated abilities isolate the effect under test.
function setup(t, { move } = {}) {
  sandbox.beginSession()
  const stats = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 }
  const id = name => name.padEnd(21, '_')
  const member = (name, skill = 'skill_qili') => ({
    id: id(name),
    name,
    species: 'pet_dilan',
    skills: [skill],
    level: 100,
    nature: 'Hardy',
    ivs: stats,
    evs: stats,
  })
  const [a, b] = sandbox.content.parsePlayers([
    { name: 'A', team: [member('front'), member('rear', move ? ns + 'skill_' + move : undefined)] },
    { name: 'B', team: [member('target'), member('partner')] },
  ])
  const battle = sandbox.content.createBattle(a, b, {
    format: 'doubles',
    rngSeed: 201,
    timerConfig: { enabled: false },
  })
  const failures = []
  battle.registerListener(event => {
    if (['EFFECT_APPLY_FAIL', 'ERROR'].includes(event.type)) failures.push(event)
  })
  t.after(async () => {
    await battle.cleanup()
    sandbox.endSession()
    assert.deepEqual(failures, [])
  })
  assert.equal(battle.format, 'doubles', 'Expected a doubles battle')
  const [front, rear] = a.team
  const [target, partner] = b.team
  const turn = new TurnContext(battle)
  const run = phase => assert.equal(battle.phaseManager.run(phase).success, true)
  run(new BattleStartPhase(battle))
  function cast(pet = rear) {
    const skill = pet.skills[0]
    const use = new UseSkillContext(turn, pet.owner, pet, skill.target, skill)
    use.hitOverrides.push({ willHit: true, priority: 1000 })
    run(new SkillPhase(use))
    assert.ok(use.landedHitCount > 0)
    return use
  }
  return { front, rear, target, partner, battle, turn, run, cast }
}

for (const [frontRage, rearRage, heals] of [
  [20, 71, true],
  [80, 70, false],
]) {
  test('暴怒盘踞只按副位支付前的怒气判定回血 ' + rearRage, t => {
    const { front, rear, cast } = setup(t, { move: 'baonupanju' })
    front.currentRage = frontRage
    rear.currentRage = rearRage
    rear.currentHp = 100
    cast()
    assert.equal(rear.currentHp, 100 + (heals ? Math.floor((rear.stat.maxHp * 17) / 100) : 0))
    assert.equal(front.currentRage, frontRage)
  })
}
