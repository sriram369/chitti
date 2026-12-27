import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import {
  type AtomCommandResult,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { T, useGT, useMessages } from "gt-react";
import { type ReactNode, useId, useState } from "react";

import { Alert, AlertDescription } from "./ui/alert";
import { Button } from "./ui/button";
import { DialogFooter } from "./ui/dialog";
import { Label } from "./ui/label";
import { Spinner } from "./ui/spinner";
import { Switch } from "./ui/switch";

export function FormField({
  id,
  label,
  hint,
  children,
}: {
  readonly id: string;
  readonly label: ReactNode;
  readonly hint?: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint === undefined ? null : <p className="text-muted-foreground text-xs">{hint}</p>}
    </div>
  );
}

/** A choice with a line that says what it means, and its switch on the right. */
export function SwitchField({
  label,
  hint,
  checked,
  onChange,
}: {
  readonly label: ReactNode;
  readonly hint: ReactNode;
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <label htmlFor={id} className="block font-medium text-sm/4.5">
          {label}
        </label>
        <p className="text-muted-foreground text-xs">{hint}</p>
      </div>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}

/** Runs the save, closes the dialog when it worked and keeps the reason when it did not. */
export function useFormSave(close: () => void) {
  const gt = useGT();
  const m = useMessages();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async <A, E>(run: () => Promise<AtomCommandResult<A, E>>) => {
    setSaving(true);
    setError(null);
    const result = await run();
    setSaving(false);
    if (result._tag === "Success") {
      close();
      return result.value;
    }
    setError(
      thrownErrorMessage(squashAtomCommandFailure(result), m) ??
        gt`It could not be saved. Try again.`,
    );
    return null;
  };
  return { saving, error, save };
}

/** A long form can be scrolled away from its end, where the error is. */
const showInView = (element: HTMLElement | null) => element?.scrollIntoView({ block: "nearest" });

export function FormError({ error }: { readonly error: string | null }) {
  return error === null ? null : (
    <Alert key={error} ref={showInView} variant="error">
      <AlertDescription>{error}</AlertDescription>
    </Alert>
  );
}

export function FormFooter({
  saving,
  complete,
  onCancel,
  children,
}: {
  readonly saving: boolean;
  readonly complete: boolean;
  readonly onCancel: () => void;
  readonly children: ReactNode;
}) {
  return (
    <DialogFooter>
      <Button variant="ghost" onClick={onCancel}>
        <T>Cancel</T>
      </Button>
      <Button type="submit" variant="accent" disabled={saving || !complete}>
        {saving ? <Spinner /> : null}
        {children}
      </Button>
    </DialogFooter>
  );
}
