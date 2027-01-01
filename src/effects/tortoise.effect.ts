import {
  conditions,
  effect,
  ops,
  targets,
  EffectTrigger as T,
  type baseMarkId,
  type Pet,
  type EffectModuleContext,
  defineCodeEffect,
  numberParam,
} from '@arcadia-eternity/content-sdk'

function mark(content: EffectModuleContext, id: string) {
  const prototype = content.marks.get(id as baseMarkId)
  if (!prototype) throw new Error('Missing mark: ' + id)
  return prototype
}

@effect({ id: 'grant-spiked-shell', sourceKind: 'skill' })
export class GrantSpikedShell {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('grant-spiked-shell'),
      sourceKind: 'skill',
      triggers: [T.OnHit],
      when: conditions.selfUsesSkill,
      apply: targets.ownerPet.apply(ops.addMark(mark(content, content.id('mark_jiancibeijia')))),
    })
  }
}

@effect({ id: 'power-40-with-spiked-shell', sourceKind: 'skill' })
export class PowerWithSpikedShell {
  static create(content: EffectModuleContext) {
    const powerDelta = numberParam({ default: 40, role: 'powerDelta' })
    return defineCodeEffect({
      id: content.id('power-40-with-spiked-shell'),
      sourceKind: 'skill',
      triggers: [T.AfterUseSkillCheck],
      parameters: { powerDelta },
      operations: [{ operation: 'addPower', parameters: { powerDelta } }],
      markRelations: [{ operation: 'check', target: 'self', markId: content.id('mark_jiancibeijia') }],
      apply(ctx) {
        const shell = content.id('mark_jiancibeijia')
        if (
          conditions.selfUsesSkill(ctx) &&
          ctx.parent.pet.marks.some(m => m.isActive && !m.isSuppressed && m.baseId === shell)
        )
          ops.addPower(powerDelta)(ctx, [ctx.parent])
      },
    })
  }
}

@effect({ id: 'bleed-50-when-moving-second', sourceKind: 'skill' })
export class BleedWhenMovingSecond {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('bleed-50-when-moving-second'),
      sourceKind: 'skill',
      triggers: [T.OnHit],
      when: ctx =>
        Boolean(
          conditions.selfUsesSkill(ctx) &&
          ctx.parent.actualTarget &&
          conditions.lastSkillThisTurn(ctx) &&
          !conditions.firstSkillThisTurn(ctx),
        ),
      apply: targets.skillTarget.apply(ops.addMark(mark(content, 'mark_liuxie'), { stack: 50, duration: 3 })),
    })
  }
}

@effect({ id: 'grant-rage-echo', sourceKind: 'skill' })
export class GrantRageEcho {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('grant-rage-echo'),
      sourceKind: 'skill',
      triggers: [T.OnHit],
      when: conditions.selfUsesSkill,
      apply: targets.ownerPet.apply(ops.addMark(mark(content, content.id('mark_yuanqihuidang')))),
    })
  }
}

@effect({ id: 'crit-per-remaining-rage', sourceKind: 'skill' })
export class CritPerRemainingRage {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('crit-per-remaining-rage'),
      sourceKind: 'skill',
      triggers: [T.AfterUseSkillCheck],
      operations: ['addCritRate'],
      apply(ctx) {
        if (conditions.selfUsesSkill(ctx)) ops.addCritRate(ctx.parent.pet.currentRage)(ctx, [ctx.parent])
      },
    })
  }
}

@effect({ id: 'reduce-speed-and-heal-75', sourceKind: 'skill' })
export class ReduceSpeedAndHeal {
  static create(content: EffectModuleContext) {
    const healAmount = numberParam({ default: 75, role: 'heal' })
    return defineCodeEffect({
      id: content.id('reduce-speed-and-heal-75'),
      sourceKind: 'skill',
      triggers: [T.OnHit],
      parameters: { healAmount },
      operations: [
        { operation: 'addMark', target: 'self' },
        { operation: 'heal', target: 'self', parameters: { heal: healAmount } },
      ],
      markRelations: [{ operation: 'add', target: 'self', markId: content.id('mark_sudujiangdi') }],
      apply(ctx) {
        if (!conditions.selfUsesSkill(ctx)) return
        ops.addMark(mark(content, content.id('mark_sudujiangdi')))(ctx, [ctx.parent.pet])
        ops.heal(healAmount)(ctx, [ctx.parent.pet])
      },
    })
  }
}

@effect({ id: 'crit-per-missing-rage', sourceKind: 'skill' })
export class CritPerMissingRage {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('crit-per-missing-rage'),
      sourceKind: 'skill',
      triggers: [T.AfterUseSkillCheck],
      operations: ['addCritRate'],
      apply(ctx) {
        if (!conditions.selfUsesSkill(ctx)) return
        const pet: Pet & { maxRage?: number } = ctx.parent.pet
        const limit = pet.maxRage ?? ctx.parent.origin.maxRage
        ops.addCritRate(limit - pet.currentRage)(ctx, [ctx.parent])
      },
    })
  }
}

