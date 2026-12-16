import {
  defineCodeEffect,
  numberParam,
  conditions,
  contexts,
  defineEffectState,
  effect,
  EffectTrigger as T,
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

function requireMark(content: EffectModuleContext, id: string) {
  const mark = content.marks.get(id as baseMarkId)
  if (!mark) throw new Error('Missing mark ' + id)
  return mark
}

@effect({ id: 'apply-fright-for-five-rounds', sourceKind: 'skill' })
export class ApplyFright {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('apply-fright-for-five-rounds'),
      sourceKind: 'skill',
      triggers: [T.OnHit],
      when: conditions.selfUsesSkill,
      apply: targets.skillTarget.apply(ops.addMark(requireMark(content, content.id('mark_danchanxinjing')))),
    })
  }
}

@effect({ id: 'force-incoming-attacks-to-hit-and-prevent-crits', sourceKind: 'petMark' })
export class Fright {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('force-incoming-attacks-to-hit-and-prevent-crits'),
      sourceKind: 'petMark',
      triggers: [T.AfterUseSkillCheck],
      operations: ['setSureHit', 'setSureNoCrit'],
      apply(ctx) {
        if (ctx.parent.category === 'Status') return
        if (conditions.ownerIsSkillTarget(ctx)) ops.setSureHit(99)(ctx, [ctx.parent])
        if (conditions.ownerUsesSkill(ctx)) ops.setSureNoCrit(99)(ctx, [ctx.parent])
      },
    })
  }
}

@effect({ id: 'bonus-thirteen-percent-target-hp-when-first', sourceKind: 'skill' })
export class FirstStrikeHealthBonus {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('bonus-thirteen-percent-target-hp-when-first'),
      sourceKind: 'skill',
      triggers: [T.OnBeforeCalculateDamage],
      operations: ['modifyDamage'],
      apply(ctx) {
        if (
          !conditions.selfUsesSkill(ctx) ||
          ctx.parent.origin.trigger === 'effect' ||
          !conditions.firstSkillThisTurn(ctx)
        )
          return
        const actor = ctx.read(targets.damageOriginPet.first())
        if (actor) {
          const amount = Math.min(actor.stat.maxHp, Math.floor((ctx.parent.target.stat.maxHp * 13) / 100))
          ops.modifyDamage({ percent: 0, delta: amount })(ctx, [ctx.parent])
        }
      },
    })
  }
}

@effect({ id: 'increase-attack-against-fright', sourceKind: 'skill' })
export class BoostAttackAgainstFright {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('increase-attack-against-fright'),
      sourceKind: 'skill',
      triggers: [T.BeforeHit],
      markRelations: [{ operation: 'check', target: 'opponent', markId: content.id('mark_danchanxinjing') }],
      when: ctx =>
        Boolean(conditions.selfUsesSkill(ctx) && frightened(ctx.read(targets.opponentActive.first()), content)),
      apply: targets.ownerPet.apply(ops.changeStatStage('atk', 1)),
    })
  }
}

@effect({ id: 'gain-thirty-rage-when-last', sourceKind: 'skill' })
export class RestoreRageAfterOpponent {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('gain-thirty-rage-when-last'),
      sourceKind: 'skill',
      triggers: [T.OnHit],
      when: ctx => Boolean(conditions.selfUsesSkill(ctx) && afterOpponent(ctx)),
      apply: targets.selfPlayer.apply(ops.addRage(30)),
    })
  }
}

const damageTaken = defineEffectState({
  id: 'celestial-guardians-community:direct-damage-taken-this-round',
  type: 'number',
  default: 0,
})

@effect({ id: 'add-thirty-five-percent-incoming-damage-when-last', sourceKind: 'skill' })
export class ReturnDamageAfterOpponent {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('add-thirty-five-percent-incoming-damage-when-last'),
      sourceKind: 'skill',
      triggers: [T.TurnStart, T.OnDamage, T.OnBeforeCalculateDamage],
      operations: ['modifyDamage'],
      apply(ctx) {
        if (ctx.trigger === T.TurnStart) return ReturnDamageAfterOpponent.reset(ctx)
        if (ctx.trigger === T.OnDamage) return ReturnDamageAfterOpponent.receive(ctx)
        if (ctx.trigger === T.OnBeforeCalculateDamage) return ReturnDamageAfterOpponent.boost(ctx)
      },
    })
  }

  static reset(ctx: Frame<T.TurnStart>) {
    ctx.ops.setEffectState(damageTaken, 0)
  }

  static receive(ctx: Frame<T.OnDamage>) {
    if (
      conditions.selfBeDamaged(ctx) &&
      ctx.parent.origin.trigger !== 'effect' &&
      ctx.read(targets.damageOriginPet.first()) === ctx.read(targets.opponentActive.first())
    ) {
      ctx.ops.setEffectState(damageTaken, ctx.getEffectState(damageTaken) + (ctx.parent.result?.hpLoss ?? 0))
    }
  }

  static boost(ctx: Frame<T.OnBeforeCalculateDamage>) {
    if (conditions.selfUsesSkill(ctx) && ctx.parent.origin.trigger !== 'effect' && afterOpponent(ctx))
      ops.modifyDamage({ percent: 0, delta: Math.floor((ctx.getEffectState(damageTaken) * 35) / 100) })(ctx, [
        ctx.parent,
      ])
  }
}

