export type PasswordProblem =
  | "too_short"
  | "too_long"
  | "no_lower"
  | "no_upper"
  | "no_number"
  | "no_symbol";

export function passwordProblems(password: string): PasswordProblem[] {
  const problems: PasswordProblem[] = [];
  if (password.length < 12) problems.push("too_short");
  if (password.length > 128) problems.push("too_long");
  if (!/[a-z]/.test(password)) problems.push("no_lower");
  if (!/[A-Z]/.test(password)) problems.push("no_upper");
  if (!/[0-9]/.test(password)) problems.push("no_number");
  if (!/[^A-Za-z0-9]/.test(password)) problems.push("no_symbol");
  return problems;
}

export const PASSWORD_RULES: { id: PasswordProblem | "case"; label: string }[] =
  [
    { id: "too_short", label: "At least 12 characters" },
    { id: "case", label: "Small and capital letter" },
    { id: "no_number", label: "A number" },
    { id: "no_symbol", label: "A symbol, like ! or #" },
  ];

export function ruleSatisfied(
  password: string,
  rule: (typeof PASSWORD_RULES)[number]["id"],
): boolean {
  const problems = passwordProblems(password);
  if (rule === "too_short") {
    return !problems.includes("too_short") && !problems.includes("too_long");
  }
  if (rule === "case") {
    return !problems.includes("no_lower") && !problems.includes("no_upper");
  }
  return !problems.includes(rule);
}
