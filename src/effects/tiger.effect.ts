import {
  conditions,
  contexts,
  defineEffectState,
  effect,
  EffectTrigger as T,
  on,
  ops,
  targets,
  type baseMarkId,
  type EffectModuleContext,
  type NativeEffectContext as Frame,
  type Pet,
} from '@arcadia-eternity/content-sdk'

const frightId = 'mark_danchanxinjing'
function frightened(pet: Pet | undefined, content: EffectModuleContext) {
  return pet?.marks.some(m => m.baseId === content.id(frightId) && m.isActive && !m.isSuppressed)
}
const afterOpponent = conditions.all(conditions.lastSkillThisTurn, conditions.not(conditions.firstSkillThisTurn))

@effect({ id: 'apply-fright-for-five-rounds', sourceKind: 'skill' })
export class ApplyFright {
  @on(T.OnHit)
  static apply(ctx: Frame<T.OnHit>, content: EffectModuleContext) {
    if (!conditions.selfUsesSkill(ctx) || !ctx.parent.actualTarget) return
    const mark = content.marks.get(content.id(frightId) as baseMarkId)
    if (!mark) throw new Error('Missing ' + frightId)
    ops.addMark(mark)(ctx, [ctx.parent.actualTarget])
  }
}

@effect({ id: 'force-incoming-attacks-to-hit-and-prevent-crits', sourceKind: 'petMark' })
export class Fright {
  @on(T.AfterUseSkillCheck)
  static restrict(ctx: Frame<T.AfterUseSkillCheck>) {
    if (ctx.parent.category === 'Status') return
    if (conditions.ownerIsSkillTarget(ctx)) ops.setSureHit(99)(ctx, [ctx.parent])
    if (conditions.ownerUsesSkill(ctx)) ops.setSureNoCrit(99)(ctx, [ctx.parent])
  }
}

@effect({ id: 'bonus-thirteen-percent-target-hp-when-first', sourceKind: 'skill' })
export class FirstStrikeHealthBonus {
  @on(T.OnBeforeCalculateDamage)
  static boost(ctx: Frame<T.OnBeforeCalculateDamage>) {
    if (!conditions.selfUsesSkill(ctx) || ctx.parent.origin.trigger === 'effect' || !conditions.firstSkillThisTurn(ctx))
      return
    const actor = ctx.read(targets.damageOriginPet.first())
    if (actor) {
      const amount = Math.min(actor.stat.maxHp, Math.floor((ctx.parent.target.stat.maxHp * 13) / 100))
      ops.modifyDamage({ percent: 0, delta: amount })(ctx, [ctx.parent])
    }
  }
}

@effect({ id: 'increase-attack-against-fright', sourceKind: 'skill' })
export class BoostAttackAgainstFright {
  @on(T.BeforeHit)
  static boost(ctx: Frame<T.BeforeHit>, content: EffectModuleContext) {
    if (conditions.selfUsesSkill(ctx) && frightened(ctx.read(targets.opponentActive.first()), content))
      ops.changeStatStage('atk', 1)(ctx, [ctx.parent.pet])
  }
}

@effect({ id: 'gain-thirty-rage-when-last', sourceKind: 'skill' })
export class RestoreRageAfterOpponent {
  @on(T.OnHit)
  static gain(ctx: Frame<T.OnHit>) {
    if (conditions.selfUsesSkill(ctx) && afterOpponent(ctx)) ops.addRage(30)(ctx, [ctx.parent.origin])
  }
}

const damageTaken = defineEffectState({
  id: 'celestial-guardians-community:direct-damage-taken-this-round',
  type: 'number',
  default: 0,
})

@effect({ id: 'add-thirty-five-percent-incoming-damage-when-last', sourceKind: 'skill' })
export class ReturnDamageAfterOpponent {
  @on(T.TurnStart)
  static reset(ctx: Frame<T.TurnStart>) {
    ctx.ops.setEffectState(damageTaken, 0)
  }

  @on(T.OnDamage)
  static receive(ctx: Frame<T.OnDamage>) {
    if (
      conditions.selfBeDamaged(ctx) &&
      ctx.parent.origin.trigger !== 'effect' &&
      ctx.read(targets.damageOriginPet.first()) === ctx.read(targets.opponentActive.first())
    ) {
      ctx.ops.setEffectState(damageTaken, ctx.getEffectState(damageTaken) + (ctx.parent.result?.hpLoss ?? 0))
    }
  }

  @on(T.OnBeforeCalculateDamage)
  static boost(ctx: Frame<T.OnBeforeCalculateDamage>) {
    if (conditions.selfUsesSkill(ctx) && ctx.parent.origin.trigger !== 'effect' && afterOpponent(ctx))
      ops.modifyDamage({ percent: 0, delta: Math.floor((ctx.getEffectState(damageTaken) * 35) / 100) })(ctx, [
        ctx.parent,
      ])
  }
}

@effect({ id: 'minimum-hundred-damage-against-fright', sourceKind: 'skill' })
export class DamageFloorAgainstFright {
  @on(T.OnBeforeCalculateDamage)
  static apply(ctx: Frame<T.OnBeforeCalculateDamage>, content: EffectModuleContext) {
    if (
      conditions.selfUsesSkill(ctx) &&
      ctx.parent.origin.trigger !== 'effect' &&
      frightened(ctx.parent.target, content)
    )
      ops.setDamageThreshold({ min: 100 })(ctx, [ctx.parent])
  }
}

