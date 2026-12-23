export default async function globalTeardown() {
  const containers = (globalThis as { __containers?: Array<{ stop: () => Promise<unknown> }> }).__containers ?? [];
  await Promise.all(containers.map((c) => c.stop()));
}
