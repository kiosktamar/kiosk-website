// lib/client/validators/FieldValidator.ts — abstract base class of the form field validators.

/**
 * Validates one form field before anything is sent to the server.
 * The base class owns the shared part (trimming and the "required" rule);
 * each subclass implements only the rule that is special to it.
 */
export abstract class FieldValidator {
  constructor(private readonly requiredMessage: string) {}

  /** Returns the Hebrew message to show under the field, or undefined when the value is valid. */
  validate(raw: string): string | undefined {
    const value = this.normalize(raw);
    if (value === '') return this.requiredMessage;
    return this.checkRule(value);
  }

  protected normalize(raw: string): string {
    return raw.trim();
  }

  /** The special rule; called only with a non-empty value. */
  protected abstract checkRule(value: string): string | undefined;
}
