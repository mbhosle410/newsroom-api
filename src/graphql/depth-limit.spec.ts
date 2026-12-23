import depthLimit from 'graphql-depth-limit';
import { buildSchema, parse, validate } from 'graphql';
import { MAX_QUERY_DEPTH } from './graphql-api.module';

// Our schema has no loops yet (an article's author has no articles field), so
// this uses a schema that can nest forever, the case the rule protects against.
const schema = buildSchema(`
  type Node { name: String, child: Node }
  type Query { root: Node }
`);

function nested(depth: number): string {
  let selection = 'name';
  for (let i = 0; i < depth; i++) selection = `child { ${selection} }`;
  return `{ root { ${selection} } }`;
}

describe('query depth limit', () => {
  const rules = [depthLimit(MAX_QUERY_DEPTH)];

  it('allows queries up to the limit', () => {
    expect(validate(schema, parse(nested(MAX_QUERY_DEPTH - 1)), rules)).toHaveLength(0);
  });

  it('refuses deeper queries', () => {
    const errors = validate(schema, parse(nested(MAX_QUERY_DEPTH + 1)), rules);
    expect(errors[0]?.message).toMatch(/exceeds maximum operation depth/);
  });
});
