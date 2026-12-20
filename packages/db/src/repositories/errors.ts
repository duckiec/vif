/** Domain-level repository errors mapped to HTTP problems by the API layer. */
export class RepositoryError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = new.target.name;
    this.code = code;
  }
}

export class SessionAlreadyOpenError extends RepositoryError {
  constructor(tableId: string) {
    super("session_already_open", `Table ${tableId} already has an open session.`);
  }
}

export class CheckAlreadyClosedError extends RepositoryError {
  constructor(checkId: string) {
    super("check_already_closed", `Check ${checkId} is already closed.`);
  }
}

export class CheckNotFoundError extends RepositoryError {
  constructor(checkId: string) {
    super("check_not_found", `Check ${checkId} was not found.`);
  }
}

export class PaymentBalanceError extends RepositoryError {
  readonly expectedCents: number;
  readonly paidCents: number;

  constructor(checkId: string, expectedCents: number, paidCents: number) {
    super(
      "balance_outstanding",
      `Check ${checkId} has balance ${expectedCents - paidCents} cents outstanding.`,
    );
    this.expectedCents = expectedCents;
    this.paidCents = paidCents;
  }
}
