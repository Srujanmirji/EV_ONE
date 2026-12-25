import Link from "next/link";
import { Icon, type IconName } from "@/components/home/icons";
import { optedIn, type OptInFlag } from "@/lib/features";

const shortcuts: {
  href: string;
  icon: IconName;
  title: string;
  text: string;
  /** Says "Coming soon" until this deferred feature is switched on. */
  flag?: OptInFlag;
}[] = [
  {
    href: "/used-evs",
    icon: "car",
    title: "Buy & sell EVs",
    text: "Pre-owned marketplace",
  },
  {
    href: "/accessories",
    icon: "bag",
    title: "Accessories",
    text: "EV and car accessories",
  },
  {
    href: "/evs",
    icon: "bolt",
    title: "Explore EVs",
    text: "Models and specs",
  },
  {
    href: "/calculator",
    icon: "calculator",
    title: "Savings calculator",
    text: "Know your EV savings",
  },
  {
    href: "/charging",
    icon: "pin",
    title: "Charging stations",
    text: "Find chargers",
    flag: "CHARGING_ENABLED",
  },
  {
    href: "/news",
    icon: "news",
    title: "News & reviews",
    text: "Latest EV updates",
  },
  {
    href: "/finance",
    icon: "shield",
    title: "Loans & insurance",
    text: "EV finance",
    flag: "FINANCE_LEADS_ENABLED",
  },
];

export function Shortcuts() {
  return (
    <ul className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
      {shortcuts.map((item) => (
        <li key={item.href}>
          <Link
            href={item.href}
            className="flex h-full flex-col items-center gap-2 rounded-card border border-line bg-paper px-2 py-5 shadow-sm hover:border-control-border"
          >
            <Icon name={item.icon} className="size-7" />
            <span className="text-sm font-semibold">{item.title}</span>
            <span className="text-xs text-secondary">
              {item.flag && !optedIn(item.flag) ? "Coming soon" : item.text}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
