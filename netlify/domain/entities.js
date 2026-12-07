'use strict';

class DomainEntity {
  constructor(attributes = {}) {
    this.attributes = Object.freeze({ ...attributes });
  }

  get(name) {
    return this.attributes[name];
  }

  toJSON() {
    return { ...this.attributes };
  }
}

class Venue extends DomainEntity {
  static isValidSlug(value) {
    return typeof value === 'string' && /^[a-z0-9-]{1,80}$/.test(value);
  }
}

class Customer extends DomainEntity {
  static isValidId(value) {
    return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
  }

  static isValidAccessCode(value) {
    return typeof value === 'string' && value.length >= 4 && value.length <= 32;
  }
}

class CardTransaction extends DomainEntity {
  static isValidId(value) {
    return Customer.isValidId(value);
  }

  static hasReversalReference(transaction) {
    return Boolean(transaction?.reverses_transaction_id);
  }
}

class Campaign extends DomainEntity {
  static isBoundedMessage(value, maxLength) {
    return typeof value === 'string' && value.length <= maxLength;
  }
}

class PushSubscription extends DomainEntity {
  static isValidEndpoint(value) {
    if (typeof value !== 'string') return false;
    try { return new URL(value).protocol === 'https:'; } catch { return false; }
  }
}

module.exports = { Campaign, CardTransaction, Customer, DomainEntity, PushSubscription, Venue };
