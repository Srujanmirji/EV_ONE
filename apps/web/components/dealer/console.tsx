"use client";

import {
  DealerApplicationRequest,
  DealerMembershipListResponse,
  type DealerMembership,
} from "@evone/contracts";
import { Button, Card, EmptyState, TextField } from "@evone/ui";
import { useState, type FormEvent } from "react";
import { LocalWorkspaceSession } from "@/components/auth/workspace-session";
import { formatReviewDate } from "@/lib/format";
import { DealerInventory } from "./inventory";
import { DealerLeads } from "./leads";
import { ResourceView } from "./resource-view";
import { DealerTeamPanel } from "./team";
import { useResource } from "./use-resource";

const tabs = ["Inventory", "Leads", "Team"] as const;

function Dealership({
  dealer,
  selling,
}: {
  dealer: DealerMembership;
  selling: boolean;
}) {
  const [tab, setTab] = useState<(typeof tabs)[number]>("Inventory");
  const approved = dealer.status === "APPROVED";
  return (
    <section
      aria-label={dealer.displayName}
      className="flex flex-col gap-4 border-t border-line pt-6"
    >
      <div>
        <h2 className="font-display text-2xl font-semibold break-words">
          {dealer.displayName}
        </h2>
        <p className="text-sm text-secondary">
          {dealer.city} · {dealer.role === "OWNER" ? "Owner" : "Staff"} ·{" "}
          {dealer.status.toLowerCase()}
        </p>
        {dealer.verification ? (
          <p className="mt-2 text-sm">
            Checked: {dealer.verification.scope} · valid until{" "}
            {formatReviewDate(dealer.verification.expiresAt)}
          </p>
        ) : null}
      </div>
      {approved ? (
        <>
          <div className="flex flex-wrap gap-2">
            {tabs.map((name) => (
              <Button
                key={name}
                variant={tab === name ? "primary" : "secondary"}
                aria-pressed={tab === name}
                onClick={() => setTab(name)}
              >
                {name}
              </Button>
            ))}
          </div>
          {tab === "Inventory" ? (
            <DealerInventory dealerId={dealer.dealerId} selling={selling} />
          ) : tab === "Leads" ? (
            <DealerLeads dealerId={dealer.dealerId} />
          ) : (
            <DealerTeamPanel
              dealerId={dealer.dealerId}
              isOwner={dealer.role === "OWNER"}
            />
          )}
        </>
      ) : (
        <p className="max-w-prose">
          {dealer.status === "PENDING"
            ? "Waiting for review. Inventory, leads and invites open after approval."
            : `Dealer access is closed. ${dealer.reviewReason ?? ""}`}
        </p>
      )}
    </section>
  );
}

const fields = [
  ["legalName", "Legal trading name", "organization"],
  ["displayName", "Name buyers see", "off"],
  ["city", "City", "address-level2"],
  ["contactPhone", "Business mobile number (10 digits)", "tel-national"],
] as const;

/** `selling`: whether the sell wizard is switched on; only the server knows. */
export function DealerConsole({ selling = false }: { selling?: boolean }) {
  const mine = useResource("/dealer/api/me", DealerMembershipListResponse);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const apply = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const parsed = DealerApplicationRequest.safeParse(
      Object.fromEntries(new FormData(form)),
    );
    setErrors(
      parsed.success
        ? {}
        : Object.fromEntries(
            parsed.error.issues.map((issue) => [
              String(issue.path[0]),
              issue.path[0] === "contactPhone"
                ? "Enter a 10-digit Indian mobile number."
                : "Enter at least 2 characters.",
            ]),
          ),
    );
    if (
      parsed.success &&
      (await mine.run("/dealer/api/applications", parsed.data))
    )
      form.reset();
  };
  const accept = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const code = String(new FormData(form).get("code")).trim();
    if (await mine.run("/dealer/api/invites/accept", { code })) form.reset();
  };
  return (
    <ResourceView resource={mine} label="Dealer workspace">
      {(dealers) => (
        <div className="flex flex-col gap-8">
          {dealers.length === 0 ? (
            <EmptyState title="No dealership yet">
              Apply below, or enter an invite code from a dealer owner.
            </EmptyState>
          ) : (
            dealers.map((dealer) => (
              <Dealership
                key={dealer.dealerId}
                dealer={dealer}
                selling={selling}
              />
            ))
          )}
          <Card className="p-5 sm:p-8">
            <form onSubmit={accept} className="flex flex-col gap-4">
              <h2 className="font-display text-xl font-semibold">
                Join a dealer
              </h2>
              <TextField
                label="Invite code"
                name="code"
                required
                minLength={16}
                autoComplete="off"
              />
              <Button
                type="submit"
                variant="secondary"
                disabled={mine.busy}
                className="self-start"
              >
                Join
              </Button>
            </form>
          </Card>
          <Card className="p-5 sm:p-8">
            <form onSubmit={apply} noValidate className="flex flex-col gap-4">
              <h2 className="font-display text-xl font-semibold">
                Apply as a dealer
              </h2>
              {fields.map(([name, label, autoComplete]) => (
                <TextField
                  key={name}
                  name={name}
                  label={label}
                  autoComplete={autoComplete}
                  error={errors[name]}
                  required
                />
              ))}
              <Button type="submit" disabled={mine.busy} className="self-start">
                Send application
              </Button>
            </form>
          </Card>
        </div>
      )}
    </ResourceView>
  );
}

export function DealerConsoleSession({ selling }: { selling: boolean }) {
  return (
    <LocalWorkspaceSession destination="/dealer">
      <DealerConsole selling={selling} />
    </LocalWorkspaceSession>
  );
}
