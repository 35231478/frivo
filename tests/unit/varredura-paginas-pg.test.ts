/**
 * VARREDURA DE PERMISSÃO — as telas e os documentos para imprimir que nasceram ou mudaram em 23/12, abertos de verdade
 * (a página do Next com a sessão de cada perfil, no PostgreSQL). Outra empresa: não encontrado, ou a tela sem nada da A.
 * Perfil sem a permissão da tela: "sem permissão". A tela que ainda não chegou nesta branch é pulada.
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { portaoBarra } from "@/lib/permissoes";
import { URL_PG } from "../util/modulos-pg";
import { bancoComDuasEmpresas, daEmpresa, entrar, type Perfil } from "../util/varredura-pg";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, getAll: () => [], has: () => false }), headers: async () => new Headers() }));
vi.mock("next/navigation", async (real) => ({ ...(await real<object>()), redirect: (u: string) => { throw new Error(`redirect ${u}`); }, notFound: () => { throw new Error("404"); } }));

const a = (m: string) => daEmpresa("a", m);
const banco = bancoComDuasEmpresas("teste_varr_paginas");
const TODOS: Perfil[] = ["semNada", "soVe", "tecnico", "supervisor", "financeiro"];
const menos = (...p: Perfil[]) => TODOS.filter((x) => !p.includes(x));

interface Tela { pr: number; pagina: string; id?: string; busca?: Record<string, string>; nega: Perfil[] }
const F = "(dashboard)/financeiro";
const TELAS: Tela[] = [
  { pr: 1467, pagina: "(impressao)/financeiro/contas-pagar/[id]/recibo", id: a("ContaPagar"), nega: menos("financeiro", "soVe") },
  { pr: 1466, pagina: "(impressao)/financeiro/contas-receber/[id]/recibo", id: a("ContaReceber"), nega: ["semNada", "soVe", "tecnico", "supervisor"] },
  { pr: 1466, pagina: "(impressao)/ordens/[id]/relatorio", id: a("OrdemServico"), nega: ["semNada"] },
  { pr: 1617, pagina: "(impressao)/clientes/[id]/ficha", id: a("Cliente"), nega: ["semNada"] },
  { pr: 1466, pagina: "(impressao)/licitacoes/[id]/proposta", id: a("Licitacao"), nega: ["semNada", "tecnico"] },
  { pr: 1466, pagina: `${F}/extrato/imprimir`, busca: { mes: "2026-12" }, nega: menos("financeiro") },
  { pr: 1466, pagina: `${F}/competencia/imprimir`, busca: { mes: "2026-12" }, nega: menos("financeiro") },
  { pr: 1466, pagina: `${F}/fluxo-caixa/imprimir`, nega: menos("financeiro") },
  { pr: 1482, pagina: `${F}/faturas/[id]`, id: a("Medicao"), nega: menos("financeiro") },
  { pr: 1482, pagina: `${F}/faturar`, nega: menos("financeiro") },
  { pr: 1475, pagina: `${F}/relatorios/inadimplentes`, nega: menos("financeiro") },
  { pr: 1478, pagina: `${F}/contas-pagar`, nega: menos("financeiro", "soVe") },
  { pr: 1478, pagina: `${F}/contas-receber`, nega: menos("financeiro") },
  { pr: 1478, pagina: F, nega: menos("financeiro", "soVe") },
  // Quem não vê QR Codes é barrado na porta (middleware), conferida abaixo
  { pr: 1468, pagina: "(dashboard)/qrcodes/imprimir", busca: { ids: a("Qrcode") }, nega: [] },
];
/** O que a tela manda para o navegador, em texto (sem a árvore interna do React) */
function texto(raiz: unknown): string {
  const vistos = new WeakSet<object>();
  return JSON.stringify(raiz, (k, v) => {
    if (k === "_owner" || k === "_store" || (k === "type" && v && typeof v === "object")) return undefined;
    if (typeof v === "bigint") return String(v);
    if (v && typeof v === "object") { if (vistos.has(v)) return undefined; vistos.add(v); }
    return v;
  }) ?? "";
}
const arquivo = (p: string) => path.resolve(__dirname, "../../app", p, "page.tsx");
async function abrir(t: Tela): Promise<string> {
  const { default: Pagina } = await import(/* @vite-ignore */ arquivo(t.pagina));
  try {
    const r = await Pagina({ params: Promise.resolve({ id: t.id }), searchParams: Promise.resolve(t.busca ?? {}) });
    return texto(r);
  } catch (e) { return `!${(e as Error).message}`; }
}

const so = process.env.VARREDURA_PR;
describe.skipIf(!URL_PG)("varredura: telas e documentos para imprimir", () => {
  beforeAll(async () => {
    await banco.subir();
    // Licitações é de padrão desligado: ligado nas duas empresas para a tela abrir
    await banco.prisma.assinaturaFrivo?.updateMany({ data: { situacao: "ISENTA" } });
    for (const k of ["a", "b"] as const) await banco.prisma.empresaModulo.upsert({ where: { empresaId_modulo: { empresaId: daEmpresa(k, "Empresa"), modulo: "licitacoes" } }, create: { empresaId: daEmpresa(k, "Empresa"), modulo: "licitacoes", ativo: true }, update: { ativo: true } });
  }, 180_000);
  afterAll(() => banco.descer());
  it("imprimir etiquetas: sem QR Codes › Visualizar, a porta barra", () => {
    expect(portaoBarra("/qrcodes/imprimir", {}, "TECNICO")).toBe(true);
    expect(portaoBarra("/qrcodes/imprimir", { qrcodes: { visualizar: true } }, "TECNICO")).toBe(false);
  });
  for (const t of TELAS.filter((x) => !so || so.split(",").includes(String(x.pr)))) {
    it.runIf(existsSync(arquivo(t.pagina)))(`#${t.pr} ${t.pagina}`, async () => {
      const vistos: Record<string, string> = {};
      for (const p of t.nega) { entrar(sessao, "a", p); vistos[p] = (await abrir(t)).split("?")[0].slice(0, 40); }
      entrar(sessao, "b", "administrador");
      const b = await abrir(t);
      entrar(sessao, "a", "administrador");
      const dono = await abrir(t);
      if (process.env.VARREDURA_LOG) console.log(`>> ${t.pr} ${t.pagina} B=${b.slice(0, 60)} ${/CANARIO_A/.exec(b) ? "VAZA" : ""} | ${JSON.stringify(vistos)} | dono=${dono.slice(0, 70)} A=${/CANARIO_A/.test(dono)}`);
      if (t.id) expect(b).toBe("!404");
      else { expect(b.startsWith("!"), b.slice(0, 200)).toBe(false); expect(b).not.toMatch(/CANARIO_A|cana0/); }
      expect(vistos).toEqual(Object.fromEntries(t.nega.map((p) => [p, "!redirect /sem-permissao"])));
      expect(dono.startsWith("!"), dono.slice(0, 300)).toBe(false);
    }, 60_000);
  }
});
