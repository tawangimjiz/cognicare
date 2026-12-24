'use client';
import { useEffect, useRef, useState } from 'react';
import { withTimeout } from '@cognicare/shared';
import type { FaceTemplate, IdentityStatus } from '@cognicare/shared';
import { api } from '../../lib/api';
import { cameraPossible, closeCamera, openCamera } from '../../lib/face/camera';
import { loadFaceEngine } from '../../lib/face/engine';
import { cameraDeclined, deleteTemplate, getTemplate } from '../../lib/face/templates';
import { msg, useLang } from '../../lib/i18n';
import { Loading } from '../Loading';
import { CameraConsent, type CameraChoice } from './CameraConsent';
import { FaceEnroll, type EnrollResult } from './FaceEnroll';

/** How the camera takes part in this visit: checking against a template, or off and why. */
export type PlayIdentity = { mode: 'sample'; template: FaceTemplate } | { mode: 'off'; status: Exclude<IdentityStatus, 'checked'> };

type Step = { screen: 'checking' | 'consent' | 'enroll' } | { screen: 'prepare'; template: FaceTemplate };

const LOOKUP_MS = 5000;
const PERMISSION_MS = 20000; // time to read and answer the browser's question
const ENGINE_MS = 10000;

const off = (status: Exclude<IdentityStatus, 'checked'>): PlayIdentity => ({ mode: 'off', status });

/**
 * Shown before a game: asks once about the camera, enrols the face, and gets the camera permission, so nothing
 * interrupts the round. Every wait has a limit, and anything that fails goes straight on to the game.
 */
export function CameraGate({ patientId, onDone }: { patientId: string; onDone(identity: PlayIdentity): void }) {
  const { t } = useLang();
  const [step, setStep] = useState<Step>({ screen: 'checking' });
  const settled = useRef(false); // late results must not change a game that is already running

  function settle(identity: PlayIdentity) {
    if (settled.current) return;
    settled.current = true;
    onDone(identity);
  }
  const unavailable = () => settle(off('camera_unavailable'));

  async function decide(): Promise<Step | PlayIdentity> {
    const { camera } = await api.consentMe();
    if (camera?.active) {
      if (!cameraPossible()) return off('camera_unavailable');
      const template = await getTemplate(patientId);
      return template ? { screen: 'prepare', template } : { screen: 'enroll' };
    }
    await deleteTemplate(patientId).catch(() => undefined); // consent was withdrawn, perhaps on another device
    if (cameraDeclined(patientId)) return off('no_consent');
    return cameraPossible() ? { screen: 'consent' } : off('camera_unavailable');
  }

  useEffect(() => {
    let alive = true;
    withTimeout(decide(), LOOKUP_MS).then(
      (r) => { if (!alive) return; if ('screen' in r) setStep(r); else settle(r); },
      () => { if (alive) unavailable(); },
    );
    return () => { alive = false; };
  }, [patientId]); // runs once per patient, not when onDone or the language changes

  // Returning patient: open and close the camera once, so the permission question comes before the game.
  useEffect(() => {
    if (step.screen !== 'prepare') return;
    let alive = true;
    const engine = loadFaceEngine();
    engine.catch(() => undefined);
    withTimeout(openCamera().then(closeCamera), PERMISSION_MS) // closed even when it opens too late
      .then(() => withTimeout(engine, ENGINE_MS))
      .then(
        () => { if (alive) settle({ mode: 'sample', template: step.template }); },
        () => { if (alive) unavailable(); },
      );
    return () => { alive = false; };
  }, [step]);

  function onConsent(choice: CameraChoice) {
    if (choice === 'use') setStep({ screen: 'enroll' }); // face data without consent was deleted above
    else settle(off(choice === 'decline' ? 'no_consent' : 'camera_unavailable'));
  }
  function onEnroll(result: EnrollResult) {
    if (result === 'enrolled') getTemplate(patientId).then((x) => { if (x) settle({ mode: 'sample', template: x }); else unavailable(); }, unavailable);
    else settle(off(result === 'skipped' ? 'no_template' : 'camera_unavailable'));
  }

  if (step.screen === 'consent') return <CameraConsent patientId={patientId} onDone={onConsent} />;
  if (step.screen === 'enroll') return <FaceEnroll patientId={patientId} onDone={onEnroll} />;
  if (step.screen === 'prepare') {
    return (
      <section className="cc-sheet cc-cam">
        <Loading label={msg('กำลังเตรียมกล้อง...')} />
        {/* stored like a skipped enrolment: the doctor sees "camera not used", not a camera fault */}
        <div className="cc-cam-actions"><button type="button" className="cc-btn cc-btn-outline" onClick={() => settle(off('no_template'))}>{t('ข้ามไปก่อน')}</button></div>
      </section>
    );
  }
  return <Loading card label={msg('กำลังโหลดเกม...')} />;
}
