/**
 * ES-20 (varredura 16/12, decisão do Edione): as rotas de API GET do Estoque e das Notas fiscais de compra que nenhuma tela,
 * app ou código chamava saíram. As telas leem o lib direto (listarEstoque, extratoProduto, filaSeparacao…), e as
 * regras continuam provadas nos testes delas pelo lib. Onde o arquivo tinha outro método em uso (POST, PUT, DELETE),
 * o arquivo fica e só o GET saiu.
 */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

const RAIZ = path.resolve(__dirname, "../..");
const ler = (rel: string) => readFileSync(path.join(RAIZ, rel), "utf8");
const metodos = (rel: string) => [...ler(rel).matchAll(/export async function (GET|POST|PUT|PATCH|DELETE)\b/g)].map((m) => m[1]).sort();

const APAGADAS = [
  "app/api/estoque/route.ts",
  "app/api/estoque/alertas/route.ts",
  "app/api/estoque/conferencia/route.ts",
  "app/api/estoque/[produtoId]/route.ts",
  "app/api/estoque/separacao/route.ts",
  "app/api/estoque/devolucao/route.ts",
];
const SEM_GET: [string, string[]][] = [
  ["app/api/compras/notas/route.ts", ["POST"]],
  ["app/api/compras/notas/[id]/route.ts", ["DELETE"]],
  ["app/api/compras/notas/[id]/obra/route.ts", ["PUT"]],
  ["app/api/estoque/contagens/route.ts", ["POST"]],
];

function arquivos(dir: string, fora = /node_modules|\.next/): string[] {
  const abs = path.join(RAIZ, dir);
  if (!existsSync(abs)) return [];
  return readdirSync(abs).flatMap((n) => {
    const rel = path.join(dir, n);
    if (fora.test(rel)) return [];
    return statSync(path.join(RAIZ, rel)).isDirectory() ? arquivos(rel, fora) : /\.(tsx?|jsx?|mjs)$/.test(n) ? [rel] : [];
  });
}

describe("ES-20: rotas GET sem chamador", () => {
  it("as rotas só de GET saíram", () => {
    for (const f of APAGADAS) expect(existsSync(path.join(RAIZ, f)), f).toBe(false);
  });

  it("os arquivos com outro método em uso ficam, sem o GET", () => {
    for (const [f, ms] of SEM_GET) expect(metodos(f), f).toEqual(ms);
  });

  it("as subrotas que as telas usam continuam (movimentações, preço, recálculo, contagem, visualizar, DANFE, XML)", () => {
    for (const f of [
      "app/api/estoque/[produtoId]/movimentacoes/route.ts", "app/api/estoque/[produtoId]/preco/route.ts", "app/api/estoque/[produtoId]/recalcular/route.ts",
      "app/api/estoque/contagens/[id]/route.ts", "app/api/estoque/custos/route.ts",
      "app/api/compras/notas/[id]/visualizar/route.ts", "app/api/compras/notas/[id]/danfe/route.ts", "app/api/compras/notas/[id]/xml/route.ts",
    ]) expect(existsSync(path.join(RAIZ, f)), f).toBe(true);
  });

  it("nenhum código (telas, lib, app, worker) pede GET a elas", () => {
    const codigo = ["app", "components", "lib", "hooks", "worker", "public", "scripts"].flatMap((d) => arquivos(d)).filter((f) => !f.startsWith("app/api/"));
    const fonte = codigo.map((f) => [f, ler(f)] as const);
    // O caminho exato num fetch (aspas, crase ou "?" logo depois): as subrotas (/api/estoque/contagens/…) não contam;
    // o prefixo "/api/estoque" do catálogo de módulos é a trava do módulo, não um pedido
    const Q = "[\"'`]";
    const alvos = [
      new RegExp(`fetch\\(\\s*${Q}/api/estoque(\\?[^"'\`]*)?${Q}`),
      new RegExp(`fetch\\(\\s*\`/api/estoque/\\$\\{[^}]+\\}(\\?[^\`]*)?\``),
      /\/api\/estoque\/(alertas|conferencia|separacao|devolucao)\b/,
      new RegExp(`fetch\\(\\s*${Q}/api/compras/notas(\\?[^"'\`]*)?${Q}\\s*\\)`),
      new RegExp(`fetch\\(\\s*\`/api/compras/notas/\\$\\{[^}]+\\}(/obra)?(\\?[^\`]*)?\`\\s*(\\)|,\\s*\\{\\s*cache)`),
      new RegExp(`fetch\\(\\s*${Q}/api/estoque/contagens(\\?[^"'\`]*)?${Q}\\s*(\\)|,\\s*\\{\\s*cache)`),
    ];
    for (const [f, src] of fonte) for (const r of alvos) expect(src, `${f} ${r}`).not.toMatch(r);
  });
});
