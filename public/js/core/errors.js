// Port of vietify/core/errors.py: what can go wrong, as types a caller can tell apart.
//
//   VietifyError
//   ├── InputError        the user's text is not valid for its language: show the message
//   ├── PhonemizerError   eSpeak is missing or failed: a setup problem
//   ├── ConversionError   the program contradicts itself: a bug
//   └── BatchError        a batch finished, some lines failed: `.failures`

export class VietifyError extends Error {
  constructor(message) {
    super(message);
    this.name = new.target.name;
  }
}

/** The text is not valid input for the language. */
export class InputError extends VietifyError {
  constructor(message, { language = null, token = null, position = null } = {}) {
    super(message);
    this.language = language;
    this.token = token;
    this.position = position;
  }
}

/** eSpeak could not turn the text into IPA. */
export class PhonemizerError extends VietifyError {}

/** An internal step produced something the next step cannot use. */
export class ConversionError extends VietifyError {}

/** A batch was converted, but some lines failed: `failures` is [{ line, stage, message }]. */
export class BatchError extends VietifyError {
  constructor(failures) {
    super(`conversion errors:\n${failures.map((f) => `line ${f.line} ${f.stage}: ${f.message}`).join("\n")}`);
    this.failures = failures;
  }
}
