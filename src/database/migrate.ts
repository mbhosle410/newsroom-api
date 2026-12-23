/** Runs pending migrations. The Docker image runs this before starting the API. */
import '../config/load-env';
import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { dataSourceOptions } from './options';

export async function runMigrations(url: string): Promise<string[]> {
  const dataSource = await new DataSource(dataSourceOptions(url)).initialize();
  try {
    const applied = await dataSource.runMigrations({ transaction: 'each' });
    return applied.map((m) => m.name);
  } finally {
    await dataSource.destroy();
  }
}

if (require.main === module) {
  runMigrations(process.env.DATABASE_URL ?? '')
    .then((names) => console.log(names.length ? `applied: ${names.join(', ')}` : 'no pending migrations'))
    .catch((error) => {
      console.error(error);
      process.exit(1);
    });
}
