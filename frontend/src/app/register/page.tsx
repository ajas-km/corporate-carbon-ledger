import Session from '../../components/Session';
import { redirect } from 'next/navigation';
import { hostedDemo } from '../../lib/demo';

export default function Page() {
  if (hostedDemo) redirect('/login');
  return <Session page="register" />;
}
