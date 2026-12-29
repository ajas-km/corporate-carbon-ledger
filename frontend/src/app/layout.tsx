import './style.css';
import { hostedDemo } from '../lib/demo';

export const metadata = { title: hostedDemo ? 'Carbon Ledger | Demo workspace' : 'Carbon Ledger | Local workspace' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
