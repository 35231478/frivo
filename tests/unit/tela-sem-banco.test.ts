/**
 * Tela não carrega o banco. Um componente "use client" que chega a lib/prisma (mesmo só por uma constante do mesmo
 * arquivo) leva o Prisma para o navegador. No servidor de desenvolvimento a página cai em "Página indisponível", como a OS
 * em 23/12: a cor do status financeiro morava no arquivo que consulta as contas.
 * Este teste anda pelos imports de valor (os de tipo somem na compilação) de cada componente de tela.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const RAIZ = path.resolve(__dirname, "../..");
const ALVO = path.join(RAIZ, "lib/prisma.ts");
const EXTENSOES = [".ts", ".tsx", "/index.ts", "/index.tsx"];
const textos = new Map<string, string>();
const ler = (f: string) => { let t = textos.get(f); if (t === undefined) textos.set(f, (t = fs.readFileSync(f, "utf8"))); return t; };
const semComentario = (t: string) => t.replace(/^\s*(?:\/\*[\s\S]*?\*\/\s*|\/\/[^\n]*\n\s*)*/, "");
const diretiva = (f: string, qual: "client" | "server") => new RegExp(`^["']use ${qual}["']`).test(semComentario(ler(f)));

function arquivos(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((x) => {
    const p = path.join(dir, x.name);
    return x.isDirectory() ? arquivos(p) : /\.tsx?$/.test(x.name) ? [p] : [];
  });
}
function resolver(de: string, alvo: string): string | null {
  const base = alvo.startsWith("@/") ? path.join(RAIZ, alvo.slice(2)) : alvo.startsWith(".") ? path.resolve(path.dirname(de), alvo) : null;
  return base ? EXTENSOES.map((e) => base + e).find((p) => fs.existsSync(p)) ?? null : null;
}
const imports = new Map<string, string[]>();
function importados(f: string): string[] {
  const ja = imports.get(f);
  if (ja) return ja;
  const lista: string[] = [];
  for (const m of ler(f).matchAll(/^(?:import|export)\s+(?!type\b)(?:([^;"']*?)\s*from\s+)?["']([^"']+)["']/gm)) {
    const nomes = m[1]?.match(/^\{([\s\S]*)\}$/)?.[1].split(",").map((x) => x.trim()).filter(Boolean);
    if (nomes?.length && nomes.every((x) => x.startsWith("type "))) continue;
    const r = resolver(f, m[2]);
    if (r) lista.push(r);
  }
  imports.set(f, lista);
  return lista;
}
function caminhoAteOBanco(tela: string): string[] | null {
  const fila = [[tela]];
  const vistos = new Set([tela]);
  for (let c = fila.shift(); c; c = fila.shift()) {
    const f = c[c.length - 1];
    if (f === ALVO) return c;
    if (diretiva(f, "server")) continue; // ação do servidor: a tela só recebe a chamada
    for (const d of importados(f)) if (!vistos.has(d)) { vistos.add(d); fila.push([...c, d]); }
  }
  return null;
}

describe("tela sem banco", () => {
  it("nenhum componente de tela leva lib/prisma para o navegador", () => {
    const telas = ["components", "app"].flatMap((d) => arquivos(path.join(RAIZ, d))).filter((f) => diretiva(f, "client"));
    expect(telas.length).toBeGreaterThan(300);
    const caminhos = telas.map(caminhoAteOBanco).filter((c): c is string[] => !!c).map((c) => c.map((f) => path.relative(RAIZ, f)).join(" > "));
    expect(caminhos).toEqual([]);
  });
});
