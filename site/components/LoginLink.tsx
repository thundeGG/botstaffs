"use client";

import { useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";

// Login links carry the current page, query and tab hash so the OAuth callback
// returns the fan to where they were. The href is set after mount: rendering
// the real location on the server would mismatch the client during hydration.
export default function LoginLink({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const [href, setHref] = useState("/api/auth/login");

  // pathname changes on App Router client navigation (the header is in the root
  // layout and does not remount); hashchange/popstate cover tabs and history.
  useEffect(() => {
    const update = () => {
      const next =
        window.location.pathname + window.location.search + window.location.hash;
      setHref(`/api/auth/login?next=${encodeURIComponent(next)}`);
    };
    update();
    window.addEventListener("hashchange", update);
    window.addEventListener("popstate", update);
    return () => {
      window.removeEventListener("hashchange", update);
      window.removeEventListener("popstate", update);
    };
  }, [pathname]);

  return (
    <a href={href} className={className}>
      {children}
    </a>
  );
}
