import type { ChittiPayment } from "@t3tools/contracts/chittiCrm";
import { T, useGT, useLocale, Var } from "gt-react";
import { EllipsisIcon } from "lucide-react";

import { useMinuteTimestamp } from "~/hooks/useNowMinute";
import { Button } from "../ui/button";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { formatDay, localDay } from "./crm.logic";
import { openCrmDialog } from "./crmDialogStore";
import { useCrmActions } from "./useCrmActions";

/** Says whether it is due, late or paid, and the day. */
export function PaymentDay({ payment }: { readonly payment: ChittiPayment }) {
  const locale = useLocale();
  const today = localDay(useMinuteTimestamp());
  const day = formatDay(payment.day, locale);
  if (payment.status === "paid") {
    return (
      <span className="text-muted-foreground">
        <T>
          Paid <Var>{day}</Var>
        </T>
      </span>
    );
  }
  return payment.day < today ? (
    <span className="text-warning-foreground">
      <T context="a payment that is late">
        Late, due <Var>{day}</Var>
      </T>
    </span>
  ) : (
    <span>
      <T>
        Due <Var>{day}</Var>
      </T>
    </span>
  );
}

export function PaymentMenu({ payment }: { readonly payment: ChittiPayment }) {
  const gt = useGT();
  const actions = useCrmActions();
  return (
    <Menu>
      <MenuTrigger
        render={
          <Button
            size="icon-sm"
            variant="ghost-muted"
            aria-label={gt`Actions for ${{ name: payment.description }}`}
          />
        }
      >
        <EllipsisIcon />
      </MenuTrigger>
      <MenuPopup align="end">
        {payment.status === "paid" ? null : (
          <MenuItem onClick={() => void actions?.markPaid(payment)}>
            <T>Mark as paid today</T>
          </MenuItem>
        )}
        <MenuItem
          onClick={() =>
            openCrmDialog({
              kind: "payment",
              payment,
              customer: { id: payment.customerId, name: payment.customerName },
            })
          }
        >
          <T>Edit</T>
        </MenuItem>
        <MenuItem variant="destructive" onClick={() => void actions?.deletePayment(payment)}>
          <T>Delete</T>
        </MenuItem>
      </MenuPopup>
    </Menu>
  );
}
