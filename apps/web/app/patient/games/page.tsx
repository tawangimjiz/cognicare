'use client';

import { useEffect, useState } from 'react';
import type { GameDto } from '@cognicare/shared';
import { GameList } from '../../../components/patient/GameList';
import { api } from '../../../lib/api';

// Until /games answers (or if it fails), GameList falls back to GAMES[].ready.
export default function GameHub() {
  const [games, setGames] = useState<GameDto[]>([]);
  useEffect(() => {
    api.games().then(setGames).catch(() => undefined);
  }, []);
  return (
    <section className="cc-hub" aria-labelledby="hub-title">
      <h1 id="hub-title" className="cc-home-h2">เล่นเกม</h1>
      <GameList games={games} />
    </section>
  );
}
