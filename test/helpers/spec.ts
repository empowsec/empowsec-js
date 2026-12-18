import { readFileSync } from 'node:fs';
import { parse } from 'yaml';

/** The OpenAPI description this package is built from (spec/empowsec-api.yaml). */
export const spec: any = parse(
  readFileSync(new URL('../../spec/empowsec-api.yaml', import.meta.url), 'utf8'),
);

const httpMethods = ['get', 'put', 'post', 'delete', 'patch', 'head', 'options'];

export interface SpecParameter {
  name: string;
  in: 'path' | 'query' | 'header' | 'cookie';
  example?: unknown;
  schema?: any;
}

export interface SpecOperation {
  id: string;
  method: string;
  path: string;
  pattern: RegExp;
  operation: any;
  parameters: SpecParameter[];
}

/** Resolves a local `$ref` (one level deep is enough for this spec's references). */
export function deref<T = any>(value: any): T {
  let current = value;
  while (current && typeof current === 'object' && typeof current.$ref === 'string') {
    const parts = (current.$ref as string).replace(/^#\//, '').split('/');
    current = parts.reduce((node: any, key: string) => node?.[key], spec);
  }
  return current as T;
}

export const specOperations: SpecOperation[] = Object.entries(spec.paths as Record<string, any>).flatMap(
  ([path, item]) =>
    httpMethods
      .filter((m) => item[m])
      .map((m) => {
        const operation = item[m];
        const parameters = [...(item.parameters ?? []), ...(operation.parameters ?? [])].map((p: any) =>
          deref<SpecParameter>(p),
        );
        const pattern = new RegExp(`^${path.replace(/\{[^}]+\}/g, '[^/]+')}$`);
        return {
          id: operation.operationId as string,
          method: m.toUpperCase(),
          path,
          pattern,
          operation,
          parameters,
        };
      }),
);

export function specOperation(id: string): SpecOperation {
  const found = specOperations.find((o) => o.id === id);
  if (!found) throw new Error(`Unknown operation ${id}`);
  return found;
}

function firstExample(content: any): unknown {
  if (!content) return undefined;
  if ('example' in content) return content.example;
  const examples = content.examples ? Object.values(content.examples) : [];
  return examples.length > 0 ? deref<any>(examples[0]).value : undefined;
}

/** The first example of a response of an operation, with its status. */
export function responseExample(id: string, status: string): { status: number; body: unknown; headers: any } {
  const response = deref<any>(specOperation(id).operation.responses[status]);
  if (!response) throw new Error(`${id} has no ${status} response`);
  return {
    status: Number(status),
    body: firstExample(response.content?.['application/json']),
    headers: response.headers ?? {},
  };
}

/** The success (2xx) response example of an operation. */
export function successExample(id: string): { status: number; body: unknown } {
  const status = Object.keys(specOperation(id).operation.responses).find((s) => s.startsWith('2'));
  if (!status) throw new Error(`${id} has no success response`);
  return responseExample(id, status);
}

/** The JSON request body example of an operation, if it has one. */
export function requestExample(id: string): any {
  const body = specOperation(id).operation.requestBody;
  return firstExample(deref<any>(body)?.content?.['application/json']);
}

/** Path parameter values from the spec's parameter examples. */
export function pathExamples(id: string): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  for (const p of specOperation(id).parameters) {
    if (p.in === 'path') out[p.name] = (p.example as string | number | undefined) ?? 7;
  }
  return out;
}

/** Query parameter values from the spec's parameter examples. */
export function queryExamples(id: string): Record<string, any> {
  const out: Record<string, any> = {};
  for (const p of specOperation(id).parameters) {
    if (p.in === 'query' && p.example !== undefined) out[p.name] = p.example;
  }
  return out;
}
