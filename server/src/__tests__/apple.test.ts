import { webcrypto } from 'node:crypto';

import { verifyAppleToken, type Jwk } from '../apple';

const AUD = 'com.telic.ios';
const enc = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');

async function makeKey(kid: string) {
  const pair = await webcrypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true,
    ['sign', 'verify'],
  );
  const pub = (await webcrypto.subtle.exportKey('jwk', pair.publicKey)) as Jwk;
  return { pair, jwk: { ...pub, kid } };
}

async function sign(pair: CryptoKeyPair, kid: string, payload: object) {
  const head = enc({ alg: 'RS256', kid });
  const body = enc(payload);
  const sig = await webcrypto.subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, new TextEncoder().encode(`${head}.${body}`));
  return `${head}.${body}.${Buffer.from(sig).toString('base64url')}`;
}

describe('verifyAppleToken', () => {
  const now = Date.UTC(2026, 11, 20, 12);
  const good = { iss: 'https://appleid.apple.com', aud: AUD, exp: now / 1000 + 600, sub: '001234.abcd' };

  it('accepts a token signed by an Apple key for our app', async () => {
    const { pair, jwk } = await makeKey('k1');
    const token = await sign(pair, 'k1', good);
    await expect(verifyAppleToken(token, { audience: AUD, keys: async () => [jwk], now })).resolves.toEqual({
      sub: '001234.abcd',
      email: null,
    });
  });

  it('rejects a wrong audience, an expired token, a wrong issuer and a forged signature', async () => {
    const { pair, jwk } = await makeKey('k1');
    const other = await makeKey('k1');
    const keys = async () => [jwk];
    expect(
      await verifyAppleToken(await sign(pair, 'k1', { ...good, aud: 'com.other.app' }), { audience: AUD, keys, now }),
    ).toBeNull();
    expect(
      await verifyAppleToken(await sign(pair, 'k1', { ...good, exp: now / 1000 - 1 }), { audience: AUD, keys, now }),
    ).toBeNull();
    expect(
      await verifyAppleToken(await sign(pair, 'k1', { ...good, iss: 'https://evil.example' }), { audience: AUD, keys, now }),
    ).toBeNull();
    expect(await verifyAppleToken(await sign(other.pair, 'k1', good), { audience: AUD, keys, now })).toBeNull();
    expect(await verifyAppleToken('not.a.jwt', { audience: AUD, keys, now })).toBeNull();
  });
});
