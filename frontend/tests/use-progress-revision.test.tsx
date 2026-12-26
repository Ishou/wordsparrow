import { act, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { ProgressSyncService } from '@/application/progress';
import { useProgressRevision } from '@/ui/lib/useProgressRevision';
import { fakeProgressSync } from './fixtures/fakeProgressSync';

function Probe({ service }: { service?: ProgressSyncService }) {
  const rev = useProgressRevision(service);
  return <output>rev={rev}</output>;
}

describe('useProgressRevision', () => {
  it('returns 0 with no service', () => {
    render(<Probe service={undefined} />);
    expect(screen.getByText('rev=0')).toBeInTheDocument();
  });

  it('re-renders with the new revision when the service notifies', () => {
    const service = fakeProgressSync();
    render(<Probe service={service} />);
    expect(screen.getByText('rev=0')).toBeInTheDocument();
    act(() => service.announce());
    expect(screen.getByText('rev=1')).toBeInTheDocument();
  });
});
