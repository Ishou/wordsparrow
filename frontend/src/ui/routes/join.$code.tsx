// Multiplayer-gated `/join/$code` share-link landing (ADR-0018 §10).

import { createRoute, useNavigate, useRouterState } from '@tanstack/react-router';
import { useCallback, useEffect } from 'react';
import { LobbyClientError } from '@/application/game';
import type { Lobby, LobbyId, Pseudonym } from '@/domain/game';
import { LOBBY_CODE_PATTERN } from '@/domain/game/lobbyCode';
import { createLoaderRetryPolicy } from '@/ui/lib/loaderRetryPolicy';
import { NoticePage } from '@/ui/page/NoticePage';
import { LoaderRetry } from '@/ui/v2/LoaderRetry';
import { PlayWaiting } from '@/ui/play/PlayWaiting';
import { isGuestAsFarAsKnown, useOptionalAuth } from '@/ui/components/auth';
import { InvitationScreen } from '@/ui/v2/multiplayer/InvitationScreen';
import { noindexHead } from '@/ui/seo';
import { t } from '@/ui/i18n';
import { Route as AppLayoutRoute } from './app-layout';

// Survives the errorComponent's remount-per-attempt so the ladder progresses.
export const joinLoaderRetryPolicy = createLoaderRetryPolicy();

function V2JoinPage() {
  const lobby = Route.useLoaderData() as Lobby & { readonly id: LobbyId };
  const { code } = Route.useParams();
  const ctx = Route.useRouteContext();
  // The composition root always wires the stash adapter.
  const lobbyJoinCodeStash = ctx.lobbyJoinCodeStash!;
  const navigate = useNavigate();
  const typed = useRouterState({ select: ({ location }) => location.state.codeTyped === true });
  const auth = useOptionalAuth()?.state;
  const me: string = auth?.status === 'authed' ? auth.whoami.userId : ctx.getSession!().sessionId;
  const mayEnter = typed || lobby.players.some(({ playerId }) => playerId === me);

  // The lobby route takes a seat as soon as it opens, with the code left here.
  const enter = useCallback(() => {
    lobbyJoinCodeStash.stash(lobby.id, code);
    void navigate({ to: '/lobby/$lobbyId', params: { lobbyId: lobby.id }, replace: true });
  }, [code, lobby.id, lobbyJoinCodeStash, navigate]);

  useEffect(() => {
    joinLoaderRetryPolicy.reset();
    if (mayEnter) enter();
  }, [mayEnter, enter]);

  if (mayEnter) return <PlayWaiting text={t('route.join.connecting')} />;
  // Whoever signed in before may already have a seat here.
  if (auth?.status === 'loading' && !isGuestAsFarAsKnown(auth)) return <PlayWaiting text={t('route.join.searching')} />;
  return <InvitationScreen players={lobby.players} inRace={lobby.mode === 'RACE'} guestName={auth?.status === 'authed' ? undefined : ctx.getSession!().pseudonym} onJoin={(name) => {
    if (name) ctx.setPseudonym?.(name as Pseudonym);
    enter();
  }} />;
}

// Tags the parse-time malformed-code reject so the boundary maps it without reading `error.message` (lint-forbidden).
class MalformedCodeError extends Error {
  readonly malformedCode = true;
}

function V2JoinError({ error }: { readonly error: Error }) {
  const navigate = useNavigate();
  // Bad/expired code surfaces two ways: our parse-time reject (TanStack preserves it as `cause`) or a not-found findByCode.
  const badCode =
    error.cause instanceof MalformedCodeError ||
    (error instanceof LobbyClientError && error.kind === 'not-found');
  if (!badCode) {
    // Transient / upstream failure — auto-retry; never claim the code is bad.
    return <LoaderRetry policy={joinLoaderRetryPolicy} silentText={t('route.join.searching')} />;
  }
  return <NoticePage title={t('route.join.notFound.title')} text={t('route.join.notFound.body')} action={{ label: t('home.play.cta.today'), onClick: () => void navigate({ to: '/play' }) }} other={{ label: t('route.join.notFound.cta'), onClick: () => void navigate({ to: '/join' }) }} />;
}

export const Route = createRoute({
  getParentRoute: () => AppLayoutRoute,
  path: 'join/$code',
  parseParams: (raw) => {
    const code = String(raw.code ?? '').toUpperCase();
    // Reject at parse-time so a malformed code renders the error boundary without a wasted `findByCode`.
    if (!LOBBY_CODE_PATTERN.test(code)) {
      throw new MalformedCodeError('Code invalide ou partie expirée.');
    }
    return { code };
  },
  loader: ({ context, params }): Promise<Lobby & { readonly id: LobbyId }> =>
    context.lobbyClient!.findByCode(params.code),
  component: V2JoinPage,
  errorComponent: V2JoinError,
  pendingComponent: () => <PlayWaiting text={t('route.join.searching')} />,
  head: () => noindexHead(t('seo.shell.join.title'), t('seo.shell.join.description')),
});
