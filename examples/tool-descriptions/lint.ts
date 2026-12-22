/**
 * Tool-description linter. Pure: takes the tools a server returns from
 * tools/list and says what an LLM client will struggle with. The same rules run
 * in the free MCP tool description linter at https://launchmcp.co/mcp-tool-description-linter
 *
 * The rules are about what models read: the tool name, its description and
 * the JSON Schema of its input. Each finding has a fix written for the maker.
 */

export type LintLevel = 'error' | 'warn' | 'info';

export type LintFinding = {
  level: LintLevel;
  rule: string;
  /** Tool name, or null for findings about the whole tool list. */
  tool: string | null;
  message: string;
  fix: string;
};

export type LintTool = { name?: unknown; description?: unknown; inputSchema?: unknown; title?: unknown };

export type ToolLintResult = {
  tools: number;
  findings: LintFinding[];
  errors: number;
  warnings: number;
  /** 0–100: share of tools with no error or warning findings. */
  score: number;
};

/** Too many tools crowd the model's context and make the right one harder to pick. */
export const TOOL_COUNT_WARN = 40;
export const DESCRIPTION_MIN_CHARS = 20;
export const DESCRIPTION_GOOD_CHARS = 60;
export const DESCRIPTION_MAX_CHARS = 1_500;

const NAME_RE = /^[a-zA-Z0-9_-]{1,64}$/;
const VAGUE_RE = /^(?:(?:a |the )?(?:tool|function|helper|utility|wrapper)(?: for| to| that)?\b|does (?:stuff|things)|todo\b|tbd\b|description\b)/i;
const PLACEHOLDER_RE = /\b(?:lorem ipsum|todo|fixme|tbd|xxx)\b/i;

type Schema = {
  type?: unknown;
  properties?: Record<string, unknown>;
  required?: unknown;
  description?: unknown;
  enum?: unknown;
  items?: unknown;
};

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function asSchema(value: unknown): Schema | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Schema) : null;
}

function lintSchema(tool: string, schema: unknown, findings: LintFinding[]): void {
  const root = asSchema(schema);
  if (!root) {
    findings.push({
      level: 'error',
      rule: 'schema-missing',
      tool,
      message: 'No inputSchema.',
      fix: 'Every tool needs an inputSchema. For a tool without arguments use {"type":"object","properties":{}}.',
    });
    return;
  }
  if (root.type !== 'object') {
    findings.push({
      level: 'error',
      rule: 'schema-not-object',
      tool,
      message: `inputSchema type is ${JSON.stringify(root.type ?? null)}, not "object".`,
      fix: 'The spec requires the input schema to be a JSON Schema object with "type": "object".',
    });
  }
  const props = root.properties && typeof root.properties === 'object' ? root.properties : {};
  const names = Object.keys(props);
  const required = Array.isArray(root.required) ? root.required.filter((r): r is string => typeof r === 'string') : [];
  for (const r of required) {
    if (!names.includes(r)) {
      findings.push({
        level: 'error',
        rule: 'required-unknown',
        tool,
        message: `"${r}" is required but not defined in properties.`,
        fix: `Add "${r}" to properties or remove it from required.`,
      });
    }
  }
  const undocumented: string[] = [];
  const untyped: string[] = [];
  for (const name of names) {
    const prop = asSchema(props[name]);
    if (!prop) continue;
    const hasType = prop.type !== undefined || prop.enum !== undefined || 'anyOf' in prop || 'oneOf' in prop || '$ref' in prop;
    if (!hasType) untyped.push(name);
    if (text(prop.description).length < 8 && prop.enum === undefined) undocumented.push(name);
  }
  if (untyped.length) {
    findings.push({
      level: 'warn',
      rule: 'param-untyped',
      tool,
      message: `No type for ${untyped.map((n) => `"${n}"`).join(', ')}.`,
      fix: 'Give each argument a type (string, number, boolean, array, object) or an enum so the model sends valid values.',
    });
  }
  if (undocumented.length) {
    findings.push({
      level: names.length > 0 && undocumented.length === names.length ? 'warn' : 'info',
      rule: 'param-undocumented',
      tool,
      message: `No description for ${undocumented.map((n) => `"${n}"`).join(', ')}.`,
      fix: 'Describe what each argument means, its format and an example value (for example "ISO date, e.g. 2026-12-02").',
    });
  }
  if (names.length > 0 && required.length === 0 && names.length <= 6) {
    findings.push({
      level: 'info',
      rule: 'required-none',
      tool,
      message: 'No argument is marked required.',
      fix: 'List the arguments the tool cannot run without in "required", so the model does not leave them out.',
    });
  }
}

