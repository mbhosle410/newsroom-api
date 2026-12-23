#!/usr/bin/env node
/**
 * Signs you in to the local Keycloak with the authorization code flow + PKCE,
 * the way a browser front end would, and prints an access token for curl.
 *
 *   npm run token            then sign in as asha (writer) or ravi (editor)
 *   export TOKEN=<printed token>
 *
 * PKCE in four steps:
 *   1. Make a random secret (the code verifier) and send only its SHA-256 hash
 *      (the code challenge) with the sign-in redirect.
 *   2. The user signs in on Keycloak's page; Keycloak redirects back with a code.
 *   3. Swap the code for tokens, sending the original verifier.
 *   4. Keycloak hashes the verifier and checks it matches the challenge, so a
 *      stolen code is useless without the verifier.
 */
import { createHash, randomBytes } from 'node:crypto';
import { exec } from 'node:child_process';
import { createServer } from 'node:http';

const ISSUER = process.env.OIDC_ISSUER ?? 'http://localhost:8080/realms/newsroom';
const CLIENT_ID = 'newsroom-web';
const REDIRECT_URI = 'http://localhost:3001/callback';

const verifier = randomBytes(32).toString('base64url');
const challenge = createHash('sha256').update(verifier).digest('base64url');
const state = randomBytes(16).toString('base64url'); // ties the callback to this sign-in

const authUrl = new URL(`${ISSUER}/protocol/openid-connect/auth`);
authUrl.search = new URLSearchParams({
  client_id: CLIENT_ID,
  response_type: 'code',
  redirect_uri: REDIRECT_URI,
  scope: 'openid profile email',
  state,
  code_challenge: challenge,
  code_challenge_method: 'S256',
}).toString();

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', REDIRECT_URI);
  if (url.pathname !== '/callback') return res.writeHead(404).end();
  if (url.searchParams.get('state') !== state) {
    res.writeHead(400).end('State mismatch');
    return;
  }

  const response = await fetch(`${ISSUER}/protocol/openid-connect/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: CLIENT_ID,
      code: url.searchParams.get('code') ?? '',
      redirect_uri: REDIRECT_URI,
      code_verifier: verifier,
    }),
  });
  const tokens = await response.json();
  res.writeHead(200, { 'content-type': 'text/plain' }).end(
    response.ok ? 'Signed in. You can close this tab.' : 'Sign-in failed, see the terminal.',
  );
  if (!response.ok) console.error(tokens);
  else console.log(tokens.access_token);
  server.close();
});

server.listen(3001, () => {
  console.error(`Opening ${authUrl}\n(if no browser opens, paste it into one)`);
  const opener = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'start ""' : 'xdg-open';
  exec(`${opener} "${authUrl}"`);
});