@effect({ id: 'ignore-defense-boosts-against-fright', sourceKind: 'skill' })
export class IgnoreDefenseAgainstFright {
  @on(T.BeforeHit)
  static ignore(ctx: Frame<T.BeforeHit>, content: EffectModuleContext) {
    if (conditions.selfUsesSkill(ctx) && frightened(ctx.parent.actualTarget, content))
      ops.setIgnoreStageStrategy('positive')(ctx, [ctx.parent])
  }
}

@effect({ id: 'ten-percent-bleed-fifty', sourceKind: 'skill' })
export class ChanceToBleed {
  @on(T.OnHit)
  static apply(ctx: Frame<T.OnHit>, content: EffectModuleContext) {
    if (!conditions.selfUsesSkill(ctx) || !ctx.parent.actualTarget || !conditions.chance(10)(ctx)) return
    const bleed = content.marks.get('mark_liuxie' as baseMarkId)
    if (!bleed) throw new Error('Missing mark_liuxie')
    ops.addMark(bleed, { stack: 50 })(ctx, [ctx.parent.actualTarget])
  }
}

@effect({ id: 'double-power-below-quarter-health', sourceKind: 'skill' })
export class DoublePowerBelowQuarter {
  @on(T.BeforeHit)
  static boost(ctx: Frame<T.BeforeHit>) {
    const pet = ctx.parent.pet
    if (conditions.selfUsesSkill(ctx) && pet.currentHp * 4 < pet.stat.maxHp) ops.amplifyPower(2)(ctx, [ctx.parent])
  }
}

const rageAtAttempt = defineEffectState({
  id: 'celestial-guardians-community:rage-before-skill-cost',
  type: 'number',
  default: 0,
})

@effect({ id: 'heal-seventeen-percent-above-seventy-rage', sourceKind: 'skill' })
export class HealAtHighRage {
  @on(T.OnSkillAttempt)
  static record(ctx: Frame<T.OnSkillAttempt>) {
    if (conditions.selfUsesSkill(ctx)) ctx.ops.setEffectState(rageAtAttempt, ctx.parent.origin.currentRage)
  }
  @on(T.OnHit)
  static heal(ctx: Frame<T.OnHit>) {
    if (conditions.selfUsesSkill(ctx) && ctx.getEffectState(rageAtAttempt) > 70)
      ops.heal(Math.floor((ctx.parent.pet.stat.maxHp * 17) / 100))(ctx, [ctx.parent.pet])
  }
}

@effect({ id: 'priority-above-one-hp-and-drop-to-one', sourceKind: 'skill' })
export class SacrificeToOneHp {
  @on(T.BeforeSort)
  static priority(ctx: Frame<T.BeforeSort>) {
    if (conditions.selfUsesSkill(ctx) && ctx.parent.pet.currentHp > 1)
      contexts.skillUse.property('priority').apply(ops.add(1))(ctx)
  }

  @on(T.AfterUseSkillCheck)
  static sacrifice(ctx: Frame<T.AfterUseSkillCheck>) {
    if (conditions.selfUsesSkill(ctx) && ctx.parent.pet.currentHp > 1)
      targets.ownerPet.property('currentHp').apply(ops.assign(1))(ctx)
  }
}

const firstRound = defineEffectState({
  id: 'celestial-guardians-community:first-round-after-entry',
  type: 'number',
  default: -1,
})

@effect({ id: 'priority-and-sure-hit-on-entry-round', sourceKind: 'petMark' })
export class PriorityAndAccuracyOnEntry {
  @on(T.OnBattleStart)
  static start(ctx: Frame<T.OnBattleStart>) {
    if (conditions.ownerIsActive(ctx)) ctx.ops.setEffectState(firstRound, ctx.parent.currentTurn + 1)
  }
  @on(T.OnOwnerSwitchIn)
  static enter(ctx: Frame<T.OnOwnerSwitchIn>) {
    ctx.ops.setEffectState(firstRound, ctx.parent.battle.currentTurn + 1)
  }
  @on(T.BeforeSort)
  static priority(ctx: Frame<T.BeforeSort>) {
    if (conditions.ownerUsesSkill(ctx) && ctx.getEffectState(firstRound) === ctx.parent.battle.currentTurn)
      contexts.skillUse.property('priority').apply(ops.add(1))(ctx)
  }
  @on(T.AfterUseSkillCheck)
  static accuracy(ctx: Frame<T.AfterUseSkillCheck>) {
    if (conditions.ownerUsesSkill(ctx) && ctx.getEffectState(firstRound) === ctx.parent.battle.currentTurn)
      ops.setSureHit(1)(ctx, [ctx.parent])
  }
}

@effect({ id: 'gain-thirty-rage-at-one-hp', sourceKind: 'petMark' })
export class GainRageAtOneHp {
  @on(T.TurnEnd)
  static gain(ctx: Frame<T.TurnEnd>) {
    const owner = ctx.read(targets.ownerPet.first())
    if (owner?.currentHp === 1 && conditions.ownerIsActive(ctx)) ops.addRage(30)(ctx, [owner])
  }
}
