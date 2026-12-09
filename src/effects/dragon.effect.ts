import {
  conditions,
  contexts,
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

function stages(pet: Pet | undefined, direction: 'up' | 'down') {
  return pet?.marks.reduce((total, mark) => {
    const counts = mark.isActive && !mark.isSuppressed &&
      mark.baseId.startsWith('stat_stage_') && mark.baseId.endsWith('_' + direction)
    return counts ? total + mark.stack : total
  }, 0) ?? 0
}

function hasMark(pet: Pet | undefined, id: string) {
  return pet?.marks.some(mark => mark.baseId === id && mark.isActive && !mark.isSuppressed)
}

function addTargetMark(ctx: Frame<T.OnHit>, content: EffectModuleContext, id: string,
  options?: { stack?: number; duration?: number }) {
  if (!conditions.selfUsesSkill(ctx) || !ctx.parent.actualTarget) return
  const mark = content.marks.get(id as baseMarkId)
  if (!mark) throw new Error('Missing mark ' + id)
  ops.addMark(mark, options)(ctx, [ctx.parent.actualTarget])
}

@effect({ id: 'reduce-incoming-damage-while-weakened', sourceKind: 'petMark' })
export class ReduceIncomingDamageWhileWeakened {
  @on(T.OnBeforeCalculateDamage)
  static reduce(ctx: Frame<T.OnBeforeCalculateDamage>) {
    if (conditions.selfBeDamaged(ctx) && stages(ctx.parent.target, 'down') > 0)
      ops.modifyDamage({ percent: -20, delta: 0 })(ctx, [ctx.parent])
  }
}

@effect({ id: 'boost-damage-against-strengthened', sourceKind: 'petMark' })
export class BoostDamageAgainstStrengthened {
  @on(T.OnBeforeCalculateDamage)
  static boost(ctx: Frame<T.OnBeforeCalculateDamage>) {
    const owner = ctx.read(targets.ownerPet.first())
    if (owner && ctx.read(targets.damageOriginPet.first()) === owner && owner.owner !== ctx.parent.target.owner &&
        stages(ctx.parent.target, 'up') > 0)
      ops.modifyDamage({ percent: 15, delta: 0 })(ctx, [ctx.parent])
  }
}

@effect({ id: 'increase-non-climax-rage-cost', sourceKind: 'petMark' })
export class IncreaseNonClimaxRageCost {
  @on(T.BeforeUseSkillCheck)
  static cost(ctx: Frame<T.BeforeUseSkillCheck>) {
    if (conditions.ownerUsesSkill(ctx) && ctx.parent.category !== 'Climax')
      contexts.skillUse.property('rage').apply(ops.add(5))(ctx)
  }
}

@effect({ id: 'lower-attacks-on-next-critical', sourceKind: 'petMark' })
export class LowerAttacksOnNextCritical {
  @on(T.BeforeHit)
  static weaken(ctx: Frame<T.BeforeHit>) {
    if (!conditions.ownerUsesSkill(ctx) || !ctx.parent.crit || ctx.parent.category === 'Status') return
    ops.changeStatStage('atk', -1)(ctx, [ctx.parent.pet])
    ops.changeStatStage('spa', -1)(ctx, [ctx.parent.pet])
    targets.sourceMark.apply(ops.removeMark())(ctx)
  }
}

@effect({ id: 'apply-burden', sourceKind: 'skill' })
export class ApplyBurden {
  @on(T.OnHit)
  static apply(ctx: Frame<T.OnHit>, content: EffectModuleContext) {
    addTargetMark(ctx, content, content.id('mark_fudan'))
  }
}

@effect({ id: 'power-plus-40-against-burden', sourceKind: 'skill' })
export class PowerPlusFortyAgainstBurden {
  @on(T.BeforeHit)
  static boost(ctx: Frame<T.BeforeHit>, content: EffectModuleContext) {
    if (conditions.selfUsesSkill(ctx) && hasMark(ctx.parent.actualTarget, content.id('mark_fudan')))
      ops.addPower(40)(ctx, [ctx.parent])
  }
}

@effect({ id: 'apply-incitement', sourceKind: 'skill' })
export class ApplyIncitement {
  @on(T.OnHit)
  static apply(ctx: Frame<T.OnHit>, content: EffectModuleContext) {
    addTargetMark(ctx, content, content.id('mark_songyong'))
  }
}

@effect({ id: 'extra-hits-per-target-boost', sourceKind: 'skill' })
export class ExtraHitsPerTargetBoost {
  @on(T.AfterUseSkillCheck)
  static boost(ctx: Frame<T.AfterUseSkillCheck>) {
    if (!conditions.selfUsesSkill(ctx)) return
    const bonus = stages(ctx.parent.actualTarget, 'up')
    const hits = bonus === 0 ? 1 : bonus === 1 ? 2 : bonus === 2 ? 3 : 4
    ops.setMultihit(hits)(ctx, [ctx.parent])
  }
}

@effect({ id: 'lower-target-accuracy-25-three-turns', sourceKind: 'skill' })
export class LowerTargetAccuracy {
  @on(T.OnHit)
  static apply(ctx: Frame<T.OnHit>, content: EffectModuleContext) {
    addTargetMark(ctx, content, 'mark_mingzhongxiajiang_5_rounds', { stack: 25, duration: 3 })
  }
}

@effect({ id: 'power-per-weakening', sourceKind: 'skill' })
export class PowerPerWeakening {
  @on(T.BeforeHit)
  static boost(ctx: Frame<T.BeforeHit>) {
    if (conditions.selfUsesSkill(ctx))
      ops.addPower(30 * Math.min(4, stages(ctx.parent.pet, 'down')))(ctx, [ctx.parent])
  }
}

@effect({ id: 'guaranteed-hit-against-burden', sourceKind: 'skill' })
export class GuaranteedHitAgainstBurden {
  @on(T.AfterUseSkillCheck)
  static apply(ctx: Frame<T.AfterUseSkillCheck>, content: EffectModuleContext) {
    if (conditions.selfUsesSkill(ctx) && hasMark(ctx.parent.actualTarget, content.id('mark_fudan')))
      ops.setSureHit(1)(ctx, [ctx.parent])
  }
}

@effect({ id: 'confuse-five-percent', sourceKind: 'skill' })
export class ConfuseFivePercent {
  @on(T.OnHit)
  static apply(ctx: Frame<T.OnHit>, content: EffectModuleContext) {
    if (conditions.selfUsesSkill(ctx) && conditions.chance(5)(ctx))
      addTargetMark(ctx, content, 'mark_hunluan')
  }
}

@effect({ id: 'critical-rate-against-burden', sourceKind: 'skill' })
export class CriticalRateAgainstBurden {
  @on(T.AfterUseSkillCheck)
  static boost(ctx: Frame<T.AfterUseSkillCheck>, content: EffectModuleContext) {
    if (conditions.selfUsesSkill(ctx) && hasMark(ctx.parent.actualTarget, content.id('mark_fudan')))
      ops.addCritRate(35)(ctx, [ctx.parent])
  }
}

@effect({ id: 'rage-per-weakening', sourceKind: 'skill' })
export class RagePerWeakening {
  @on(T.OnHit)
  static gain(ctx: Frame<T.OnHit>) {
    if (conditions.selfUsesSkill(ctx))
      ops.addRage(20 * stages(ctx.parent.pet, 'down'))(ctx, [ctx.parent.origin])
  }
}

@effect({ id: 'priority-and-sure-hit-while-slowed', sourceKind: 'skill' })
export class PriorityAndSureHitWhileSlowed {
  @on(T.BeforeSort)
  static prioritize(ctx: Frame<T.BeforeSort>) {
    if (conditions.selfUsesSkill(ctx) && hasMark(ctx.parent.pet, 'stat_stage_spe_down'))
      contexts.skillUse.property('priority').apply(ops.add(1))(ctx)
  }
  @on(T.AfterUseSkillCheck)
  static aim(ctx: Frame<T.AfterUseSkillCheck>) {
    if (conditions.selfUsesSkill(ctx) && hasMark(ctx.parent.pet, 'stat_stage_spe_down'))
      ops.setSureHit(1)(ctx, [ctx.parent])
  }
}

@effect({ id: 'heal-owner-50', sourceKind: 'skill' })
export class HealOwnerFifty {
  @on(T.OnHit)
  static heal(ctx: Frame<T.OnHit>) {
    if (conditions.selfUsesSkill(ctx)) ops.heal(50)(ctx, [ctx.parent.pet])
  }
}