@effect({ id: 'minimum-hundred-damage-against-fright', sourceKind: 'skill' })
export class DamageFloorAgainstFright {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('minimum-hundred-damage-against-fright'),
      sourceKind: 'skill',
      triggers: [T.OnBeforeCalculateDamage],
      markRelations: [{ operation: 'check', target: 'skillTarget', markId: content.id('mark_danchanxinjing') }],
      when: ctx =>
        Boolean(
          conditions.selfUsesSkill(ctx) &&
          ctx.parent.origin.trigger !== 'effect' &&
          frightened(ctx.parent.target, content),
        ),
      apply: contexts.damage.apply(ops.setDamageThreshold({ min: 100 })),
    })
  }
}

@effect({ id: 'ignore-defense-boosts-against-fright', sourceKind: 'skill' })
export class IgnoreDefenseAgainstFright {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('ignore-defense-boosts-against-fright'),
      sourceKind: 'skill',
      triggers: [T.BeforeHit],
      markRelations: [{ operation: 'check', target: 'skillTarget', markId: content.id('mark_danchanxinjing') }],
      when: ctx => Boolean(conditions.selfUsesSkill(ctx) && frightened(ctx.parent.actualTarget, content)),
      apply: contexts.skillUse.apply(ops.setIgnoreStageStrategy('positive')),
    })
  }
}

@effect({ id: 'ten-percent-bleed-fifty', sourceKind: 'skill' })
export class ChanceToBleed {
  static create(content: EffectModuleContext) {
    const chance = numberParam({ default: 10, role: 'triggerChance', tags: ['skill_effect_probability'] })
    const stack = numberParam({ default: 50, markId: 'mark_liuxie', tags: ['skill_effect_stack'] })
    return defineCodeEffect({
      id: content.id('ten-percent-bleed-fifty'),
      sourceKind: 'skill',
      parameters: { chance, stack },
      triggers: [T.OnHit],
      operations: [{ operation: 'addMark', target: 'skillTarget', parameters: { triggerChance: chance, stack } }],
      markRelations: [
        { operation: 'add', target: 'skillTarget', markId: 'mark_liuxie', parameters: { probability: chance, stack } },
      ],
      apply(ctx) {
        if (!conditions.selfUsesSkill(ctx) || !ctx.parent.actualTarget || !conditions.chance(chance)(ctx)) return
        const bleed = content.marks.get('mark_liuxie' as baseMarkId)
        if (!bleed) throw new Error('Missing mark_liuxie')
        ops.addMark(bleed, { stack })(ctx, [ctx.parent.actualTarget])
      },
    })
  }
}

@effect({ id: 'double-power-below-quarter-health', sourceKind: 'skill' })
export class DoublePowerBelowQuarter {
  static create(content: EffectModuleContext) {
    const powerMultiplier = numberParam({ default: 2, role: 'powerMultiplier' })
    return defineCodeEffect({
      id: content.id('double-power-below-quarter-health'),
      sourceKind: 'skill',
      triggers: [T.BeforeHit],
      parameters: { powerMultiplier },
      operations: [{ operation: 'amplifyPower', parameters: { powerMultiplier } }],
      apply(ctx) {
        const pet = ctx.parent.pet
        if (conditions.selfUsesSkill(ctx) && pet.currentHp * 4 < pet.stat.maxHp)
          ops.amplifyPower(powerMultiplier)(ctx, [ctx.parent])
      },
    })
  }
}

const rageAtAttempt = defineEffectState({
  id: 'celestial-guardians-community:rage-before-skill-cost',
  type: 'number',
  default: 0,
})

