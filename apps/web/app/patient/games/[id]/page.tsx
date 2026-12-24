'use client';

import { use } from 'react';
import Link from 'next/link';
import { notFound, useRouter } from 'next/navigation';
import { GAMES } from '@cognicare/shared';
import type { AccessibilitySettings, GameSlug } from '@cognicare/shared';
import GameEmbed, { bridgeId } from '../../../../components/GameEmbed';
import SpotDemo from '../../../../components/patient/SpotDemo';
import { api } from '../../../../lib/api';
import { useAuth } from '../../../../lib/auth';
import { useLang } from '../../../../lib/i18n';

const DEFAULTS: AccessibilitySettings = { notif: true, sound: true, largeText: false };

export default function GamePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { user } = useAuth();
  const { t } = useLang();
  const isMock = (id === 'mock' || id === 'mock-oneback') && process.env.NODE_ENV !== 'production';
  if (!isMock && !GAMES.some((g) => g.id === id)) notFound();
  const gameId = id as GameSlug | 'mock' | 'mock-oneback';
  const slug: GameSlug = bridgeId(gameId);
  if (!user) return null; // AppShell renders pages only for a signed-in patient

  const name = t(GAMES.find((g) => g.id === id)?.name ?? 'เกมทดลอง');

  return (
    <div className="cc-play">
      <div className="cc-play-bar">
        <Link className="cc-btn cc-btn-outline cc-play-back" href="/patient"><span aria-hidden="true">←</span>{t('กลับหน้าหลัก')}</Link>
        <h1 className="cc-play-name">{name}</h1>
      </div>
      <GameEmbed
        gameId={gameId}
        settings={user.settings ?? DEFAULTS}
        patientId={user.id}
        onStart={(tier, clientVersion) => api.startSession({ gameId: slug, tier, clientVersion: clientVersion ?? undefined })}
        onExit={() => router.push('/patient')}
        fallback={id === 'spot' ? <SpotDemo /> : undefined}
      />
    </div>
  );
}
