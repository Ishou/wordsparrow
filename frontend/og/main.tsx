import { createRoot } from 'react-dom/client';
import '@/design-system/fonts.css';
import '@/ui/styles/index.css';
import { loadClueFont } from '@/ui/components/grid/loadClueFont';
import type { OgImageName } from '@/ui/seo/ogImages';
import { OgCard } from './OgCard';

loadClueFont();
createRoot(document.getElementById('root')!).render(<OgCard name={window.location.hash.slice(1) as OgImageName} />);
