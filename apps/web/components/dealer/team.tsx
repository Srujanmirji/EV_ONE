"use client";

import {
  DealerInviteResponse,
  DealerTeamResponse,
  type DealerRole,
} from "@evone/contracts";
import { Button, SelectField } from "@evone/ui";
import { useState } from "react";
import { formatReviewDate } from "@/lib/format";
import { ResourceView } from "./resource-view";
import { useResource } from "./use-resource";

const roleLabel = { OWNER: "Owner", STAFF: "Staff" } as const;

export function DealerTeamPanel({
  dealerId,
  isOwner,
}: {
  dealerId: string;
  isOwner: boolean;
}) {
  const base = `/dealer/api/${dealerId}`;
  const team = useResource(`${base}/team`, DealerTeamResponse);
  const [role, setRole] = useState<DealerRole>("STAFF");
  const [code, setCode] = useState<string | null>(null);
  const invite = async () => {
    setCode(null);
    const body = await team.run(`${base}/invites`, { role });
    if (body) setCode(DealerInviteResponse.parse(body).data.code);
  };
  return (
    <ResourceView resource={team} label="Team">
      {({ members, invites }) => (
        <div className="flex flex-col gap-6">
          <ul className="divide-y divide-line border-y border-line">
            {members.map((member) => (
              <li
                key={member.memberId}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <p className="break-all">
                  <span className="font-semibold">
                    {roleLabel[member.role]}
                  </span>{" "}
                  ·{" "}
                  {member.you ? "You" : `Member ${member.memberId.slice(0, 8)}`}{" "}
                  · joined {formatReviewDate(member.joinedAt)}
                </p>
                {isOwner ? (
                  <Button
                    variant="secondary"
                    disabled={team.busy}
                    onClick={() => {
                      if (
                        window.confirm(
                          "Remove this person? Listings they created are hidden from buyers.",
                        )
                      )
                        void team.run(
                          `${base}/members/${member.memberId}/remove`,
                        );
                    }}
                  >
                    Remove
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
          {isOwner ? (
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-end gap-3">
                <SelectField
                  label="Invite as"
                  value={role}
                  onChange={(event) =>
                    setRole(event.target.value as DealerRole)
                  }
                >
                  <option value="STAFF">Staff</option>
                  <option value="OWNER">Owner</option>
                </SelectField>
                <Button disabled={team.busy} onClick={() => void invite()}>
                  Create invite code
                </Button>
              </div>
              {code ? (
                <p role="status" className="rounded-card bg-mist p-5">
                  Give this code to one person. It works once, for 7 days, and
                  is not shown again:{" "}
                  <span className="font-semibold break-all">{code}</span>
                </p>
              ) : null}
              <ul className="flex flex-col gap-2">
                {invites.map((open) => (
                  <li
                    key={open.inviteId}
                    className="flex flex-wrap items-center justify-between gap-3"
                  >
                    <p className="text-sm">
                      Unused {roleLabel[open.role].toLowerCase()} invite ·
                      expires {formatReviewDate(open.expiresAt)}
                    </p>
                    <Button
                      variant="secondary"
                      disabled={team.busy}
                      onClick={() =>
                        void team.run(`${base}/invites/${open.inviteId}/revoke`)
                      }
                    >
                      Revoke
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      )}
    </ResourceView>
  );
}