export function lintTools(input: LintTool[]): ToolLintResult {
  const findings: LintFinding[] = [];
  const tools = Array.isArray(input) ? input : [];

  if (tools.length === 0) {
    findings.push({
      level: 'error',
      rule: 'no-tools',
      tool: null,
      message: 'The server returned no tools.',
      fix: 'Register at least one tool, or check that tools/list is answered after initialize.',
    });
  }
  if (tools.length > TOOL_COUNT_WARN) {
    findings.push({
      level: 'warn',
      rule: 'too-many-tools',
      tool: null,
      message: `${tools.length} tools. Large tool lists fill the model's context and make picking the right one harder.`,
      fix: 'Merge near-duplicate tools, or let users turn groups of tools on and off.',
    });
  }

  const seen = new Map<string, number>();
  const descriptions = new Map<string, string[]>();
  for (const t of tools) {
    const name = text(t.name);
    const label = name || '(unnamed)';
    if (!name) {
      findings.push({ level: 'error', rule: 'name-missing', tool: null, message: 'A tool has no name.', fix: 'Give every tool a unique name.' });
    } else {
      seen.set(name, (seen.get(name) ?? 0) + 1);
      if (!NAME_RE.test(name)) {
        findings.push({
          level: 'warn',
          rule: 'name-format',
          tool: label,
          message: 'Name has characters some clients reject, or is over 64 characters.',
          fix: 'Use letters, digits, "_" or "-" only, up to 64 characters (for example "search_issues").',
        });
      }
    }

    const description = text(t.description);
    if (!description) {
      findings.push({
        level: 'error',
        rule: 'description-missing',
        tool: label,
        message: 'No description.',
        fix: 'Say what the tool does, when to use it and what it returns, in one or two sentences.',
      });
    } else {
      if (description.length < DESCRIPTION_MIN_CHARS) {
        findings.push({
          level: 'warn',
          rule: 'description-short',
          tool: label,
          message: `Description is ${description.length} characters.`,
          fix: 'Add when to use the tool and what it returns. Models choose tools from this text.',
        });
      } else if (description.length < DESCRIPTION_GOOD_CHARS) {
        findings.push({
          level: 'info',
          rule: 'description-brief',
          tool: label,
          message: 'Description is brief.',
          fix: 'Consider adding what the tool returns and one limit (rate limits, max results, required permissions).',
        });
      }
      if (description.length > DESCRIPTION_MAX_CHARS) {
        findings.push({
          level: 'warn',
          rule: 'description-long',
          tool: label,
          message: `Description is ${description.length} characters.`,
          fix: 'Keep it under about 1,500 characters; move long reference material into a resource.',
        });
      }
      if (VAGUE_RE.test(description) || PLACEHOLDER_RE.test(description)) {
        findings.push({
          level: 'warn',
          rule: 'description-vague',
          tool: label,
          message: 'Description is generic or a placeholder.',
          fix: 'Start with a verb and the object ("Search open GitHub issues by label"), not "A tool for…".',
        });
      }
      if (name && description.toLowerCase().replace(/[^a-z0-9]/g, '') === name.toLowerCase().replace(/[^a-z0-9]/g, '')) {
        findings.push({
          level: 'warn',
          rule: 'description-is-name',
          tool: label,
          message: 'Description only repeats the name.',
          fix: 'Explain what the tool does and returns.',
        });
      }
      const key = description.toLowerCase();
      descriptions.set(key, [...(descriptions.get(key) ?? []), label]);
    }

    lintSchema(label, t.inputSchema, findings);
  }

  for (const [name, count] of seen) {
    if (count > 1) {
      findings.push({
        level: 'error',
        rule: 'name-duplicate',
        tool: name,
        message: `${count} tools are named "${name}".`,
        fix: 'Tool names must be unique within a server.',
      });
    }
  }
  for (const names of descriptions.values()) {
    if (names.length > 1) {
      findings.push({
        level: 'warn',
        rule: 'description-duplicate',
        tool: names[0],
        message: `${names.join(', ')} share the same description.`,
        fix: 'Say how these tools differ, or the model cannot tell which to call.',
      });
    }
  }

  const flagged = new Set(findings.filter((f) => f.tool && f.level !== 'info').map((f) => f.tool));
  const clean = tools.filter((t) => !flagged.has(text(t.name) || '(unnamed)')).length;
  return {
    tools: tools.length,
    findings,
    errors: findings.filter((f) => f.level === 'error').length,
    warnings: findings.filter((f) => f.level === 'warn').length,
    score: tools.length ? Math.round((clean / tools.length) * 100) : 0,
  };
}

/**
 * Tools pasted by a maker: a tools/list response, its result, a bare array,
 * or one tool object. Returns null when nothing tool-like is found.
 */
export function parsePastedTools(raw: string): LintTool[] | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  const pick = (v: unknown): LintTool[] | null => {
    if (Array.isArray(v)) return v.filter((t) => t && typeof t === 'object') as LintTool[];
    if (v && typeof v === 'object') {
      const o = v as Record<string, unknown>;
      if (Array.isArray(o.tools)) return pick(o.tools);
      if (o.result) return pick(o.result);
      if (typeof o.name === 'string') return [o as LintTool];
    }
    return null;
  };
  return pick(parsed);
}
