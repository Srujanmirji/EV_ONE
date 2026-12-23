import { notFound, redirect } from "next/navigation";
import { authEnabled } from "@/lib/auth-spike/local-email";

export const dynamic = "force-dynamic";

export default function AuthSpikePage() {
  if (!authEnabled()) notFound();
  redirect("/login");
}
