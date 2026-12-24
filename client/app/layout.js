import './globals.css';
export const metadata = { title: 'Krikbuzz Live' };
export default function Layout({ children }) {
  return <html lang="en"><head>
    <link href="https://fonts.googleapis.com/css2?family=Barlow:wght@400;600&family=Barlow+Condensed:wght@700&display=swap" rel="stylesheet" />
  </head><body>{children}</body></html>;
}
