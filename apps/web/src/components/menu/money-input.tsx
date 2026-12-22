"use client";

import { Input } from "@vif/ui";
import { useEffect, useRef, useState } from "react";
import { formatAmountInput, parseAmountToCents } from "@/features/menu/model";

export interface MoneyInputProps {
  label: string;
  valueCents: number | undefined;
  onChange: (cents: number | null) => void;
  error?: string | undefined;
  hint?: string | undefined;
  allowEmpty?: boolean;
  disabled?: boolean;
  field?: string;
  id?: string;
}

/**
 * Exact integer-cent money field. Accepts a comma or dot decimal, never uses
 * floating point storage, and only emits values that parse cleanly.
 */
export function MoneyInput({
  label,
  valueCents,
  onChange,
  error,
  hint,
  allowEmpty = false,
  disabled = false,
  field,
  id,
}: MoneyInputProps) {
  const [text, setText] = useState(valueCents === undefined ? "" : formatAmountInput(valueCents));
  const lastEmittedRef = useRef<number | null | undefined>(valueCents);

  useEffect(() => {
    if (valueCents !== lastEmittedRef.current) {
      lastEmittedRef.current = valueCents;
      setText(valueCents === undefined ? "" : formatAmountInput(valueCents));
    }
  }, [valueCents]);

  function handleChange(next: string): void {
    setText(next);
    if (next.trim() === "") {
      if (allowEmpty) {
        lastEmittedRef.current = undefined;
        onChange(null);
      }
      return;
    }
    const cents = parseAmountToCents(next);
    if (cents !== null) {
      lastEmittedRef.current = cents;
      onChange(cents);
    }
  }

  function handleBlur(): void {
    if (text.trim() === "") {
      if (!allowEmpty) {
        setText(valueCents === undefined ? "" : formatAmountInput(valueCents));
      }
      return;
    }
    const cents = parseAmountToCents(text);
    if (cents === null) {
      setText(valueCents === undefined ? "" : formatAmountInput(valueCents));
    } else if (cents !== valueCents) {
      lastEmittedRef.current = cents;
      onChange(cents);
    }
  }

  return (
    <div {...(field ? { "data-field": field } : {})}>
      <Input
        {...(id ? { id } : {})}
        label={label}
        {...(hint ? { hint } : {})}
        error={error}
        value={text}
        inputMode="decimal"
        autoComplete="off"
        disabled={disabled}
        onChange={(event) => handleChange(event.target.value)}
        onBlur={handleBlur}
      />
    </div>
  );
}
