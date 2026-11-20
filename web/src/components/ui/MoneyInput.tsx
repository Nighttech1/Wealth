import { useEffect, useState, type RefObject } from "react";

interface MoneyInputProps extends Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  "type" | "value" | "onChange"
> {
  value: number | "";
  onValueChange: (n: number) => void;
}

export function MoneyInput({ value, onValueChange, className = "", ...rest }: MoneyInputProps) {
  return (
    <input
      type="number"
      inputMode="decimal"
      value={value}
      onChange={(e) => onValueChange(Number(e.target.value) || 0)}
      className={`input-money ${className}`}
      {...rest}
    />
  );
}

interface CommitMoneyInputProps extends Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  "type" | "value" | "onChange" | "onBlur"
> {
  value: number | "";
  /** Вызывается при потере фокуса или Enter — не на каждый символ */
  onCommit: (n: number) => void;
  /** Пока true — commit не вызывается (смена масштаба, размонтирование) */
  skipCommitRef?: RefObject<boolean>;
}

/** Денежный ввод без мгновенного пересчёта на каждый символ */
export function CommitMoneyInput({
  value,
  onCommit,
  skipCommitRef,
  className = "",
  onKeyDown,
  ...rest
}: CommitMoneyInputProps) {
  const [draft, setDraft] = useState("");
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(value === "" || value === 0 ? "" : String(value));
    }
  }, [value, focused]);

  const commit = () => {
    if (skipCommitRef?.current) return;
    const n = draft.trim() === "" ? 0 : Number(draft.replace(",", "."));
    const committed = Number.isFinite(n) ? n : 0;
    const current = value === "" ? 0 : Number(value) || 0;
    if (committed === current) return;
    onCommit(committed);
  };

  return (
    <input
      type="text"
      inputMode="decimal"
      value={focused ? draft : value === "" || value === 0 ? "" : String(value)}
      onFocus={() => {
        setFocused(true);
        setDraft(value === "" || value === 0 ? "" : String(value));
      }}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        commit();
        setFocused(false);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          (e.target as HTMLInputElement).blur();
        }
        onKeyDown?.(e);
      }}
      className={`input-money ${className}`}
      {...rest}
    />
  );
}
