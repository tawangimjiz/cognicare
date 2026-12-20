'use client';
import { useEffect, useState } from 'react';
import type { FaceTemplate, IdentityStatus } from '@cognicare/shared';
import { api } from '../../lib/api';
import { cameraPossible } from '../../lib/face/camera';
import { loadFaceEngine } from '../../lib/face/engine';
import { cameraDeclined, deleteTemplate, getTemplate } from '../../lib/face/templates';
import { msg } from '../../lib/i18n';
import { Loading } from '../Loading';
import { CameraConsent, type CameraChoice } from './CameraConsent';
import { FaceEnroll, type EnrollResult } from './FaceEnroll';

/** How the camera takes part in this visit: checking against a template, or off and why. */
export type PlayIdentity = { mode: 'sample'; template: FaceTemplate } | { mode: 'off'; status: Exclude<IdentityStatus, 'checked'> };

const off = (status: Exclude<IdentityStatus, 'checked'>): PlayIdentity => ({ mode: 'off', status });

/** Shown before a game: asks once about the camera and enrols the face. Anything that fails goes straight on to the game. */
export function CameraGate({ patientId, onDone }: { patientId: string; onDone(identity: PlayIdentity): void }) {
  const [screen, setScreen] = useState<'checking' | 'consent' | 'enroll'>('checking');

  /** With consent: enrol, or go on with the stored face data. */
  async function withConsent(): Promise<PlayIdentity | 'enroll'> {
    if (!cameraPossible()) return off('camera_unavailable');
    const template = await getTemplate(patientId);
    if (!template) return 'enroll';
    void loadFaceEngine().catch(() => undefined); // get ready while the game loads
    return { mode: 'sample', template };
  }

  async function decide(): Promise<PlayIdentity | 'consent' | 'enroll'> {
    const { camera } = await api.consentMe();
    if (camera?.active) return withConsent();
    await deleteTemplate(patientId).catch(() => undefined); // consent was withdrawn, perhaps on another device
    if (cameraDeclined(patientId)) return off('no_consent');
    return cameraPossible() ? 'consent' : off('camera_unavailable');
  }

  const next = (r: PlayIdentity | 'consent' | 'enroll') => { if (typeof r === 'string') setScreen(r); else onDone(r); };
  const unavailable = () => onDone(off('camera_unavailable'));

  useEffect(() => {
    let alive = true;
    decide().then((r) => { if (alive) next(r); }, () => { if (alive) unavailable(); });
    return () => { alive = false; };
  }, [patientId]); // runs once per patient, not when onDone or the language changes

  function onConsent(choice: CameraChoice) {
    if (choice === 'use') withConsent().then(next, unavailable);
    else onDone(off(choice === 'decline' ? 'no_consent' : 'camera_unavailable'));
  }
  function onEnroll(result: EnrollResult) {
    if (result === 'enrolled') withConsent().then(next, unavailable);
    else onDone(off(result === 'skipped' ? 'no_template' : 'camera_unavailable'));
  }

  if (screen === 'consent') return <CameraConsent patientId={patientId} onDone={onConsent} />;
  if (screen === 'enroll') return <FaceEnroll patientId={patientId} onDone={onEnroll} />;
  return <Loading card label={msg('กำลังโหลดเกม...')} />;
}
