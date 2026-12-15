import type { Metadata } from 'next';
import { MethodView } from '@/components/method/MethodView';

export const metadata: Metadata = {
  title: 'Method',
  description:
    'From fresh frozen whole plant to rosin. The eight step protocol for the CedarGrowth solventless line, written like a protocol document.',
};

export default function MethodPage() {
  return <MethodView />;
}
