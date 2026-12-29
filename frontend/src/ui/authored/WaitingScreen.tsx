import { useEffect, useState } from 'react';
import { ResultLayout, ResultLine } from '@/ui/page/ResultLayout';
import { SkyPage } from '@/ui/page/SkyPage';
import { gridFill } from '@/domain';
import { t } from '@/ui/i18n';
import { WaitingPicture } from './WaitingPicture';

const SIDES = { small: [10, 10], medium: [12, 12], large: [15, 12] } as const;
const LONG_MS = 8000;

/** The place of a grid that is on its way, up to 35 seconds when it is being made. */
export function WaitingScreen({ title, words = [] }: { readonly title: string; readonly words?: readonly string[] }) {
  const [long, setLong] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setLong(true), LONG_MS);
    return () => clearTimeout(timer);
  }, []);
  const [columns, rows] = SIDES[gridFill(words).size];
  const text = t(long ? 'authored.making.long' : words.length > 0 ? 'authored.making.first' : 'common.loading');
  return (
    <SkyPage backTo="/" wide waiting>
      <ResultLayout title={title} facts={<div role="status"><ResultLine>{text}</ResultLine></div>} picture={<WaitingPicture columns={columns} rows={rows} />} prominent>{null}</ResultLayout>
    </SkyPage>
  );
}
