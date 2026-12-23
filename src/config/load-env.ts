import { existsSync } from 'node:fs';

/** Loads .env for local runs. Variables already set (Docker, CI) are not overwritten. */
if (existsSync('.env')) process.loadEnvFile('.env');
