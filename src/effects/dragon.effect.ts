import {
  defineCodeEffect,
  numberParam,
  conditions,
  contexts,
  effect,
  EffectTrigger as T,
  ops,
  targets,
  type baseMarkId,
  type EffectModuleContext,
  type NativeEffectContext as Frame,
  type Pet,
} from '@arcadia-eternity/content-sdk'

const combatStats = ['atk', 'def', 'spa', 'spd', 'spe'] as const
const boosts = combatStats.map(stat => 'stat_stage_' + stat + '_up')
const drops = combatStats.map(stat => 'stat_stage_' + stat + '_down')

function stages(pet: Pet | undefined, direction: 'up' | 'down') {
  return (
    pet?.marks.reduce((total, mark) => {
      const counts =
        mark.isActive &&
        !mark.isSuppressed &&
        mark.baseId.startsWith('stat_stage_') &&
        mark.baseId.endsWith('_' + direction)
      return counts ? total + mark.stack : total
    }, 0) ?? 0
  )
}

function hasMark(pet: Pet | undefined, id: string) {
  return pet?.marks.some(mark => mark.baseId === id && mark.isActive && !mark.isSuppressed)
}

function addTargetMark(
  ctx: Frame<T.OnHit>,
  content: EffectModuleContext,
  id: string,
  options?: { stack?: number; duration?: number },
) {
  if (!conditions.selfUsesSkill(ctx) || !ctx.parent.actualTarget) return
  const mark = content.marks.get(id as baseMarkId)
  if (!mark) throw new Error('Missing mark ' + id)
  ops.addMark(mark, options)(ctx, [ctx.parent.actualTarget])
}

function requireMark(content: EffectModuleContext, id: string) {
  const mark = content.marks.get(id as baseMarkId)
  if (!mark) throw new Error('Missing mark ' + id)
  return mark
}

@effect({ id: 'reduce-incoming-damage-while-weakened', sourceKind: 'petMark' })
export class ReduceIncomingDamageWhileWeakened {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('reduce-incoming-damage-while-weakened'),
      sourceKind: 'petMark',
      triggers: [T.OnBeforeCalculateDamage],
      markRelations: [{ operation: 'check', target: 'self', markId: drops }],
      when: ctx => Boolean(conditions.selfBeDamaged(ctx) && stages(ctx.parent.target, 'down') > 0),
      apply: contexts.damage.apply(ops.modifyDamage({ percent: -20, delta: 0 })),
    })
  }
}

@effect({ id: 'boost-damage-against-strengthened', sourceKind: 'petMark' })
export class BoostDamageAgainstStrengthened {
  static create(content: EffectModuleContext) {
    const damagePercent = numberParam({ default: 15, role: 'damagePercent' })
    return defineCodeEffect({
      id: content.id('boost-damage-against-strengthened'),
      sourceKind: 'petMark',
      triggers: [T.OnBeforeCalculateDamage],
      markRelations: [{ operation: 'check', target: 'opponent', markId: boosts }],
      parameters: { damagePercent },
      operations: [{ operation: 'modifyDamage', parameters: { damagePercent } }],
      apply(ctx) {
        const owner = ctx.read(targets.ownerPet.first())
        if (
          owner &&
          ctx.read(targets.damageOriginPet.first()) === owner &&
          owner.owner !== ctx.parent.target.owner &&
          stages(ctx.parent.target, 'up') > 0
        )
          ops.modifyDamage({ percent: damagePercent, delta: 0 })(ctx, [ctx.parent])
      },
    })
  }
}

@effect({ id: 'increase-non-climax-rage-cost', sourceKind: 'petMark' })
export class IncreaseNonClimaxRageCost {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('increase-non-climax-rage-cost'),
      sourceKind: 'petMark',
      triggers: [T.BeforeUseSkillCheck],
      when: ctx => conditions.ownerUsesSkill(ctx) && ctx.parent.category !== 'Climax',
      apply: contexts.skillUse.property('rage').apply(ops.add(5)),
    })
  }
}

