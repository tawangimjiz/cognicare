/** False on HTTP pages (other than localhost) and in browsers without camera support. */
export const cameraPossible = () => !!navigator.mediaDevices;

/** Front camera, no sound. Throws when there is no camera, no permission, or the page is not on HTTPS/localhost. */
export async function openCamera(): Promise<MediaStream> {
  if (!cameraPossible()) throw new Error('camera not available');
  return navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } } });
}

export function closeCamera(stream: MediaStream | null): void {
  stream?.getTracks().forEach((track) => track.stop());
}
