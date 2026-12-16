"use client";

import { LocalWorkspaceSession } from "@/components/auth-spike/workspace-session";
import { sellerRequest } from "@/lib/sell/request";
import { SellWorkspace } from "./workspace";

export function SellerSession({ initialDraftId }: { initialDraftId?: string }) {
  return (
    <LocalWorkspaceSession destination="/sell">
      <SellWorkspace request={sellerRequest} initialDraftId={initialDraftId} />
    </LocalWorkspaceSession>
  );
}
