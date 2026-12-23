/** Used by the TypeORM CLI, e.g. `npx typeorm migration:show -d dist/database/data-source.js`. */
import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { dataSourceOptions } from './options';

export default new DataSource(dataSourceOptions(process.env.DATABASE_URL ?? ''));
