import { T, useGT } from "gt-react";
import { SearchIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Alert, AlertDescription } from "../ui/alert";
import { Button } from "../ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "../ui/input-group";
import { Skeleton } from "../ui/skeleton";

/** How many rows a list starts with and each press of Show more adds. */
export const CRM_PAGE_LENGTH = 100;

export function CrmSearchInput({
  label,
  value,
  onChange,
}: {
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
}) {
  return (
    <InputGroup className="sm:max-w-64">
      <InputGroupAddon>
        <SearchIcon aria-hidden />
      </InputGroupAddon>
      <InputGroupInput
        type="search"
        aria-label={label}
        placeholder={label}
        maxLength={200}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </InputGroup>
  );
}

/** The card a list sits in, with what to show while it loads, fails or has nothing. */
export function CrmListCard({
  loading,
  error,
  onRetry,
  empty,
  more,
  onMore,
  children,
}: {
  readonly loading: boolean;
  readonly error: string | null;
  readonly onRetry: () => void;
  /** Shown in place of the list. Null when there are rows. */
  readonly empty: ReactNode;
  readonly more: boolean;
  readonly onMore: () => void;
  readonly children: ReactNode;
}) {
  const gt = useGT();
  return (
    <div className="flex min-w-0 flex-col gap-3 rounded-3xl bg-card p-3 shadow-sm/5">
      {error === null ? null : (
        <Alert variant="error">
          <AlertDescription>
            {error}
            <Button size="sm" variant="outline" className="self-start" onClick={onRetry}>
              <T>Try again</T>
            </Button>
          </AlertDescription>
        </Alert>
      )}
      {loading ? (
        error === null ? (
          <div role="status" aria-label={gt`Loading`} className="flex flex-col gap-4 p-2">
            <Skeleton className="h-5 w-2/3" />
            <Skeleton className="h-5 w-1/2" />
            <Skeleton className="h-5 w-3/5" />
          </div>
        ) : null
      ) : (
        (empty ?? children)
      )}
      {more ? (
        <Button size="sm" variant="ghost-muted" className="self-center" onClick={onMore}>
          <T>Show more</T>
        </Button>
      ) : null}
    </div>
  );
}
