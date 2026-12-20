import { Fragment } from 'react';
import { daysSince, reportSummary, type DomainRow, type SummaryPart } from '@cognicare/shared';
import { useLang } from '../../../lib/i18n';
import { Icon } from '../../Icon';
import { STATE, type T } from './labels';

function words({ kind, n = 0 }: SummaryPart, t: T): string {
  switch (kind) {
    case 'empty': return t('ยังไม่มีข้อมูลการเล่น');
    case 'below': return t('ต่ำกว่าปกติของตัวเอง {n} ด้าน', { n });
    case 'above': return t('สูงกว่าปกติของตัวเอง {n} ด้าน', { n });
    case 'allNear': return t('ใกล้เคียงเดิมทุกด้านที่วัด');
    case 'near': return t('ใกล้เคียงเดิม {n} ด้าน', { n });
    case 'none': return t('ยังไม่มีค่าเทียบ {n} ด้าน', { n });
    case 'allNone': return t('ยังไม่มีค่าเทียบ');
    case 'idle': return t('ไม่ได้เล่นมา {n} วัน', { n });
  }
}
const STATE_OF = { empty: 'none', below: 'below', above: 'above', allNear: 'near', near: 'near', none: 'none', allNone: 'none' } as const;

export function Summary({ rows, lastSessionAt }: { rows: DomainRow[]; lastSessionAt: string | null }) {
  const { t } = useLang();
  return (
    <p className="cc-display cc-rp-summary">
      {reportSummary(rows, daysSince(lastSessionAt, new Date())).map((p, i) => {
        const state = p.kind === 'idle' ? undefined : STATE_OF[p.kind];
        return (
          <Fragment key={p.kind}>
            {i > 0 && ' · '}
            <span className="cc-rp-state" data-state={state}>
              {state ? <span aria-hidden="true">{STATE[state].mark} </span> : <><Icon name="clock" size={24} />{' '}</>}{words(p, t)}
            </span>
          </Fragment>
        );
      })}
    </p>
  );
}
