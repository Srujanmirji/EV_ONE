"use client";

import { DealerMembershipListResponse } from "@evone/contracts";
import { SelectField } from "@evone/ui";
import { useEffect, useState } from "react";
import { privateRequest } from "@/components/leads/request";

/** Offered only to members of an approved dealer; everyone else sells as themselves. */
export function SellAs({
  value,
  onChange,
}: {
  value: string;
  onChange: (dealerId: string) => void;
}) {
  const [dealers, setDealers] = useState<{ id: string; name: string }[]>([]);
  useEffect(() => {
    let active = true;
    privateRequest("/sell/api/dealer/me")
      .then((body) => DealerMembershipListResponse.parse(body).data)
      .then(
        (rows) => {
          if (active)
            setDealers(
              rows
                .filter((row) => row.status === "APPROVED")
                .map((row) => ({ id: row.dealerId, name: row.displayName })),
            );
        },
        // The dealer workspace is optional and off by default.
        () => undefined,
      );
    return () => {
      active = false;
    };
  }, []);
  if (!dealers.length) return null;
  return (
    <SelectField
      label="Sell as"
      hint="This cannot be changed after the draft is created."
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      <option value="">Myself</option>
      {dealers.map((dealer) => (
        <option key={dealer.id} value={dealer.id}>
          {dealer.name}
        </option>
      ))}
    </SelectField>
  );
}
