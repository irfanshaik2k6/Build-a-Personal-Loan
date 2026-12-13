export type Frequency = "WEEKLY" | "MONTHLY";
export type InterestMethod = "NONE" | "FLAT" | "SIMPLE_REDUCING";
export type PrincipalMethod = "EQUAL_INSTALMENTS" | "BULLET";
export type PaymentType = "PRINCIPAL" | "INTEREST" | "OTHER";
export type PaymentMethod = "CASH" | "UPI" | "BANK_TRANSFER";
export type Role = "ADMIN" | "CLIENT";

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  CASH: "Cash",
  UPI: "UPI",
  BANK_TRANSFER: "Bank Transfer",
};

export const PAYMENT_TYPE_LABELS: Record<PaymentType, string> = {
  PRINCIPAL: "Principal",
  INTEREST: "Interest",
  OTHER: "Other",
};

export const INTEREST_METHOD_LABELS: Record<InterestMethod, string> = {
  NONE: "No interest",
  FLAT: "Flat",
  SIMPLE_REDUCING: "Simple (reducing balance)",
};

export const FREQUENCY_LABELS: Record<Frequency, string> = {
  WEEKLY: "Weekly",
  MONTHLY: "Monthly",
};

export const PRINCIPAL_METHOD_LABELS: Record<PrincipalMethod, string> = {
  EQUAL_INSTALMENTS: "Equal instalments",
  BULLET: "Bullet (single repayment)",
};
