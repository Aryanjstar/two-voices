"use client";

import { PASSWORD_RULES, ruleSatisfied } from "@/server/password";

function Tick({ ok }: { ok: boolean }) {
  if (ok) {
    return (
      <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M5 12.500l4.500 4.500L19 7.500" />
      </svg>
    );
  }
  return (
    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="7" />
    </svg>
  );
}

export function PasswordRules({
  password,
  id,
}: {
  password: string;
  id: string;
}) {
  return (
    <ul className="rules" id={id}>
      {PASSWORD_RULES.map((rule) => {
        const ok = ruleSatisfied(password, rule.id);
        return (
          <li key={rule.id} className={ok ? "ok" : undefined}>
            <Tick ok={ok} />
            {rule.label}
          </li>
        );
      })}
    </ul>
  );
}
