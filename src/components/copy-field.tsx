"use client";

import { Check, Copy } from "lucide-react";
import { useRef, useState } from "react";

export function CopyField({ value, label }: { value: string; label: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard access needs HTTPS on most phones; fall back to selecting the text.
      ref.current?.select();
    }
  }
  return (
    <div className="flex gap-2">
      <label className="sr-only" htmlFor={`copy-${label}`}>
        {label}
      </label>
      <input
        ref={ref}
        id={`copy-${label}`}
        readOnly
        value={value}
        onFocus={(e) => e.currentTarget.select()}
        className="input min-w-0 flex-1 font-mono text-sm"
      />
      <button type="button" onClick={copy} className="btn-ghost shrink-0">
        {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}
