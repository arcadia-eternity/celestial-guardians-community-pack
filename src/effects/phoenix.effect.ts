import {
  conditions,
  defineEffectState,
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

const blockedRound = defineEffectState({
  id: 'celestial-guardians-community:holy-fire-blocked-round', type: 'number', default: -1,
})
const blockedPet = defineEffectState({
  id: 'celestial-guardians-community:holy-fire-blocked-pet', type: 'string', default: '',
})

@effect({ id: 'burn-and-lock-skills-on-defeat', sourceKind: 'petMark' })
export class BurnAndLockSkillsOnDefeat {
  @on(T.OnDefeat)
  static defeat(ctx: Frame<T.OnDefeat>, content: EffectModuleContext) {
    if (ctx.parent.target.id !== ctx.read(targets.ownerPet.first())?.id) return
    const target = ctx.read(targets.opponentActive.first())
    if (!target) return
    ctx.ops.setEffectState(blockedPet, target.id)
    ctx.ops.setEffectState(blockedRound, ctx.parent.battle.currentTurn + 1)
    ops.addMark(mark(content, 'mark_shaoshang'))(ctx, [target])
  }

  @on(T.BeforeUseSkillCheck)
  static block(ctx: Frame<T.BeforeUseSkillCheck>) {
    if (ctx.parent.battle.currentTurn === ctx.getEffectState(blockedRound)
      && ctx.parent.pet.id === ctx.getEffectState(blockedPet)) ops.disableContext()(ctx, [ctx.parent])
  }
}

@effect({ id: 'burn-ten-percent-on-attack-hit', sourceKind: 'petMark' })
export class BurnOnAttackHit {
  @on(T.OnHit)
  static apply(ctx: Frame<T.OnHit>, content: EffectModuleContext) {
    if (conditions.ownerUsesSkill(ctx) && ctx.parent.currentHitCount === 1 && ctx.parent.category !== 'Status'
      && ctx.parent.actualTarget && conditions.chance(10)(ctx))
      ops.addMark(mark(content, 'mark_shaoshang'))(ctx, [ctx.parent.actualTarget])
  }
}

@effect({ id: 'burn-owner-on-critical', sourceKind: 'petMark' })
export class BurnOwnerOnCritical {
  @on(T.OnHit)
  static apply(ctx: Frame<T.OnHit>, content: EffectModuleContext) {
    if (conditions.ownerUsesSkill(ctx) && ctx.parent.category !== 'Status' && ctx.parent.crit && ctx.parent.currentHitCount === 1)
      ops.addMark(mark(content, 'mark_shaoshang'))(ctx, [ctx.parent.pet])
  }
}

@effect({ id: 'add-hit-to-next-attack', sourceKind: 'petMark' })
export class AddHitToNextAttack {
  @on(T.BeforeMultiHit)
  static add(ctx: Frame<T.BeforeMultiHit>) {
    if (!conditions.ownerUsesSkill(ctx) || ctx.parent.category === 'Status') return
    ops.addMultihitResult(1)(ctx, [ctx.parent])
    targets.sourceMark.apply(ops.removeMark())(ctx)
  }
}

@effect({ id: 'grant-fire-sparrow-spirit', sourceKind: 'skill' })
export class GrantFireSparrowSpirit {
  @on(T.OnHit)
  static apply(ctx: Frame<T.OnHit>, content: EffectModuleContext) {
    if (conditions.selfUsesSkill(ctx) && ctx.parent.actualTarget)
      ops.addMark(mark(content, content.id('mark_huoqueling')))(ctx, [ctx.parent.actualTarget])
  }
}

@effect({ id: 'grant-extra-strike-ten-percent', sourceKind: 'skill' })
export class GrantExtraStrike {
  @on(T.OnHit)
  static apply(ctx: Frame<T.OnHit>, content: EffectModuleContext) {
    if (conditions.selfUsesSkill(ctx) && ctx.parent.currentHitCount === 1 && conditions.chance(10)(ctx))
      ops.addMark(mark(content, content.id('mark_lianji_xiayicigongji')))(ctx, [ctx.parent.pet])
  }
}

@effect({ id: 'add-owner-rage-as-fixed-damage', sourceKind: 'skill' })
export class AddRageDamage {
  @on(T.OnHit)
  static apply(ctx: Frame<T.OnHit>) {
    if (conditions.selfUsesSkill(ctx) && ctx.parent.actualTarget && ctx.parent.currentHitCount === 1)
      ops.dealDamage(ctx.parent.origin.currentRage)(ctx, [ctx.parent.actualTarget])
  }
}

@effect({ id: 'convert-hp-to-power-below-half', sourceKind: 'skill' })
export class ConvertHpToPower {
  @on(T.BeforeHit)
  static apply(ctx: Frame<T.BeforeHit>) {
    if (!conditions.selfUsesSkill(ctx) || ctx.parent.currentHitCount !== 1) return
    const pet = ctx.parent.pet
    if (pet.currentHp * 2 >= pet.stat.maxHp) return
    ops.addPower(pet.currentHp - 1)(ctx, [ctx.parent])
    targets.ownerPet.property('currentHp').apply(ops.assign(1))(ctx)
  }
}

function firstShortCombo(ctx: Frame<T.BeforeHit | T.OnMiss>) {
  return conditions.selfUsesSkill(ctx) && ctx.parent.multihitResult < 4 && ctx.parent.currentHitCount === 1
}

@effect({ id: 'heal-on-short-combo', sourceKind: 'skill' })
export class HealOnShortCombo {
  @on(T.OnMiss)
  static miss(ctx: Frame<T.OnMiss>) {
    HealOnShortCombo.apply(ctx)
  }

  @on(T.BeforeHit)
  static apply(ctx: Frame<T.BeforeHit | T.OnMiss>) {
    if (firstShortCombo(ctx)) ops.heal(Math.floor(ctx.parent.pet.stat.maxHp * 17 / 100))(ctx, [ctx.parent.pet])
  }
}

@effect({ id: 'raise-special-attack-on-short-combo', sourceKind: 'skill' })
export class RaiseSpecialAttackOnShortCombo {
  @on(T.OnMiss)
  static miss(ctx: Frame<T.OnMiss>) {
    RaiseSpecialAttackOnShortCombo.apply(ctx)
  }

  @on(T.BeforeHit)
  static apply(ctx: Frame<T.BeforeHit | T.OnMiss>) {
    if (firstShortCombo(ctx)) ops.changeStatStage('spa', 1)(ctx, [ctx.parent.pet])
  }
}

@effect({ id: 'raise-speed-on-short-combo', sourceKind: 'skill' })
export class RaiseSpeedOnShortCombo {
  @on(T.OnMiss)
  static miss(ctx: Frame<T.OnMiss>) {
    RaiseSpeedOnShortCombo.apply(ctx)
  }

  @on(T.BeforeHit)
  static apply(ctx: Frame<T.BeforeHit | T.OnMiss>) {
    if (firstShortCombo(ctx)) ops.changeStatStage('spe', 1)(ctx, [ctx.parent.pet])
  }
}

@effect({ id: 'gain-rage-on-short-combo', sourceKind: 'skill' })
export class GainRageOnShortCombo {
  @on(T.OnMiss)
  static miss(ctx: Frame<T.OnMiss>) {
    GainRageOnShortCombo.apply(ctx)
  }

  @on(T.BeforeHit)
  static apply(ctx: Frame<T.BeforeHit | T.OnMiss>) {
    if (firstShortCombo(ctx)) ops.addRage(30)(ctx, [ctx.parent.pet])
  }
}

@effect({ id: 'lower-speed-on-short-combo-hit', sourceKind: 'skill' })
export class LowerSpeedOnShortComboHit {
  @on(T.BeforeHit)
  static apply(ctx: Frame<T.BeforeHit>) {
    if (firstShortCombo(ctx) && ctx.parent.actualTarget) ops.changeStatStage('spe', -1)(ctx, [ctx.parent.actualTarget])
  }
}

@effect({ id: 'lower-attack-on-short-combo-hit', sourceKind: 'skill' })
export class LowerAttackOnShortComboHit {
  @on(T.BeforeHit)
  static apply(ctx: Frame<T.BeforeHit>) {
    if (firstShortCombo(ctx) && ctx.parent.actualTarget) ops.changeStatStage('atk', -1)(ctx, [ctx.parent.actualTarget])
  }
}

@effect({ id: 'burn-when-outdamaged', sourceKind: 'skill' })
export class BurnWhenOutdamaged {
  @on(T.TurnEnd)
  static compare(ctx: Frame<T.TurnEnd>, content: EffectModuleContext) {
    const source = ctx.read(targets.sourceSkill.first())
    if (!source) return
    // Only completed casts expose a damage summary. Compare direct HP loss against the
    // original target after both actions, independent of which pet acted first.
    const casts = ctx.parent.contexts.filter(action => action.type === 'use-skill') as Frame<T.OnHit>['parent'][]
    const own = casts.find(cast => cast.skill.id === source.id && cast.hitResult && cast.damageSummary)
    if (!own?.actualTarget?.isAlive) return
    const incoming = casts.filter(cast => cast.pet.id === own.actualTarget!.id)
      .flatMap(cast => cast.damageSummary?.hits ?? [])
      .reduce((sum, hit) => sum + (hit.targetId === own.pet.id ? hit.hpLoss : 0), 0)
    if ((own.damageSummary?.totalHpLoss ?? 0) < incoming)
      ops.addMark(mark(content, 'mark_shaoshang'))(ctx, [own.actualTarget])
  }
}
