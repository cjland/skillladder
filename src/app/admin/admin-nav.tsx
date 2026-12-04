"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const ITEMS = [
  { href: "/admin", label: "Home", exact: true },
  { href: "/admin/cohorts", label: "Cohorts" },
  { href: "/admin/people", label: "People" },
  { href: "/admin/questions", label: "Questions" },
  { href: "/admin/results", label: "Results" },
  { href: "/admin/admins", label: "Admin" },
];

/** Top menu: colored hover highlight, current page stays highlighted. */
export function AdminNav() {
  const path = usePathname();
  return (
    <nav className="ml-4 hidden gap-1 text-sm font-medium sm:flex" aria-label="Admin">
      {ITEMS.map((it) => {
        const active = it.exact ? path === it.href : path === it.href || path.startsWith(it.href + "/");
        return (
          <Link
            key={it.href}
            href={it.href}
            aria-current={active ? "page" : undefined}
            className={
              "rounded-lg px-3 py-1.5 transition-colors " +
              (active
                ? "bg-sl-blue text-white shadow-sm"
                : "text-slate-600 hover:bg-sl-blue/10 hover:text-sl-blue focus-visible:bg-sl-blue/10 focus-visible:text-sl-blue")
            }
          >
            {it.label}
          </Link>
        );
      })}
    </nav>
  );
}