@effect({ id: 'lower-attacks-on-next-critical', sourceKind: 'petMark' })
export class LowerAttacksOnNextCritical {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('lower-attacks-on-next-critical'),
      sourceKind: 'petMark',
      triggers: [T.BeforeHit],
      operations: [
        { operation: 'changeStatStage', target: 'self', stat: 'atk', direction: 'down' },
        { operation: 'changeStatStage', target: 'self', stat: 'spa', direction: 'down' },
        { operation: 'removeMark', target: 'self' },
      ],
      apply(ctx) {
        if (!conditions.ownerUsesSkill(ctx) || !ctx.parent.crit || ctx.parent.category === 'Status') return
        ops.changeStatStage('atk', -1)(ctx, [ctx.parent.pet])
        ops.changeStatStage('spa', -1)(ctx, [ctx.parent.pet])
        targets.sourceMark.apply(ops.removeMark())(ctx)
      },
    })
  }
}

@effect({ id: 'apply-burden', sourceKind: 'skill' })
export class ApplyBurden {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('apply-burden'),
      sourceKind: 'skill',
      triggers: [T.OnHit],
      when: conditions.selfUsesSkill,
      apply: targets.skillTarget.apply(ops.addMark(requireMark(content, content.id('mark_fudan')))),
    })
  }
}

@effect({ id: 'power-plus-40-against-burden', sourceKind: 'skill' })
export class PowerPlusFortyAgainstBurden {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('power-plus-40-against-burden'),
      sourceKind: 'skill',
      triggers: [T.BeforeHit],
      markRelations: [{ operation: 'check', target: 'skillTarget', markId: content.id('mark_fudan') }],
      when: ctx => Boolean(conditions.selfUsesSkill(ctx) && hasMark(ctx.parent.actualTarget, content.id('mark_fudan'))),
      apply: contexts.skillUse.apply(ops.addPower(40)),
    })
  }
}

@effect({ id: 'apply-incitement', sourceKind: 'skill' })
export class ApplyIncitement {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('apply-incitement'),
      sourceKind: 'skill',
      triggers: [T.OnHit],
      when: conditions.selfUsesSkill,
      apply: targets.skillTarget.apply(ops.addMark(requireMark(content, content.id('mark_songyong')))),
    })
  }
}

@effect({ id: 'extra-hits-per-target-boost', sourceKind: 'skill' })
export class ExtraHitsPerTargetBoost {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('extra-hits-per-target-boost'),
      sourceKind: 'skill',
      triggers: [T.AfterUseSkillCheck],
      markRelations: [{ operation: 'check', target: 'skillTarget', markId: boosts }],
      operations: ['setMultihit'],
      apply(ctx) {
        if (!conditions.selfUsesSkill(ctx)) return
        const bonus = stages(ctx.parent.actualTarget, 'up')
        const hits = bonus === 0 ? 1 : bonus === 1 ? 2 : bonus === 2 ? 3 : 4
        ops.setMultihit(hits)(ctx, [ctx.parent])
      },
    })
  }
}

@effect({ id: 'lower-target-accuracy-25-three-turns', sourceKind: 'skill' })
export class LowerTargetAccuracy {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('lower-target-accuracy-25-three-turns'),
      sourceKind: 'skill',
      triggers: [T.OnHit],
      when: conditions.selfUsesSkill,
      apply: targets.skillTarget.apply(
        ops.addMark(requireMark(content, 'mark_mingzhongxiajiang_5_rounds'), { stack: 25, duration: 3 }),
      ),
    })
  }
}

@effect({ id: 'power-per-weakening', sourceKind: 'skill' })
export class PowerPerWeakening {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('power-per-weakening'),
      sourceKind: 'skill',
      triggers: [T.BeforeHit],
      markRelations: [{ operation: 'check', target: 'self', markId: drops }],
      operations: ['addPower'],
      apply(ctx) {
        if (conditions.selfUsesSkill(ctx))
          ops.addPower(30 * Math.min(4, stages(ctx.parent.pet, 'down')))(ctx, [ctx.parent])
      },
    })
  }
}

