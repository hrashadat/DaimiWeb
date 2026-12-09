'use strict';

/** Business rules for stamp progress, bonus accrual, and normalized card values. */
class BonusService {
  static getStampGoal(restaurant) {
    const goal = Number(restaurant?.stamp_goal);
    return Number.isInteger(goal) && goal > 0 ? goal : 5;
  }

  static getStampCount(card) {
    const count = Number(card?.stamps_count);
    return Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
  }

  static roundMoney(value) {
    return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
  }

  static getTotalSpent(card) {
    const totalSpent = Number(card?.total_spent);
    return Number.isFinite(totalSpent) ? Math.max(0, this.roundMoney(totalSpent)) : 0;
  }

  static calculateBonusAmount(restaurant, totalSpent) {
    const mode = String(restaurant?.bonus_mode || 'fixed').trim().toLowerCase();
    const configuredAmount = Number(
      mode === 'percent'
        ? restaurant?.bonus_percent || 0
        : restaurant?.bonus_fixed_amount ?? 10
    );
    const amount = mode === 'percent'
      ? (this.getTotalSpent({ total_spent: totalSpent }) * configuredAmount) / 100
      : configuredAmount;
    if (!Number.isFinite(amount)) return 0;
    return Math.max(0, this.roundMoney(amount));
  }

  static getStoredBonusBalance(card) {
    const balance = Number(card?.bonus_balance);
    return Number.isFinite(balance) ? Math.max(0, this.roundMoney(balance)) : 0;
  }

  static getStoredBonusCarryover(card) {
    const balance = Number(card?.bonus_carryover);
    return Number.isFinite(balance) ? Math.max(0, this.roundMoney(balance)) : 0;
  }

  static getBonusCycleBalance(restaurant, card) {
    const storedBonus = this.getStoredBonusBalance(card);
    const mode = String(restaurant?.bonus_mode || 'fixed').trim().toLowerCase();
    if (mode === 'text') return 0;
    // Percentage bonuses are accrued and rounded per transaction by the database.
    // Recomputing from total_spent can differ by cents and show more than the RPC
    // will allow staff to redeem. The stored balance is the authoritative amount.
    if (mode === 'percent') return storedBonus;
    const unlocked = this.getStampCount(card) >= this.getStampGoal(restaurant);
    const wasUnlocked = card?.reward_unlocked === true;
    const pendingFixedBonus = unlocked && !wasUnlocked ? this.calculateBonusAmount(restaurant, 0) : 0;
    return this.roundMoney(Math.max(0, storedBonus + pendingFixedBonus));
  }

  static getBonusBalance(restaurant, card) {
    if (String(restaurant?.bonus_mode || 'fixed').trim().toLowerCase() === 'text') return 0;
    return this.roundMoney(this.getBonusCycleBalance(restaurant, card) + this.getStoredBonusCarryover(card));
  }

  static normalizeCard(restaurant, card) {
    const stampsCount = this.getStampCount(card);
    const totalSpent = this.getTotalSpent(card);
    const textBonusMode = String(restaurant?.bonus_mode || 'fixed').trim().toLowerCase() === 'text';
    const bonusCarryover = textBonusMode ? 0 : this.getStoredBonusCarryover(card);
    const bonusCycleBalance = this.getBonusCycleBalance(restaurant, card);
    const bonusBalance = this.roundMoney(bonusCycleBalance + bonusCarryover);
    return {
      ...card,
      stamps_count: stampsCount,
      reward_unlocked: stampsCount >= this.getStampGoal(restaurant),
      total_spent: totalSpent,
      bonus_balance: bonusBalance,
      bonus_carryover: bonusCarryover,
      bonus_cycle_balance: bonusCycleBalance
    };
  }
}

module.exports = {
  BonusService,
  calculateBonusAmount: (...args) => BonusService.calculateBonusAmount(...args),
  getBonusBalance: (...args) => BonusService.getBonusBalance(...args),
  getBonusCycleBalance: (...args) => BonusService.getBonusCycleBalance(...args),
  getStoredBonusCarryover: (...args) => BonusService.getStoredBonusCarryover(...args),
  getStoredBonusBalance: (...args) => BonusService.getStoredBonusBalance(...args),
  getStampCount: (...args) => BonusService.getStampCount(...args),
  getStampGoal: (...args) => BonusService.getStampGoal(...args),
  getTotalSpent: (...args) => BonusService.getTotalSpent(...args),
  normalizeCard: (...args) => BonusService.normalizeCard(...args),
  roundMoney: (...args) => BonusService.roundMoney(...args)
};
