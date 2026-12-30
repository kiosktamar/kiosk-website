import { describe, expect, it } from 'vitest';
import {
  FieldValidator,
  PasswordValidator,
  TextLengthValidator,
  adminPasswordValidator,
  fullNameValidator,
  phoneValidator,
  priceValidator,
  stockCountValidator,
  studentPasswordValidator,
  validatePasswordConfirm,
} from './index';

describe('field validators', () => {
  it('form a class hierarchy rooted at FieldValidator', () => {
    expect(studentPasswordValidator).toBeInstanceOf(PasswordValidator);
    expect(studentPasswordValidator).toBeInstanceOf(TextLengthValidator);
    expect(studentPasswordValidator).toBeInstanceOf(FieldValidator);
  });

  it('apply the inherited required rule before the special rule', () => {
    expect(fullNameValidator.validate('   ')).toBe('יש להזין שם מלא');
    expect(phoneValidator.validate('')).toBe('יש להזין מספר טלפון');
  });

  it('full name: trims and checks the length range', () => {
    expect(fullNameValidator.validate(' א ')).toBeDefined();
    expect(fullNameValidator.validate(' דן ')).toBeUndefined();
    expect(fullNameValidator.validate('א'.repeat(41))).toBeDefined();
  });

  it('passwords: count spaces as characters and use a stricter minimum for the admin', () => {
    expect(studentPasswordValidator.validate(' 1234 ')).toBeUndefined();
    expect(studentPasswordValidator.validate('12345')).toBeDefined();
    expect(adminPasswordValidator.validate('12345678901')).toBeDefined();
    expect(adminPasswordValidator.validate('123456789012')).toBeUndefined();
    expect(validatePasswordConfirm('abc', 'abd')).toBeDefined();
    expect(validatePasswordConfirm('abc', 'abc')).toBeUndefined();
  });

  it('phone: checks the Israeli mobile pattern', () => {
    expect(phoneValidator.validate('050-123-4567')).toBeUndefined();
    expect(phoneValidator.validate('03-1234567')).toBeDefined();
  });

  it('price: checks format and maximum', () => {
    expect(priceValidator.validate('0')).toBeUndefined();
    expect(priceValidator.validate('12.50')).toBeUndefined();
    for (const bad of ['-1', 'abc', '1.234', '1000.01']) expect(priceValidator.validate(bad)).toBeDefined();
  });

  it('stock count: accepts only whole numbers in range', () => {
    expect(stockCountValidator.validate('0')).toBeUndefined();
    for (const bad of ['-1', '1.5', '1e3', '100001']) expect(stockCountValidator.validate(bad)).toBeDefined();
  });
});
