// lib/client/validators/validators.ts — concrete field validators, all derived from FieldValidator.
// These give immediate feedback; the server validates every request again (lib/validation).

import { SERVER_ERRORS } from '@/lib/contracts/errors';
import {
  ADMIN_PASSWORD_MIN,
  AI_TEXT_MAX,
  CATEGORY_NAME_MAX,
  NAME_MAX,
  NAME_MIN,
  PASSWORD_MAX,
  PASSWORD_MIN,
  PRICE_MAX_AGOROT,
  PRODUCT_NAME_MAX,
  STOCK_COUNT_MAX,
  TOPPING_NAME_MAX,
} from '@/lib/contracts/limits';
import { Money } from '@/lib/domain/Money';
import { PhoneNumber } from '@/lib/domain/PhoneNumber';
import { FieldValidator } from './FieldValidator';

/** Text whose length must be in a range. */
export class TextLengthValidator extends FieldValidator {
  constructor(
    requiredMessage: string,
    private readonly min: number,
    private readonly max: number,
  ) {
    super(requiredMessage);
  }

  protected checkRule(value: string): string | undefined {
    if (value.length >= this.min && value.length <= this.max) return undefined;
    return this.min > 1 ? `יש להזין ${this.min} עד ${this.max} תווים` : `אפשר להזין עד ${this.max} תווים`;
  }
}

/** A password is a text with a length range, except that spaces are part of it. */
export class PasswordValidator extends TextLengthValidator {
  protected override normalize(raw: string): string {
    return raw;
  }
}

/** Israeli mobile number pattern. */
export class PhoneValidator extends FieldValidator {
  constructor() {
    super('יש להזין מספר טלפון');
  }

  protected checkRule(value: string): string | undefined {
    return PhoneNumber.isValid(value) ? undefined : SERVER_ERRORS.INVALID_PHONE.message;
  }
}

/** Price in shekels, up to two decimal digits. */
export class PriceValidator extends FieldValidator {
  constructor() {
    super('יש להזין מחיר');
  }

  protected checkRule(value: string): string | undefined {
    const agorot = Money.parseShekelInput(value);
    if (agorot === null) return 'יש להזין מחיר תקין בשקלים, למשל 12 או 12.50';
    if (agorot > PRICE_MAX_AGOROT) return `המחיר יכול להיות עד ${Money.format(PRICE_MAX_AGOROT)}`;
    return undefined;
  }
}

/** Whole number in a range. */
export class IntegerRangeValidator extends FieldValidator {
  constructor(
    requiredMessage: string,
    private readonly min: number,
    private readonly max: number,
  ) {
    super(requiredMessage);
  }

  protected checkRule(value: string): string | undefined {
    const parsed = Number(value);
    if (/^-?\d+$/.test(value) && parsed >= this.min && parsed <= this.max) return undefined;
    return `יש להזין מספר שלם בין ${this.min} ל-${this.max}`;
  }
}

export const fullNameValidator = new TextLengthValidator('יש להזין שם מלא', NAME_MIN, NAME_MAX);
export const categoryNameValidator = new TextLengthValidator('יש להזין שם', 1, CATEGORY_NAME_MAX);
export const productNameValidator = new TextLengthValidator('יש להזין שם', 1, PRODUCT_NAME_MAX);
export const toppingNameValidator = new TextLengthValidator('יש להזין שם', 1, TOPPING_NAME_MAX);
export const aiTextValidator = new TextLengthValidator('יש לכתוב תיאור של הפריט', 1, AI_TEXT_MAX);
export const phoneValidator = new PhoneValidator();
export const priceValidator = new PriceValidator();
export const stockCountValidator = new IntegerRangeValidator('יש להזין כמות', 0, STOCK_COUNT_MAX);
export const currentPasswordValidator = new PasswordValidator('יש להזין סיסמה נוכחית', 1, PASSWORD_MAX);
export const studentPasswordValidator = new PasswordValidator('יש להזין סיסמה', PASSWORD_MIN, PASSWORD_MAX);
export const adminPasswordValidator = new PasswordValidator(
  'יש להזין סיסמה חדשה',
  ADMIN_PASSWORD_MIN,
  PASSWORD_MAX,
);

/** Two-field rule: the confirmation must equal the password. */
export function validatePasswordConfirm(password: string, confirm: string): string | undefined {
  return password === confirm ? undefined : SERVER_ERRORS.PASSWORD_MISMATCH.message;
}
