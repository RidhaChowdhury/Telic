import { webcrypto } from 'node:crypto';

import type { Phone } from './server';

/** An Apple that signs for people who do not exist. The server asks for its keys, and nothing else is on the network. */
const encoded = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const keys = webcrypto.subtle.generateKey(
  { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
  true,
  ['sign', 'verify'],
);

const network = async (input: string | URL | Request): Promise<Response> => {
  const url = new Request(input).url;
  if (new URL(url).hostname !== 'appleid.apple.com') throw new Error(`No network in tests: ${url}`);
  return Response.json({ keys: [{ ...(await webcrypto.subtle.exportKey('jwk', (await keys).publicKey)), kid: 'test' }] });
};

const realFetch = globalThis.fetch;
export const onlyApple = () => {
  globalThis.fetch = network;
};
export const realNetwork = () => {
  globalThis.fetch = realFetch;
};

/** Sign in with Apple on this phone. `appleId` is the made-up person. */
export async function signIn(phone: Phone, appleId: string): Promise<void> {
  const now = Math.floor(Date.now() / 1000);
  const claims = { iss: 'https://appleid.apple.com', aud: 'com.telic.ios', sub: appleId, iat: now, exp: now + 600 };
  const said = `${encoded({ alg: 'RS256', kid: 'test' })}.${encoded(claims)}`;
  const signature = await webcrypto.subtle.sign('RSASSA-PKCS1-v1_5', (await keys).privateKey, new TextEncoder().encode(said));
  const identityToken = `${said}.${Buffer.from(signature).toString('base64url')}`;
  const answer = await phone.send('POST', '/v1/auth/apple', { identityToken, name: null });
  if (answer.status !== 200) throw new Error(`POST /v1/auth/apple answered ${answer.status}: ${JSON.stringify(answer.body)}`);
}
