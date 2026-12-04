import { useState } from 'react';
import { createPortal } from 'react-dom';
import type { Metadata } from 'next';
import { formatDate } from '@/lib/format';

export const metadata: Metadata = { title: 'Fixture' };

export default function Page(): React.ReactElement {
  const [today] = useState(() => new Date());
  return (
    <main>
      {formatDate(today)}
      {typeof createPortal === 'function' ? 'portal available' : 'no portal'}
    </main>
  );
}
