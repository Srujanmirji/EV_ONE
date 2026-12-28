import { buttonClasses } from "@evone/ui";
import Link from "next/link";
import { Icon, type IconName } from "@/components/home/icons";
import { accountEnabled } from "@/lib/account/config";
import { authEnabled } from "@/lib/auth/local-email";
import { enquiriesEnabled } from "@/lib/enquiry/config";
import { primaryNav, SELL_SECTION } from "@/lib/site";
import { MobileNav, NavLink } from "./nav-client";

const iconLink =
  "hidden size-11 items-center justify-center rounded-full hover:bg-mist/20 md:inline-flex";

export function SiteHeader() {
  const account = accountEnabled();
  // Each icon appears only while its page exists; the others are 404s.
  const icons: [string, IconName, string][] = [
    ["/used-evs", "search", "Search used EVs"],
  ];
  if (enquiriesEnabled()) icons.push(["/saved", "heart", "Saved EVs"]);
  if (authEnabled())
    icons.push([account ? "/account" : "/login", "user", "Your account"]);
  return (
    <header
      data-site-header
      className="sticky top-0 z-20 border-b border-line bg-pearl/95 backdrop-blur supports-[backdrop-filter]:bg-pearl/80"
    >
      <div className="mx-auto flex w-full max-w-content items-center justify-between gap-4 px-4 py-3 sm:px-8">
        <Link
          href="/"
          aria-label="EVONE home"
          className="inline-flex min-h-11 items-center gap-2 font-display text-xl font-bold tracking-widest"
        >
          <Icon name="bolt" />
          EVONE
        </Link>
        <nav aria-label="Main" className="hidden lg:block">
          <ul className="flex items-center gap-1">
            {primaryNav.map((section) => (
              <li key={section.href}>
                <NavLink href={section.href}>{section.label}</NavLink>
              </li>
            ))}
          </ul>
        </nav>
        <div className="flex items-center gap-1">
          {icons.map(([href, icon, label]) => (
            <Link
              key={icon}
              href={href}
              aria-label={label}
              className={iconLink}
            >
              <Icon name={icon} />
            </Link>
          ))}
          <Link
            data-cta
            href={SELL_SECTION.href}
            className={buttonClasses("primary", "md", "hidden sm:inline-flex")}
          >
            {SELL_SECTION.label}
          </Link>
          <MobileNav account={account} />
        </div>
      </div>
    </header>
  );
}
