# Decimal arithmetic

Only import calculateDecimal and its neutral types from @shennong/utils/decimal. The existing root/CSV exports do not aggregate this capability.

Operations: multiply, subtract, divide. Operands: finite numbers or decimal strings. Rounding: isolated decimal.js 10.4.3 clone, precision 20, ROUND_HALF_UP; each call rounds to 0–20 decimal places and returns a finite number. Use each returned value explicitly as the next operation's input.

Strings permit signs, decimal points and scientific notation without whitespace. Maximum length is 256 characters; maximum absolute explicit exponent is 324. Inputs are checked before operand construction. Original strings are not converted to numbers or rounded before arithmetic. Input range checks reject number overflow; final finite underflow to signed zero is allowed. Number inputs cannot recover precision already lost by the caller.

Invalid types/notation/operations throw TypeError. Invalid rounding places, exceeded budgets, divide by zero and non-finite input/result ranges throw RangeError. Business empty-value defaults and zero-total rules belong to the application.

Run the controlled gate through pnpm --filter @shennong/utils run verify:decimal -- <installed-toolchain-root> [immutable-rollback-tar]. Eight sequential gates cover full package typecheck, fail-stop negatives, old/new tests, root build, isolated build, pack once, actual public artifact/declarations, and same-tar ES2015 Chromium. A failed child stops the chain. The script neither publishes nor installs.

Rollback is the registered 5.8.1-csv.20261008.1 tar, pinned by SHA256; a Git revision or differently packed local archive is not a substitute. The successful receipt binds tar, extracted files and source hashes; approval and registry verification remain separate.
