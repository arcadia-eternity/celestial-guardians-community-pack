import {
  defineCodeEffect,
  numberParam,
  conditions,
  defineEffectState,
  effect,
  ops,
  targets,
  EffectTrigger as T,
  type baseMarkId,
  type EffectModuleContext,
  type NativeEffectContext as Frame,
} from '@arcadia-eternity/content-sdk'

function mark(content: EffectModuleContext, id: string) {
  const prototype = content.marks.get(id as baseMarkId)
  if (!prototype) throw new Error('Missing mark: ' + id)
  return prototype
}

const blockedRound = defineEffectState({
  id: 'celestial-guardians-community:holy-fire-blocked-round',
  type: 'number',
  default: -1,
})
const blockedPet = defineEffectState({
  id: 'celestial-guardians-community:holy-fire-blocked-pet',
  type: 'string',
  default: '',
})

@effect({ id: 'burn-and-lock-skills-on-defeat', sourceKind: 'petMark' })
export class BurnAndLockSkillsOnDefeat {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('burn-and-lock-skills-on-defeat'),
      sourceKind: 'petMark',
      triggers: [T.OnDefeat, T.BeforeUseSkillCheck],
      operations: [{ operation: 'addMark', target: 'opponent' }, 'disableContext'],
      markRelations: [{ operation: 'add', target: 'opponent', markId: 'mark_shaoshang' }],
      apply(ctx) {
        if (ctx.trigger === T.OnDefeat) return BurnAndLockSkillsOnDefeat.defeat(ctx, content)
        if (ctx.trigger === T.BeforeUseSkillCheck) return BurnAndLockSkillsOnDefeat.block(ctx)
      },
    })
  }

  static defeat(ctx: Frame<T.OnDefeat>, content: EffectModuleContext) {
    if (ctx.parent.target.id !== ctx.read(targets.ownerPet.first())?.id) return
    const target = ctx.read(targets.opponentActive.first())
    if (!target) return
    ctx.ops.setEffectState(blockedPet, target.id)
    ctx.ops.setEffectState(blockedRound, ctx.parent.battle.currentTurn + 1)
    ops.addMark(mark(content, 'mark_shaoshang'))(ctx, [target])
  }

  static block(ctx: Frame<T.BeforeUseSkillCheck>) {
    if (
      ctx.parent.battle.currentTurn === ctx.getEffectState(blockedRound) &&
      ctx.parent.pet.id === ctx.getEffectState(blockedPet)
    )
      ops.disableContext()(ctx, [ctx.parent])
  }
}

@effect({ id: 'burn-ten-percent-on-attack-hit', sourceKind: 'petMark' })
export class BurnOnAttackHit {
  static create(content: EffectModuleContext) {
    const chance = numberParam({ default: 10, role: 'triggerChance' })
    return defineCodeEffect({
      id: content.id('burn-ten-percent-on-attack-hit'),
      sourceKind: 'petMark',
      triggers: [T.OnHit],
      parameters: { chance },
      operations: [{ operation: 'addMark', target: 'skillTarget', parameters: { triggerChance: chance } }],
      markRelations: [
        { operation: 'add', target: 'skillTarget', markId: 'mark_shaoshang', parameters: { probability: chance } },
      ],
      apply(ctx) {
        if (
          conditions.ownerUsesSkill(ctx) &&
          ctx.parent.landedHitCount === 1 &&
          ctx.parent.category !== 'Status' &&
          ctx.parent.actualTarget &&
          conditions.chance(chance)(ctx)
        )
          ops.addMark(mark(content, 'mark_shaoshang'))(ctx, [ctx.parent.actualTarget])
      },
    })
  }
}

@effect({ id: 'burn-owner-on-critical', sourceKind: 'petMark' })
export class BurnOwnerOnCritical {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('burn-owner-on-critical'),
      sourceKind: 'petMark',
      triggers: [T.AfterSkillHits],
      when: ctx =>
        conditions.ownerUsesSkill(ctx) &&
        ctx.parent.category !== 'Status' &&
        ctx.parent.crit,
      apply: targets.ownerPet.apply(ops.addMark(mark(content, 'mark_shaoshang'))),
    })
  }
}

@effect({ id: 'add-hit-to-next-attack', sourceKind: 'petMark' })
export class AddHitToNextAttack {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('add-hit-to-next-attack'),
      sourceKind: 'petMark',
      triggers: [T.BeforeMultiHit],
      operations: ['addMultihitResult', { operation: 'removeMark', target: 'self' }],
      apply(ctx) {
        if (!conditions.ownerUsesSkill(ctx) || ctx.parent.category === 'Status') return
        ops.addMultihitResult(1)(ctx, [ctx.parent])
        targets.sourceMark.apply(ops.removeMark())(ctx)
      },
    })
  }
}

