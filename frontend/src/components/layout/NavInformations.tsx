'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { PAGES_INFORMATION } from './navigation';

export function NavInformations() {
  const pathname = usePathname();
  return (
    <nav aria-label="Pages d'information" className="print:hidden">
      <ul className="flex flex-wrap lg:flex-col gap-1v lg:sticky lg:top-28">
        {PAGES_INFORMATION.map(({ href, label }) => {
          const actif = pathname === href;
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={actif ? 'page' : undefined}
                className={`block px-4v py-2v rounded-full text-sm font-medium transition-colors ${
                  actif ? 'bg-primary text-text-on-primary' : 'text-text hover:bg-surface-sunken'
                }`}
              >
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