@effect({ id: 'heal-seventeen-percent-above-seventy-rage', sourceKind: 'skill' })
export class HealAtHighRage {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('heal-seventeen-percent-above-seventy-rage'),
      sourceKind: 'skill',
      triggers: [T.OnSkillAttempt, T.OnHit],
      operations: [{ operation: 'healByMaxHp', target: 'self' }],
      apply(ctx) {
        if (ctx.trigger === T.OnSkillAttempt) return HealAtHighRage.record(ctx)
        if (ctx.trigger === T.OnHit) return HealAtHighRage.heal(ctx)
      },
    })
  }

  static record(ctx: Frame<T.OnSkillAttempt>) {
    if (conditions.selfUsesSkill(ctx)) ctx.ops.setEffectState(rageAtAttempt, ctx.parent.origin.currentRage)
  }
  static heal(ctx: Frame<T.OnHit>) {
    if (conditions.selfUsesSkill(ctx) && ctx.getEffectState(rageAtAttempt) > 70)
      ops.healByMaxHp(17)(ctx, [ctx.parent.pet])
  }
}

@effect({ id: 'priority-above-one-hp-and-drop-to-one', sourceKind: 'skill' })
export class SacrificeToOneHp {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('priority-above-one-hp-and-drop-to-one'),
      sourceKind: 'skill',
      triggers: [T.BeforeSort, T.AfterUseSkillCheck],
      operations: ['add', 'assign'],
      apply(ctx) {
        if (ctx.trigger === T.BeforeSort) return SacrificeToOneHp.priority(ctx)
        if (ctx.trigger === T.AfterUseSkillCheck) return SacrificeToOneHp.sacrifice(ctx)
      },
    })
  }

  static priority(ctx: Frame<T.BeforeSort>) {
    if (conditions.selfUsesSkill(ctx) && ctx.parent.pet.currentHp > 1)
      contexts.skillUse.property('priority').apply(ops.add(1))(ctx)
  }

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
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('priority-and-sure-hit-on-entry-round'),
      sourceKind: 'petMark',
      triggers: [T.OnBattleStart, T.OnOwnerSwitchIn, T.BeforeSort, T.AfterUseSkillCheck],
      operations: ['add', 'setSureHit'],
      apply(ctx) {
        if (ctx.trigger === T.OnBattleStart) return PriorityAndAccuracyOnEntry.start(ctx)
        if (ctx.trigger === T.OnOwnerSwitchIn) return PriorityAndAccuracyOnEntry.enter(ctx)
        if (ctx.trigger === T.BeforeSort) return PriorityAndAccuracyOnEntry.priority(ctx)
        if (ctx.trigger === T.AfterUseSkillCheck) return PriorityAndAccuracyOnEntry.accuracy(ctx)
      },
    })
  }

  static start(ctx: Frame<T.OnBattleStart>) {
    if (conditions.ownerIsActive(ctx)) ctx.ops.setEffectState(firstRound, ctx.parent.currentTurn + 1)
  }
  static enter(ctx: Frame<T.OnOwnerSwitchIn>) {
    ctx.ops.setEffectState(firstRound, ctx.parent.battle.currentTurn + 1)
  }
  static priority(ctx: Frame<T.BeforeSort>) {
    if (conditions.ownerUsesSkill(ctx) && ctx.getEffectState(firstRound) === ctx.parent.battle.currentTurn)
      contexts.skillUse.property('priority').apply(ops.add(1))(ctx)
  }
  static accuracy(ctx: Frame<T.AfterUseSkillCheck>) {
    if (conditions.ownerUsesSkill(ctx) && ctx.getEffectState(firstRound) === ctx.parent.battle.currentTurn)
      ops.setSureHit(1)(ctx, [ctx.parent])
  }
}

@effect({ id: 'gain-thirty-rage-at-one-hp', sourceKind: 'petMark' })
export class GainRageAtOneHp {
  static create(content: EffectModuleContext) {
    const rageGain = numberParam({ default: 30, role: 'rageGain' })
    return defineCodeEffect({
      id: content.id('gain-thirty-rage-at-one-hp'),
      sourceKind: 'petMark',
      triggers: [T.TurnEnd],
      parameters: { rageGain },
      operations: [{ operation: 'addRage', target: 'self', parameters: { rageGain } }],
      apply(ctx) {
        const owner = ctx.read(targets.ownerPet.first())
        if (owner?.currentHp === 1 && conditions.ownerIsActive(ctx)) ops.addRage(rageGain)(ctx, [owner])
      },
    })
  }
}
