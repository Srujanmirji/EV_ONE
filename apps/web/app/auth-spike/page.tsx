import { notFound, redirect } from "next/navigation";
import { localEmailEnabled } from "@/lib/auth-spike/local-email";

export const dynamic = "force-dynamic";

export default function AuthSpikePage() {
  if (!localEmailEnabled()) notFound();
  redirect("/auth-spike/email");
}
