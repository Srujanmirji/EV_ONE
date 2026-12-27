"use client";

import Link from "next/link";
import type { WorkspaceDestination } from "./workspace-session";
import {
  buttonClasses,
  Button,
  ErrorState,
  Skeleton,
  TextField,
} from "@evone/ui";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  LOCAL_EMAIL_OPERATIONS,
  type LocalEmailOperation,
} from "@evone/contracts";

type State = "loading" | "email" | "code" | "signed-in" | "unavailable";

function call(operation: LocalEmailOperation, body?: object) {
  return fetch(`/auth/email/${operation}`, {
    method: LOCAL_EMAIL_OPERATIONS[operation],
    ...(body
      ? {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {}),
    cache: "no-store",
    signal: AbortSignal.timeout(operation === "send" ? 15000 : 6000),
  });
}

export function LocalEmailForm({
  destination,
}: {
  destination?: WorkspaceDestination;
}) {
  const [state, setState] = useState<State>("loading");
  const [delivery, setDelivery] = useState<"capture" | "smtp" | "email">(
    "capture",
  );
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [pending, setPending] = useState<LocalEmailOperation | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const focusTarget = useRef<string | null>(null);

  useEffect(() => {
    if (state !== "loading") return;
    let current = true;
    async function read() {
      try {
        const response = await call("session");
        if (!response.ok) throw new Error();
        const session: unknown = await response.json();
        if (
          typeof session !== "object" ||
          session === null ||
          !("authenticated" in session) ||
          typeof session.authenticated !== "boolean" ||
          !("delivery" in session) ||
          (session.delivery !== "capture" &&
            session.delivery !== "smtp" &&
            session.delivery !== "email")
        )
          throw new Error();
        if (current) {
          setDelivery(session.delivery);
          setState(session.authenticated ? "signed-in" : "email");
        }
      } catch {
        if (current) setState("unavailable");
      }
    }
    void read();
    return () => {
      current = false;
    };
  }, [state]);

  useEffect(() => {
    const id = focusTarget.current;
    // Controls are disabled while a request runs, and cannot take focus.
    if (id && pending === null) {
      document.getElementById(id)?.focus();
      focusTarget.current = null;
    }
  }, [state, pending]);

  function move(next: State, focus: string) {
    focusTarget.current = focus;
    setState(next);
  }

  async function act(operation: Exclude<LocalEmailOperation, "session">) {
    setError("");
    setNotice("");
    setPending(operation);
    try {
      const response = await call(
        operation,
        operation === "send"
          ? { email: email.trim(), type: "sign-in" }
          : operation === "verify"
            ? { email: email.trim(), otp: code.trim() }
            : {},
      );
      if (response.status === 429 && operation === "send") {
        // Someone else may have used up the sends: an earlier code still works.
        setError(
          "Too many code requests. If a code already reached you, enter it here. Otherwise wait 15 minutes.",
        );
        if (state !== "code") move("code", "evone-local-code");
      } else if (response.status === 429) {
        setError(
          Number(response.headers.get("retry-after")) > 3600
            ? "Too many wrong codes for this address. Try again tomorrow."
            : "Too many attempts. Wait a minute and try again.",
        );
      } else if (
        operation === "verify" &&
        [400, 403].includes(response.status)
      ) {
        setError(
          "This code is invalid or expired. Try again or request a new code.",
        );
      } else if (operation === "send" && response.status === 400) {
        setError(
          delivery === "email"
            ? "Enter a valid email address."
            : "Enter an email address approved for this development test.",
        );
      } else if (operation === "send" && response.status >= 500) {
        setError("The code couldn’t be delivered. Try again.");
      } else if (!response.ok) {
        setError("The request could not be completed. Try again.");
      } else if (operation === "send") {
        setCode("");
        setNotice(
          delivery === "capture"
            ? "A code is ready in the test inbox."
            : "Check your email for the sign-in code.",
        );
        if (state !== "code") move("code", "evone-local-code");
      } else if (operation === "verify") {
        setCode("");
        move("signed-in", "evone-local-signed-in");
      } else {
        setEmail("");
        setCode("");
        setNotice("You signed out.");
        move("email", "evone-local-email");
      }
    } catch {
      setError("Sign-in could not be reached. Try again.");
    } finally {
      // Disabling the form dropped focus: without a move, return to the field.
      focusTarget.current ??=
        state === "signed-in"
          ? "evone-local-signed-in"
          : `evone-local-${state}`;
      setPending(null);
    }
  }

  if (state === "loading") return <Skeleton label="Checking session" />;
  if (state === "unavailable")
    return (
      <ErrorState
        title="Sign-in is unavailable"
        action={<Button onClick={() => setState("loading")}>Try again</Button>}
      >
        Check your connection and try again.
      </ErrorState>
    );
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void act(state === "code" ? "verify" : "send");
  };
  return (
    <div className="flex flex-col gap-4">
      {state === "signed-in" ? (
        <>
          <h2
            id="evone-local-signed-in"
            tabIndex={-1}
            className="font-display text-xl font-semibold"
          >
            Signed in
          </h2>
          <p className="text-secondary">Your EVONE session is active.</p>
          {destination ? (
            <Link
              href={destination}
              className={buttonClasses("primary", "md", "self-start")}
            >
              {
                {
                  "/account": "Continue to your account",
                  "/finance": "Continue to loans and insurance",
                  "/admin/finance": "Continue to finance requests",
                  "/sell": "Continue to seller workspace",
                  "/admin/catalogue": "Continue to catalogue workspace",
                  "/admin/listings": "Continue to listing review",
                  "/admin/products": "Continue to accessories admin",
                  "/admin/articles": "Continue to editorial workspace",
                  "/admin/verifications": "Continue to badge evidence",
                  "/admin/deletion-requests": "Continue to deletion requests",
                  "/admin/charger-reports": "Continue to station reports",
                  "/cart": "Continue to your cart",
                  "/saved": "Continue to saved listings",
                  "/seller/enquiries": "Continue to buyer enquiries",
                  "/dealer": "Continue to dealer console",
                  "/admin/dealers": "Continue to dealer review",
                  "/checkout": "Continue to checkout",
                  "/orders": "Continue to your orders",
                  "/admin/orders": "Continue to order handling",
                }[destination]
              }
            </Link>
          ) : null}
          <Button
            className="self-start"
            variant="secondary"
            loading={pending === "sign-out"}
            loadingLabel="Signing out…"
            onClick={() => void act("sign-out")}
          >
            Sign out
          </Button>
        </>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-4">
          {state === "email" ? (
            <>
              <TextField
                id="evone-local-email"
                label={delivery === "email" ? "Email" : "Test email"}
                type="email"
                autoComplete="email"
                required
                hint={
                  delivery === "email"
                    ? "We send your sign-in code here."
                    : delivery === "smtp"
                      ? "Use the email address approved for this development test."
                      : "Use an address such as buyer@example.test."
                }
                pattern={
                  delivery === "capture"
                    ? ".+@[eE][xX][aA][mM][pP][lL][eE]\\.[tT][eE][sS][tT]"
                    : undefined
                }
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                disabled={pending !== null}
              />
              <Button
                className="self-start"
                type="submit"
                loading={pending === "send"}
                loadingLabel="Requesting code…"
              >
                Send code
              </Button>
            </>
          ) : (
            <>
              <p className="break-all text-secondary">{email}</p>
              <TextField
                id="evone-local-code"
                hint={notice || undefined}
                label="Six-digit code"
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                pattern="[0-9]{6}"
                maxLength={6}
                value={code}
                onChange={(event) => setCode(event.target.value)}
                disabled={pending !== null}
              />
              <div className="flex flex-wrap gap-3">
                <Button
                  type="submit"
                  loading={pending === "verify"}
                  disabled={pending === "send"}
                  loadingLabel="Signing in…"
                >
                  Sign in
                </Button>
                <Button
                  variant="secondary"
                  loading={pending === "send"}
                  disabled={pending === "verify"}
                  loadingLabel="Requesting code…"
                  onClick={() => void act("send")}
                >
                  Request new code
                </Button>
                <Button
                  variant="ghost"
                  disabled={pending !== null}
                  onClick={() => {
                    setError("");
                    setNotice("");
                    setCode("");
                    move("email", "evone-local-email");
                  }}
                >
                  Change email
                </Button>
              </div>
            </>
          )}
        </form>
      )}
      {notice && state !== "code" ? (
        <p role="status" className="text-secondary">
          {notice}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
