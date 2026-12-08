'use client';

import Link from 'next/link';
import { DOMAINS, GAMES } from '@cognicare/shared';
import type { GameDto } from '@cognicare/shared';

/** One row per game; readiness from the API, falling back to GAMES[].ready until it loads. */
export function GameList({ games }: { games: GameDto[] }) {
  return (
    <ul className="cc-games">
      {GAMES.map((g) => {
        const ready = games.find((x) => x.id === g.id)?.ready ?? g.ready;
        return (
          <li className="cc-card cc-game" key={g.id}>
            <div className="cc-game-text">
              <div className="cc-game-name">{g.name}</div>
              <div className="cc-game-domain">ฝึก{DOMAINS[g.domainIdx].th}</div>
            </div>
            {ready
              ? <Link className="cc-btn cc-btn-primary cc-game-play" href={`/patient/games/${g.id}`}>เล่นเลย</Link>
              : <span className="cc-game-soon">เปิดให้เล่นเร็ว ๆ นี้</span>}
          </li>
        );
      })}
    </ul>
  );
}