@effect({ id: 'grant-fire-sparrow-spirit', sourceKind: 'skill' })
export class GrantFireSparrowSpirit {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('grant-fire-sparrow-spirit'),
      sourceKind: 'skill',
      triggers: [T.OnHit],
      when: conditions.selfUsesSkill,
      apply: targets.skillTarget.apply(ops.addMark(mark(content, content.id('mark_huoqueling')))),
    })
  }
}

@effect({ id: 'grant-extra-strike-ten-percent', sourceKind: 'skill' })
export class GrantExtraStrike {
  static create(content: EffectModuleContext) {
    const chance = numberParam({ default: 10, role: 'triggerChance', tags: ['skill_effect_probability'] })
    return defineCodeEffect({
      id: content.id('grant-extra-strike-ten-percent'),
      sourceKind: 'skill',
      parameters: { chance },
      triggers: [T.OnHit],
      operations: [{ operation: 'addMark', target: 'self', parameters: { triggerChance: chance } }],
      markRelations: [
        {
          operation: 'add',
          target: 'self',
          markId: content.id('mark_lianji_xiayicigongji'),
          parameters: { probability: chance },
        },
      ],
      apply(ctx) {
        if (conditions.selfUsesSkill(ctx) && ctx.parent.landedHitCount === 1 && conditions.chance(chance)(ctx))
          ops.addMark(mark(content, content.id('mark_lianji_xiayicigongji')))(ctx, [ctx.parent.pet])
      },
    })
  }
}

@effect({ id: 'add-owner-rage-as-fixed-damage', sourceKind: 'skill' })
export class AddRageDamage {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('add-owner-rage-as-fixed-damage'),
      sourceKind: 'skill',
      triggers: [T.OnHit],
      operations: [{ operation: 'dealDamage', target: 'skillTarget' }],
      apply(ctx) {
        if (conditions.selfUsesSkill(ctx) && ctx.parent.actualTarget && ctx.parent.landedHitCount === 1)
          ops.dealDamage(ctx.parent.pet.currentRage)(ctx, [ctx.parent.actualTarget])
      },
    })
  }
}

@effect({ id: 'convert-hp-to-power-below-half', sourceKind: 'skill' })
export class ConvertHpToPower {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('convert-hp-to-power-below-half'),
      sourceKind: 'skill',
      triggers: [T.BeforeHit],
      operations: ['addPower', 'assign'],
      apply(ctx) {
        if (!conditions.selfUsesSkill(ctx) || ctx.parent.landedHitCount !== 1) return
        const pet = ctx.parent.pet
        if (pet.currentHp * 2 >= pet.stat.maxHp) return
        ops.addPower(pet.currentHp - 1)(ctx, [ctx.parent])
        targets.ownerPet.property('currentHp').apply(ops.assign(1))(ctx)
      },
    })
  }
}

function firstShortCombo(ctx: Frame<T.BeforeHit | T.OnMiss>) {
  return conditions.selfUsesSkill(ctx) && ctx.parent.multihitResult < 4 && ctx.parent.currentHitCount === 1
}

function firstLandedShortCombo(ctx: Frame<T.BeforeHit>) {
  return conditions.selfUsesSkill(ctx) && ctx.parent.multihitResult < 4 && ctx.parent.landedHitCount === 1
}

@effect({ id: 'heal-on-short-combo', sourceKind: 'skill' })
export class HealOnShortCombo {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('heal-on-short-combo'),
      sourceKind: 'skill',
      triggers: [T.OnMiss, T.BeforeHit],
      operations: [{ operation: 'healByMaxHp', target: 'self' }],
      apply(ctx) {
        if (ctx.trigger === T.OnMiss) return HealOnShortCombo.miss(ctx)
        if (ctx.trigger === T.BeforeHit) return HealOnShortCombo.apply(ctx)
      },
    })
  }

  static miss(ctx: Frame<T.OnMiss>) {
    HealOnShortCombo.apply(ctx)
  }

  static apply(ctx: Frame<T.BeforeHit | T.OnMiss>) {
    if (firstShortCombo(ctx)) ops.healByMaxHp(17)(ctx, [ctx.parent.pet])
  }
}

@effect({ id: 'raise-special-attack-on-short-combo', sourceKind: 'skill' })
export class RaiseSpecialAttackOnShortCombo {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('raise-special-attack-on-short-combo'),
      sourceKind: 'skill',
      triggers: [T.OnMiss, T.BeforeHit],
      operations: [{ operation: 'changeStatStage', target: 'self', stat: 'spa', direction: 'up' }],
      apply(ctx) {
        if (ctx.trigger === T.OnMiss) return RaiseSpecialAttackOnShortCombo.miss(ctx)
        if (ctx.trigger === T.BeforeHit) return RaiseSpecialAttackOnShortCombo.apply(ctx)
      },
    })
  }

  static miss(ctx: Frame<T.OnMiss>) {
    RaiseSpecialAttackOnShortCombo.apply(ctx)
  }

  static apply(ctx: Frame<T.BeforeHit | T.OnMiss>) {
    if (firstShortCombo(ctx)) ops.changeStatStage('spa', 1)(ctx, [ctx.parent.pet])
  }
}

