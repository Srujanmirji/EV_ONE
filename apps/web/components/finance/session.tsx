"use client";

import { LocalWorkspaceSession } from "@/components/auth/workspace-session";
import { LeadForm } from "./lead-form";

export function LeadForms() {
  return (
    <LocalWorkspaceSession destination="/finance">
      <div className="grid items-start gap-12 lg:grid-cols-2">
        {(["LOAN", "INSURANCE"] as const).map((purpose) => (
          <section key={purpose} className="flex flex-col gap-4">
            <h3 className="font-display text-xl font-semibold">
              {purpose === "LOAN" ? "Ask about a loan" : "Ask about insurance"}
            </h3>
            <LeadForm purpose={purpose} />
          </section>
        ))}
      </div>
    </LocalWorkspaceSession>
  );
}
