'use client';

import { use } from 'react';
import { notFound, useRouter } from 'next/navigation';
import { GAMES } from '@cognicare/shared';
import type { AccessibilitySettings, GameSlug } from '@cognicare/shared';
import GameEmbed, { bridgeId } from '../../../../components/GameEmbed';
import SpotDemo from '../../../../components/patient/SpotDemo';
import { api } from '../../../../lib/api';
import { useAuth } from '../../../../lib/auth';

const DEFAULTS: AccessibilitySettings = { notif: true, sound: true, largeText: false };

export default function GamePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { user } = useAuth();
  const isMock = (id === 'mock' || id === 'mock-oneback') && process.env.NODE_ENV !== 'production';
  if (!isMock && !GAMES.some((g) => g.id === id)) notFound();
  const gameId = id as GameSlug | 'mock' | 'mock-oneback';
  const slug: GameSlug = bridgeId(gameId);
  if (!user) return null; // AppShell renders pages only for a signed-in patient

  return (
    <GameEmbed
      gameId={gameId}
      settings={user.settings ?? DEFAULTS}
      patientId={user.id}
      onStart={(tier, clientVersion) => api.startSession({ gameId: slug, tier, clientVersion: clientVersion ?? undefined })}
      onExit={() => router.push('/patient/games')}
      fallback={id === 'spot' ? <SpotDemo /> : undefined}
    />
  );
}