@effect({ id: 'raise-speed-on-short-combo', sourceKind: 'skill' })
export class RaiseSpeedOnShortCombo {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('raise-speed-on-short-combo'),
      sourceKind: 'skill',
      triggers: [T.OnMiss, T.BeforeHit],
      operations: [{ operation: 'changeStatStage', target: 'self', stat: 'spe', direction: 'up' }],
      apply(ctx) {
        if (ctx.trigger === T.OnMiss) return RaiseSpeedOnShortCombo.miss(ctx)
        if (ctx.trigger === T.BeforeHit) return RaiseSpeedOnShortCombo.apply(ctx)
      },
    })
  }

  static miss(ctx: Frame<T.OnMiss>) {
    RaiseSpeedOnShortCombo.apply(ctx)
  }

  static apply(ctx: Frame<T.BeforeHit | T.OnMiss>) {
    if (firstShortCombo(ctx)) ops.changeStatStage('spe', 1)(ctx, [ctx.parent.pet])
  }
}

@effect({ id: 'gain-rage-on-short-combo', sourceKind: 'skill' })
export class GainRageOnShortCombo {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('gain-rage-on-short-combo'),
      sourceKind: 'skill',
      triggers: [T.OnMiss, T.BeforeHit],
      operations: [{ operation: 'addRage', target: 'self' }],
      apply(ctx) {
        if (ctx.trigger === T.OnMiss) return GainRageOnShortCombo.miss(ctx)
        if (ctx.trigger === T.BeforeHit) return GainRageOnShortCombo.apply(ctx)
      },
    })
  }

  static miss(ctx: Frame<T.OnMiss>) {
    GainRageOnShortCombo.apply(ctx)
  }

  static apply(ctx: Frame<T.BeforeHit | T.OnMiss>) {
    if (firstShortCombo(ctx)) ops.addRage(30)(ctx, [ctx.parent.pet])
  }
}

@effect({ id: 'lower-speed-on-short-combo-hit', sourceKind: 'skill' })
export class LowerSpeedOnShortComboHit {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('lower-speed-on-short-combo-hit'),
      sourceKind: 'skill',
      triggers: [T.BeforeHit],
      when: ctx => Boolean(firstLandedShortCombo(ctx)),
      apply: targets.skillTarget.apply(ops.changeStatStage('spe', -1)),
    })
  }
}

@effect({ id: 'lower-attack-on-short-combo-hit', sourceKind: 'skill' })
export class LowerAttackOnShortComboHit {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('lower-attack-on-short-combo-hit'),
      sourceKind: 'skill',
      triggers: [T.BeforeHit],
      when: ctx => Boolean(firstLandedShortCombo(ctx)),
      apply: targets.skillTarget.apply(ops.changeStatStage('atk', -1)),
    })
  }
}

@effect({ id: 'burn-when-outdamaged', sourceKind: 'skill' })
export class BurnWhenOutdamaged {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('burn-when-outdamaged'),
      sourceKind: 'skill',
      triggers: [T.TurnEnd],
      operations: [{ operation: 'addMark', target: 'skillTarget' }],
      markRelations: [{ operation: 'add', target: 'skillTarget', markId: 'mark_shaoshang' }],
      apply(ctx) {
        const source = ctx.read(targets.sourceSkill.first())
        if (!source) return
        // Only completed casts expose a damage summary. Compare direct HP loss against the
        // original target after both actions, independent of which pet acted first.
        const casts = ctx.parent.contexts.filter(action => action.type === 'use-skill') as Frame<T.OnHit>['parent'][]
        const own = casts.find(cast => cast.skill.id === source.id && cast.hitResult && cast.damageSummary)
        if (!own?.actualTarget?.isAlive) return
        const incoming = casts
          .filter(cast => cast.pet.id === own.actualTarget!.id)
          .flatMap(cast => cast.damageSummary?.hits ?? [])
          .reduce((sum, hit) => sum + (hit.targetId === own.pet.id ? hit.dealtDamage : 0), 0)
        if ((own.damageSummary?.hits.reduce((sum, hit) => sum + hit.dealtDamage, 0) ?? 0) < incoming)
          ops.addMark(mark(content, 'mark_shaoshang'))(ctx, [own.actualTarget])
      },
    })
  }
}
