const { timingSafeEqual } = require('crypto');
const { Campaign, Customer, Venue } = require('../domain/entities');

class RequestParser {
  static parseJsonObject(rawBody) {
    try {
      const body = JSON.parse(rawBody || '{}');
      return body && typeof body === 'object' && !Array.isArray(body) ? body : null;
    } catch {
      return null;
    }
  }

  static encodeQueryValue(value) {
    return encodeURIComponent(String(value)).replace(/[!'()*]/g, character =>
      `%${character.charCodeAt(0).toString(16).toUpperCase()}`
    );
  }

  static isWeakPin(value) {
    return typeof value !== 'string' || !/^\d{4}$/.test(value) || /^(\d)\1{3}$/.test(value) ||
      ['0123', '1234', '2345', '3456', '4567', '5678', '6789', '9876', '8765', '7654', '6543', '5432', '4321', '3210'].includes(value);
  }

  static constantTimeEqual(left, right) {
    const leftBuffer = Buffer.from(String(left == null ? '' : left), 'utf8');
    const rightBuffer = Buffer.from(String(right == null ? '' : right), 'utf8');
    const size = Math.max(leftBuffer.length, rightBuffer.length, 1);
    if (size > 4096) return false;
    const paddedLeft = Buffer.alloc(size);
    const paddedRight = Buffer.alloc(size);
    leftBuffer.copy(paddedLeft);
    rightBuffer.copy(paddedRight);
    const equal = timingSafeEqual(paddedLeft, paddedRight);
    return equal && leftBuffer.length === rightBuffer.length;
  }
}

const parseJsonObject = rawBody => RequestParser.parseJsonObject(rawBody);
const isValidRestaurantSlug = value => Venue.isValidSlug(value);
const isValidUuid = value => Customer.isValidId(value);
const isBoundedString = (value, maxLength) => Campaign.isBoundedMessage(value, maxLength);
const isWeakPin = value => RequestParser.isWeakPin(value);
const encodeQueryValue = value => RequestParser.encodeQueryValue(value);
const constantTimeEqual = (left, right) => RequestParser.constantTimeEqual(left, right);

module.exports = {
  constantTimeEqual,
  encodeQueryValue,
  isBoundedString,
  isWeakPin,
  isValidRestaurantSlug,
  isValidUuid,
  parseJsonObject,
  RequestParser
};
