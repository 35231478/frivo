/**
 * A TELA DO NAVEGADOR NÃO CARREGA O BANCO. Um componente "use client" que chega a lib/prisma por qualquer caminho de
 * import leva o módulo do servidor para o navegador, e a página inteira deixa de abrir (foi o caso do Novo orçamento e do
 * QR Code depois de lib/valores-exatos, que lê os modelos do Prisma ao carregar). Import só de tipo não conta: some no build.
 */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, normalize } from "node:path";

const RAIZ = process.cwd();
const arquivos = (dir: string): string[] => !existsSync(join(RAIZ, dir)) ? [] : readdirSync(join(RAIZ, dir)).flatMap((n) => {
  const p = `${dir}/${n}`;
  return statSync(join(RAIZ, p)).isDirectory() ? arquivos(p) : /\.tsx?$/.test(n) ? [p] : [];
});
const textos = new Map<string, string>();
const ler = (p: string) => { if (!textos.has(p)) textos.set(p, readFileSync(join(RAIZ, p), "utf8")); return textos.get(p)!; };
const ehArquivo = (p: string) => existsSync(join(RAIZ, p)) && statSync(join(RAIZ, p)).isFile();

function resolver(modulo: string, de: string): string | null {
  const base = modulo.startsWith("@/") ? modulo.slice(2) : modulo.startsWith(".") ? normalize(join(dirname(de), modulo)).replaceAll("\\", "/") : null;
  if (!base) return null;
  return ["", ".ts", ".tsx", "/index.ts", "/index.tsx"].map((e) => base + e).find(ehArquivo) ?? null;
}

/** Os arquivos que o módulo carrega de verdade (sem os imports só de tipo) */
function carregados(p: string): string[] {
  return ler(p).split(/\n(?=\s*(?:import|export)\b)/).flatMap((parte) => {
    const m = /^\s*(?:import|export)\s+([^"';]*?)\bfrom\s+["']([^"']+)["']/.exec(parte) ?? /^\s*import\s+()["']([^"']+)["']/.exec(parte);
    if (!m) return [];
    const nomes = m[1].trim();
    if (/^type\b/.test(nomes)) return [];
    if (/^\{/.test(nomes)) {
      const lista = nomes.replace(/[{}]/g, "").split(",").map((n) => n.trim()).filter(Boolean);
      if (lista.length && lista.every((n) => n.startsWith("type "))) return [];
    }
    const alvo = resolver(m[2], p);
    return alvo ? [alvo] : [];
  });
}

const diretiva = (p: string, qual: string) => new RegExp(`^\\s*(?:/\\*[\\s\\S]*?\\*/\\s*|//[^\\n]*\\n\\s*)*["']use ${qual}["']`).test(ler(p).slice(0, 4000));

describe("componente do navegador não chega ao Prisma", () => {
  it("nenhum caminho de import de um \"use client\" até lib/prisma", () => {
    const clientes = ["app", "components", "hooks", "lib"].flatMap(arquivos).filter((p) => diretiva(p, "client"));
    expect(clientes.length).toBeGreaterThan(500);
    const veioDe = new Map<string, string | null>(clientes.map((c) => [c, null]));
    const fila = [...clientes];
    const caminhos: string[] = [];
    for (let i = 0; i < fila.length; i++) {
      const p = fila[i];
      if (diretiva(p, "server")) continue; // ação do servidor: o navegador recebe só a chamada
      for (const alvo of carregados(p)) {
        if (alvo === "lib/prisma.ts") {
          const caminho = [alvo, p];
          for (let q = veioDe.get(p); q; q = veioDe.get(q)) caminho.push(q);
          caminhos.push(caminho.reverse().join(" → "));
        }
        if (!veioDe.has(alvo)) { veioDe.set(alvo, p); fila.push(alvo); }
      }
    }
    expect(caminhos).toEqual([]);
  });
});
