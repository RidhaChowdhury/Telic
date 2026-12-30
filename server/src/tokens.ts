const hex = (bytes: Uint8Array) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');

/** What a phone shows to be known again. The server hands it out once and keeps only its hash. */
export const newToken = () => hex(crypto.getRandomValues(new Uint8Array(32)));

export const hashOf = async (token: string) =>
  hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))));

export function tokenOf(request: Request): string | null {
  const auth = request.headers.get('Authorization') ?? '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  return token.length === 64 ? token : null;
}
