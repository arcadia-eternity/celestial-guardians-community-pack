import {
  conditions,
  effect,
  on,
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

@effect({ id: 'grant-spiked-shell', sourceKind: 'skill' })
export class GrantSpikedShell {
  @on(T.OnHit)
  static apply(ctx: Frame<T.OnHit>, content: EffectModuleContext) {
    if (conditions.selfUsesSkill(ctx))
      ops.addMark(mark(content, content.id('mark_jiancibeijia')))(ctx, [ctx.parent.pet])
  }
}

@effect({ id: 'power-40-with-spiked-shell', sourceKind: 'skill' })
export class PowerWithSpikedShell {
  @on(T.AfterUseSkillCheck)
  static apply(ctx: Frame<T.AfterUseSkillCheck>, content: EffectModuleContext) {
    const shell = content.id('mark_jiancibeijia')
    if (conditions.selfUsesSkill(ctx) && ctx.parent.pet.marks.some(m => m.isActive && !m.isSuppressed && m.baseId === shell))
      ops.addPower(40)(ctx, [ctx.parent])
  }
}

@effect({ id: 'bleed-50-when-moving-second', sourceKind: 'skill' })
export class BleedWhenMovingSecond {
  @on(T.OnHit)
  static apply(ctx: Frame<T.OnHit>, content: EffectModuleContext) {
    if (conditions.selfUsesSkill(ctx) && ctx.parent.actualTarget && conditions.lastSkillThisTurn(ctx) && !conditions.firstSkillThisTurn(ctx))
      ops.addMark(mark(content, 'mark_liuxie'), { stack: 50, duration: 3 })(ctx, [ctx.parent.actualTarget])
  }
}

@effect({ id: 'grant-rage-echo', sourceKind: 'skill' })
export class GrantRageEcho {
  @on(T.OnHit)
  static apply(ctx: Frame<T.OnHit>, content: EffectModuleContext) {
    if (conditions.selfUsesSkill(ctx))
      ops.addMark(mark(content, content.id('mark_yuanqihuidang')))(ctx, [ctx.parent.pet])
  }
}

@effect({ id: 'crit-per-remaining-rage', sourceKind: 'skill' })
export class CritPerRemainingRage {
  @on(T.AfterUseSkillCheck)
  static apply(ctx: Frame<T.AfterUseSkillCheck>) {
    if (conditions.selfUsesSkill(ctx)) ops.addCritRate(ctx.parent.origin.currentRage)(ctx, [ctx.parent])
  }
}

@effect({ id: 'reduce-speed-and-heal-75', sourceKind: 'skill' })
export class ReduceSpeedAndHeal {
  @on(T.OnHit)
  static apply(ctx: Frame<T.OnHit>, content: EffectModuleContext) {
    if (!conditions.selfUsesSkill(ctx)) return
    ops.addMark(mark(content, content.id('mark_sudujiangdi')))(ctx, [ctx.parent.pet])
    ops.heal(75)(ctx, [ctx.parent.pet])
  }
}

@effect({ id: 'crit-per-missing-rage', sourceKind: 'skill' })
export class CritPerMissingRage {
  @on(T.AfterUseSkillCheck)
  static apply(ctx: Frame<T.AfterUseSkillCheck>) {
    if (!conditions.selfUsesSkill(ctx)) return
    const player = ctx.parent.origin
    ops.addCritRate(player.maxRage - player.currentRage)(ctx, [ctx.parent])
  }
}

@effect({ id: 'hits-per-defense-boost', sourceKind: 'skill' })
export class HitsPerDefenseBoost {
  @on(T.AfterUseSkillCheck)
  static apply(ctx: Frame<T.AfterUseSkillCheck>) {
    if (!conditions.selfUsesSkill(ctx)) return
    const stages = ctx.parent.pet.marks.reduce((sum, m) =>
      m.isActive && !m.isSuppressed && (m.baseId === 'stat_stage_def_up' || m.baseId === 'stat_stage_spd_up')
        ? sum + m.stack : sum, 0)
    const counts = [2, 3, 4, 5] as const
    ops.setMultihit(counts[Math.min(3, stages)])(ctx, [ctx.parent])
  }
}

@effect({ id: 'reflect-quarter-if-attacker-first', sourceKind: 'petMark' })
export class ReflectQuarterIfAttackerFirst {
  @on(T.OnDamage)
  static apply(ctx: Frame<T.OnDamage>) {
    const loss = ctx.parent.result?.hpLoss ?? 0
    if (!conditions.selfBeDamaged(ctx) || !conditions.skillActorDiffersFromOwner(ctx) || ctx.parent.origin.trigger === 'effect') return
    if (loss > 0 && conditions.firstSkillThisTurn(ctx) && !conditions.lastSkillThisTurn(ctx))
      targets.damageOriginPet.apply(ops.dealDamage(Math.min(600, Math.floor(loss / 4))))(ctx)
  }
}

@effect({ id: 'gain-half-next-damage-as-rage', sourceKind: 'petMark' })
export class GainHalfNextDamageAsRage {
  @on(T.OnDamage)
  static apply(ctx: Frame<T.OnDamage>) {
    const loss = ctx.parent.result?.hpLoss ?? 0
    if (!conditions.selfBeDamaged(ctx) || loss <= 0) return
    targets.ownerPet.apply(ops.addRage(Math.min(100, Math.floor(loss / 2))))(ctx)
    targets.sourceMark.apply(ops.removeMark())(ctx)
  }
}

@effect({ id: 'reduce-speed-75', sourceKind: 'petMark' })
export class ReduceSpeed75 {
  @on(T.OnMarkCreated)
  static apply(ctx: Frame<T.OnMarkCreated>) {
    targets.ownerPet.apply(ops.addAttributeModifier('spe', 'delta', -75))(ctx)
  }
}

@effect({ id: 'drop-random-attack-after-large-hit', sourceKind: 'petMark' })
export class DropRandomAttackAfterLargeHit {
  @on(T.OnDamage)
  static apply(ctx: Frame<T.OnDamage>) {
    const loss = ctx.parent.result?.hpLoss ?? 0
    if (loss <= 100 || !conditions.selfBeDamaged(ctx) || !conditions.skillActorDiffersFromOwner(ctx) || ctx.parent.origin.trigger === 'effect') return
    if (conditions.chance(30)(ctx))
      targets.damageOriginPet.apply(ops.changeStatStage(conditions.chance(50)(ctx) ? 'atk' : 'spa', -1))(ctx)
  }
}

@effect({ id: 'heal-30-after-small-hit', sourceKind: 'petMark' })
export class HealAfterSmallHit {
  @on(T.OnDamage)
  static apply(ctx: Frame<T.OnDamage>) {
    const loss = ctx.parent.result?.hpLoss ?? 0
    if (loss > 0 && loss < 100 && ctx.parent.origin.trigger !== 'effect' && conditions.selfUsesSkill(ctx))
      targets.ownerPet.apply(ops.heal(30))(ctx)
  }
}
