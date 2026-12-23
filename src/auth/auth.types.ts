export type Role = 'writer' | 'editor';

/** What the API knows about the caller, taken from a verified Keycloak access token. */
export interface AuthUser {
  sub: string;
  name: string;
  email: string | null;
  roles: Role[];
}
