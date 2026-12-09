/**
 * Turns anything thrown by a backend call into a readable message.
 * Go errors arrive as Error objects whose message is the Go error text.
 */
export function errorMessage(err: unknown): string {
  if (err instanceof Error && err.message) {
    return err.message;
  }
  if (typeof err === 'string' && err) {
    return err;
  }
  return 'Unbekannter Fehler';
}