@effect({ id: 'hits-per-defense-boost', sourceKind: 'skill' })
export class HitsPerDefenseBoost {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('hits-per-defense-boost'),
      sourceKind: 'skill',
      triggers: [T.AfterUseSkillCheck],
      markRelations: [{ operation: 'check', target: 'self', markId: ['stat_stage_def_up', 'stat_stage_spd_up'] }],
      operations: ['setMultihit'],
      apply(ctx) {
        if (!conditions.selfUsesSkill(ctx)) return
        const stages = ctx.parent.pet.marks.reduce(
          (sum, m) =>
            m.isActive && !m.isSuppressed && (m.baseId === 'stat_stage_def_up' || m.baseId === 'stat_stage_spd_up')
              ? sum + m.stack
              : sum,
          0,
        )
        const counts = [2, 3, 4, 5] as const
        ops.setMultihit(counts[Math.min(3, stages)])(ctx, [ctx.parent])
      },
    })
  }
}

@effect({ id: 'reflect-quarter-if-attacker-first', sourceKind: 'petMark' })
export class ReflectQuarterIfAttackerFirst {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('reflect-quarter-if-attacker-first'),
      sourceKind: 'petMark',
      triggers: [T.OnDamage],
      operations: ['dealDamage'],
      apply(ctx) {
        const loss = ctx.parent.result?.hpLoss ?? 0
        if (
          !conditions.selfBeDamaged(ctx) ||
          !conditions.skillActorDiffersFromOwner(ctx) ||
          ctx.parent.origin.trigger === 'effect'
        )
          return
        if (loss > 0 && conditions.firstSkillThisTurn(ctx) && !conditions.lastSkillThisTurn(ctx))
          targets.damageOriginPet.apply(ops.dealDamage(Math.min(600, Math.floor(loss / 4))))(ctx)
      },
    })
  }
}

@effect({ id: 'gain-half-next-damage-as-rage', sourceKind: 'petMark' })
export class GainHalfNextDamageAsRage {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('gain-half-next-damage-as-rage'),
      sourceKind: 'petMark',
      triggers: [T.OnDamage],
      operations: [
        { operation: 'addRage', target: 'self' },
        { operation: 'removeMark', target: 'self' },
      ],
      apply(ctx) {
        const loss = ctx.parent.result?.hpLoss ?? 0
        if (!conditions.selfBeDamaged(ctx) || loss <= 0) return
        targets.ownerPet.apply(ops.addRage(Math.min(100, Math.floor(loss / 2))))(ctx)
        targets.sourceMark.apply(ops.removeMark())(ctx)
      },
    })
  }
}

@effect({ id: 'reduce-speed-75', sourceKind: 'petMark' })
export class ReduceSpeed75 {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('reduce-speed-75'),
      sourceKind: 'petMark',
      triggers: [T.OnMarkCreated],
      apply: targets.ownerPet.apply(ops.addAttributeModifier('spe', 'delta', -75)),
    })
  }
}

@effect({ id: 'drop-random-attack-after-large-hit', sourceKind: 'petMark' })
export class DropRandomAttackAfterLargeHit {
  static create(content: EffectModuleContext) {
    const triggerChance = numberParam({ default: 30, role: 'triggerChance' })
    const attackChance = numberParam({ default: 50, role: 'triggerChance' })
    return defineCodeEffect({
      id: content.id('drop-random-attack-after-large-hit'),
      sourceKind: 'petMark',
      triggers: [T.OnDamage],
      parameters: { triggerChance, attackChance },
      operations: (['atk', 'spa'] as const).map(
        stat => ({ operation: 'changeStatStage', stat, direction: 'down', parameters: { triggerChance } }) as const,
      ),
      apply(ctx) {
        const loss = ctx.parent.result?.hpLoss ?? 0
        if (
          loss <= 100 ||
          !conditions.selfBeDamaged(ctx) ||
          ctx.read(targets.damageOriginPet.first())?.owner !== ctx.read(targets.opponentPlayer.first()) ||
          ctx.parent.origin.trigger === 'effect'
        )
          return
        if (conditions.chance(triggerChance)(ctx))
          targets.damageOriginPet.apply(ops.changeStatStage(conditions.chance(attackChance)(ctx) ? 'atk' : 'spa', -1))(
            ctx,
          )
      },
    })
  }
}

@effect({ id: 'heal-30-after-small-hit', sourceKind: 'petMark' })
export class HealAfterSmallHit {
  static create(content: EffectModuleContext) {
    const healAmount = numberParam({ default: 30, role: 'heal' })
    return defineCodeEffect({
      id: content.id('heal-30-after-small-hit'),
      sourceKind: 'petMark',
      triggers: [T.OnDamage],
      parameters: { healAmount },
      operations: [{ operation: 'heal', target: 'self', parameters: { heal: healAmount } }],
      apply(ctx) {
        const damage = ctx.parent.result?.dealtDamage ?? 0
        if (damage > 0 && damage < 100 && ctx.parent.origin.trigger !== 'effect' && conditions.selfUsesSkill(ctx))
          targets.ownerPet.apply(ops.heal(healAmount))(ctx)
      },
    })
  }
}