@effect({ id: 'guaranteed-hit-against-burden', sourceKind: 'skill' })
export class GuaranteedHitAgainstBurden {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('guaranteed-hit-against-burden'),
      sourceKind: 'skill',
      triggers: [T.AfterUseSkillCheck],
      markRelations: [{ operation: 'check', target: 'skillTarget', markId: content.id('mark_fudan') }],
      when: ctx => Boolean(conditions.selfUsesSkill(ctx) && hasMark(ctx.parent.actualTarget, content.id('mark_fudan'))),
      apply: contexts.skillUse.apply(ops.setSureHit(1)),
    })
  }
}

@effect({ id: 'confuse-five-percent', sourceKind: 'skill' })
export class ConfuseFivePercent {
  static create(content: EffectModuleContext) {
    const chance = numberParam({ default: 5, role: 'triggerChance', tags: ['skill_effect_probability'] })
    return defineCodeEffect({
      id: content.id('confuse-five-percent'),
      sourceKind: 'skill',
      parameters: { chance },
      triggers: [T.OnHit],
      operations: [{ operation: 'addMark', target: 'skillTarget', parameters: { triggerChance: chance } }],
      markRelations: [
        { operation: 'add', target: 'skillTarget', markId: 'mark_hunluan', parameters: { probability: chance } },
      ],
      apply(ctx) {
        if (conditions.selfUsesSkill(ctx) && conditions.chance(chance)(ctx)) addTargetMark(ctx, content, 'mark_hunluan')
      },
    })
  }
}

@effect({ id: 'critical-rate-against-burden', sourceKind: 'skill' })
export class CriticalRateAgainstBurden {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('critical-rate-against-burden'),
      sourceKind: 'skill',
      triggers: [T.AfterUseSkillCheck],
      markRelations: [{ operation: 'check', target: 'skillTarget', markId: content.id('mark_fudan') }],
      when: ctx => Boolean(conditions.selfUsesSkill(ctx) && hasMark(ctx.parent.actualTarget, content.id('mark_fudan'))),
      apply: contexts.skillUse.apply(ops.addCritRate(35)),
    })
  }
}

@effect({ id: 'rage-per-weakening', sourceKind: 'skill' })
export class RagePerWeakening {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('rage-per-weakening'),
      sourceKind: 'skill',
      triggers: [T.OnHit],
      markRelations: [{ operation: 'check', target: 'self', markId: drops }],
      operations: [{ operation: 'addRage', target: 'selfPlayer' }],
      apply(ctx) {
        if (conditions.selfUsesSkill(ctx)) ops.addRage(20 * stages(ctx.parent.pet, 'down'))(ctx, [ctx.parent.origin])
      },
    })
  }
}

@effect({ id: 'priority-and-sure-hit-while-slowed', sourceKind: 'skill' })
export class PriorityAndSureHitWhileSlowed {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('priority-and-sure-hit-while-slowed'),
      sourceKind: 'skill',
      triggers: [T.BeforeSort, T.AfterUseSkillCheck],
      operations: ['add', 'setSureHit'],
      markRelations: [{ operation: 'check', target: 'self', markId: 'stat_stage_spe_down' }],
      apply(ctx) {
        if (ctx.trigger === T.BeforeSort) return PriorityAndSureHitWhileSlowed.prioritize(ctx)
        if (ctx.trigger === T.AfterUseSkillCheck) return PriorityAndSureHitWhileSlowed.aim(ctx)
      },
    })
  }

  static prioritize(ctx: Frame<T.BeforeSort>) {
    if (conditions.selfUsesSkill(ctx) && hasMark(ctx.parent.pet, 'stat_stage_spe_down'))
      contexts.skillUse.property('priority').apply(ops.add(1))(ctx)
  }
  static aim(ctx: Frame<T.AfterUseSkillCheck>) {
    if (conditions.selfUsesSkill(ctx) && hasMark(ctx.parent.pet, 'stat_stage_spe_down'))
      ops.setSureHit(1)(ctx, [ctx.parent])
  }
}

@effect({ id: 'heal-owner-50', sourceKind: 'skill' })
export class HealOwnerFifty {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('heal-owner-50'),
      sourceKind: 'skill',
      triggers: [T.OnHit],
      when: conditions.selfUsesSkill,
      apply: targets.ownerPet.apply(ops.heal(50)),
    })
  }
}
