import "./globals.css";

export const metadata = { title: "CarbonOS" };

// Rail items without a page yet are disabled text, not dead links.
const NAV = [
  { label: "Dashboard", href: "/" },
  { label: "Projects" }, { label: "Methodologies" }, { label: "Findings" }, { label: "Settings" },
];

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <div className="shell">
          <nav className="rail" aria-label="Main">
            <div className="org">CarbonOS</div>
            {NAV.map((n) => n.href
              ? <a key={n.label} href={n.href} aria-current="page">{n.label}</a>
              : <span key={n.label} aria-disabled="true">{n.label}</span>)}
          </nav>
          <main className="main">{children}</main>
        </div>
      </body>
    </html>
  );
}
