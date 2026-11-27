"use client";

import { useState } from "react";
import { SubmitButton } from "@/components/form-bits";
import { deleteTransaction } from "../actions";

export function DeleteTransaction({ id }: { id: string }) {
  const [confirming, setConfirming] = useState(false);
  return (
    <div className="mt-8 border-t border-line pt-6">
      {confirming ? (
        <form action={deleteTransaction} className="card flex flex-col gap-3 border-bad p-4">
          <input type="hidden" name="id" value={id} />
          <p className="text-sm">Delete this entry? This can't be undone.</p>
          <div className="flex gap-2">
            <SubmitButton className="btn-danger" pendingText="Deleting…">
              Delete entry
            </SubmitButton>
            <button type="button" className="btn-ghost" onClick={() => setConfirming(false)}>
              Keep it
            </button>
          </div>
        </form>
      ) : (
        <button type="button" className="btn-danger" onClick={() => setConfirming(true)}>
          Delete entry
        </button>
      )}
    </div>
  );
}
