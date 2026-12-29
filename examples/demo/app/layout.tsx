import type { ReactNode } from 'react';
import Link from 'next/link';
import './globals.css';

export const metadata = { title: 'Fernhill Library' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="top">
          <Link href="/" className="brand">Fernhill Library</Link>
          <nav>
            <Link href="/catalog">Catalog</Link>
            <Link href="/events">Events</Link>
            <Link href="/account">My account</Link>
          </nav>
        </header>
        <main>{children}</main>
        <footer>Open Tuesday to Saturday, 9 to 6. 14 Mill Lane.</footer>
      </body>
    </html>
  );
}
