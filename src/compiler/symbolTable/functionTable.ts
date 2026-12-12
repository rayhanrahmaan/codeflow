/**
 * The function table (C, C++, Java): one entry per function definition.
 *
 * It is filled in a first pass over the program, before any body is checked,
 * so a function may be called before (above) its definition, and recursion
 * works. Functions share one global name space: a name may be defined once.
 */
import type { ReturnType, TypeName } from "../ast/astTypes";

/** One parameter in a function's signature. */
export interface FunctionParam {
  name: string;
  type: TypeName;
}

/** One function definition. */
export interface FunctionEntry {
  name: string;
  returnType: ReturnType;
  params: FunctionParam[];
  lineDeclared: number;
  columnDeclared: number;
}

/** Result of `define`: the new entry, or the existing one with the same name. */
export type DefineResult =
  { ok: true; entry: FunctionEntry } | { ok: false; existing: FunctionEntry };

export class FunctionTable {
  private readonly entries = new Map<string, FunctionEntry>();

  /** Adds a function. Fails if the name is already defined (SEM002). */
  define(entry: FunctionEntry): DefineResult {
    const existing = this.entries.get(entry.name);
    if (existing !== undefined) {
      return { ok: false, existing };
    }
    this.entries.set(entry.name, entry);
    return { ok: true, entry };
  }

  /** The function with this name, or null. */
  lookup(name: string): FunctionEntry | null {
    return this.entries.get(name) ?? null;
  }

  /** Plain-data copy of every entry, in definition order. */
  snapshot(): FunctionEntry[] {
    return [...this.entries.values()].map((entry) => ({
      ...entry,
      params: entry.params.map((param) => ({ ...param })),
    }));
  }
}
