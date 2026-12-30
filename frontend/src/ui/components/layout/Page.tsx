// Page-shell layout primitive — ADR-0036.
//
// <ContentPage> owns the <AppHeader> + <main id="main-content" tabIndex={-1}>
// + <Footer> wiring: children scroll past the viewport, and the footer pins to
// its bottom on short content. Consumers must NOT own their own <main>.
//
// Overflow-resilience invariant (ADR-0036 §6): any grid/flex container
// inside a page shell MUST use minmax(0, 1fr) on grid tracks and
// minWidth: 0 on flex children with intrinsic-size content. Enforced
// empirically by frontend/e2e/page-shell-overflow.spec.ts at 320/375/768.

import * as React from 'react';
import { css } from 'styled-system/css';
import { HerbierCorner } from '../decorations/HerbierCorner';
import { AppHeader } from './AppHeader';
import { Footer } from './Footer';

const pageStyles = css({
  minHeight: '100dvh',
  display: 'flex',
  flexDirection: 'column',
  color: 'fg',
  fontFamily: 'body',
});

// <main> grows but never shrinks. Combined with the
// flex column page above, this pins the footer to the viewport bottom
// on short content while never compressing tall content.
const contentMainStyles = css({
  flex: '1 0 auto',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  width: '100%',
  bg: 'bg',
  // Anchor for absolutely-positioned <HerbierCorner> decorations (ADR-0043 §5).
  position: 'relative',
});

const contentWrapperStyles = css({
  width: '100%',
  maxWidth: 'pageMaxWidth',
  margin: '0 auto',
  paddingInline: { base: '16px', md: '20px' },
  paddingBlock: { base: '16px', md: '24px' },
  display: 'flex',
  flexDirection: 'column',
  gap: 'lg',
});

interface PageChromeProps {
  readonly headerActiveNavId?: string;
  readonly mainClassName: string;
  readonly children: React.ReactNode;
}

// Private — never exported from layout/index.ts.
function PageChrome({
  headerActiveNavId,
  mainClassName,
  children,
}: PageChromeProps) {
  return (
    <div className={pageStyles}>
      <AppHeader activeNavId={headerActiveNavId} />
      <main id="main-content" tabIndex={-1} className={mainClassName}>
        {children}
      </main>
      <Footer />
    </div>
  );
}

export interface ContentPageProps {
  readonly headerActiveNavId?: string;
  readonly children: React.ReactNode;
}

export function ContentPage({ headerActiveNavId, children }: ContentPageProps) {
  return (
    <PageChrome
      headerActiveNavId={headerActiveNavId}
      mainClassName={contentMainStyles}
    >
      {/* Asymmetric-diagonal placement (top-left + bottom-right) reads as
       * editorial margin notes rather than a boxy frame. */}
      <HerbierCorner corner="top-left" />
      <HerbierCorner corner="bottom-right" />
      <div className={contentWrapperStyles}>{children}</div>
    </PageChrome>
  );
}
