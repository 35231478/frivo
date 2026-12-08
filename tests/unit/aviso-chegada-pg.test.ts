/**
 * Pedido da sessão App: o "Cheguei" que não avisou o cliente, no banco de verdade (schema descartável via `prisma db
 * push`, dados fictícios): os avisos da OS, a contagem do painel de Pendências (por OS, com o "Ver só os próprios"),
 * o "Ciente" (permissão, histórico, outra empresa) e o painel montado pelo contarSino.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/aviso-chegada-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { MOTIVO_CLIENTE_NAO_RECEBE, MOTIVO_CLIENTE_SEM_EMAIL, MOTIVO_EMPRESA_SEM_EMAIL, PREFIXO_FALHA_ENVIO } from "@/lib/os/aviso-chegada";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_aviso_chegada_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const como = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1", id = empresaId === "e1" ? "uA" : "uB") => {
  sessao.atual = { user: { id, name: "Ana", email: `${id}@x.com`, empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};

describe.skipIf(!URL_PG)("Aviso do Cheguei que não saiu (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;

  /** Uma OS com uma atividade e os toques dela (cada toque num dia) */
  async function osCom(toques: [status: string, detalhe: string | null, evento?: string][], extra: { empresaId?: string; criadoPorId?: string } = {}) {
    const id = `os${++n}`, empresaId = extra.empresaId ?? "e1";
    await prisma.ordemServico.create({ data: { id, empresaId, numero: `OS-${1000 + n}`, clienteId: empresaId === "e1" ? "c1" : "c2", descricao: "Preventiva", status: "EM_ANDAMENTO", criadoPorId: extra.criadoPorId ?? (empresaId === "e1" ? "uA" : "uB") } });
    await prisma.atividadeOs.create({ data: { id: `${id}a`, empresaId, ordemServicoId: id, titulo: "Limpeza dos splits", status: "EM_ANDAMENTO" } });
    for (const [i, [avisoStatus, avisoDetalhe, evento]] of toques.entries()) {
      await prisma.atividadeAviso.create({ data: {
        empresaId, atividadeId: `${id}a`, evento: evento ?? "CHEGOU", dia: new Date(Date.UTC(2026, 11, 1 + i)), registradoEm: new Date(Date.UTC(2026, 11, 1 + i, 13, n)),
        usuarioId: "uT", avisoStatus, avisoDetalhe,
      } });
    }
    return id;
  }
  const ciente = async (osId: string) => {
    const mod = await import("@/app/api/ordens/[id]/aviso-chegada/route");
    const res: Response = await mod.POST(new NextRequest("https://app.exemplo.com/api/x", { method: "POST" }), { params: Promise.resolve({ id: osId }) });
    return { status: res.status, json: await res.json() };
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima Total", cnpj: "1", email: "e@x.com" }, { id: "e2", nome: "Outra", cnpj: "2", email: "o@x.com" }] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana Souza", email: "ana@x.com", senha: "x", role: "ADMIN" },
      { id: "uV", empresaId: "e1", nome: "Vera Vendas", email: "vera@x.com", senha: "x", role: "OPERADOR" },
      { id: "uT", empresaId: "e1", nome: "João Silva", email: "joao@x.com", senha: "x", role: "TECNICO" },
      { id: "uB", empresaId: "e2", nome: "Beto", email: "beto@x.com", senha: "x", role: "ADMIN" },
    ] });
    await prisma.cliente.createMany({ data: [{ id: "c1", empresaId: "e1", nome: "Hospital Fictício", cpfCnpj: "1" }, { id: "c2", empresaId: "e2", nome: "Cliente da Outra", cpfCnpj: "2" }] });
  }, 120_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("a OS lista só o que pede ação; a contagem é por OS e respeita o 'Ver só os próprios'; Ciente tira da OS e da contagem", async () => {
    const { avisosChegadaDaOs, contarAvisosChegada } = await import("@/lib/os/aviso-chegada-server");
    const { filtroOrdens } = await import("@/lib/escopo/proprios");
    const osA = await osCom([["SEM_DESTINO", MOTIVO_CLIENTE_SEM_EMAIL], ["INDISPONIVEL", MOTIVO_EMPRESA_SEM_EMAIL], ["SEM_DESTINO", MOTIVO_CLIENTE_NAO_RECEBE]]);
    const osB = await osCom([["INDISPONIVEL", `${PREFIXO_FALHA_ENVIO}: Domínio não verificado`]], { criadoPorId: "uV" });
    await osCom([["ENVIADO", null], ["INDISPONIVEL", "aviso ao cliente desligado em Equipes › App do colaborador"], ["INDISPONIVEL", MOTIVO_EMPRESA_SEM_EMAIL, "A_CAMINHO"], ["ATRASADO", "tocado sem sinal; chegou ao sistema 9 min depois"]]);
    const osOutra = await osCom([["SEM_DESTINO", MOTIVO_CLIENTE_SEM_EMAIL]], { empresaId: "e2" });

    expect((await avisosChegadaDaOs("e1", osA)).map((a) => a.causa)).toEqual(["EMPRESA_SEM_EMAIL", "CLIENTE_SEM_EMAIL"]);
    expect(await avisosChegadaDaOs("e1", osOutra)).toEqual([]); // outra empresa: nada
    // O toque leva à OS do aviso mais recente (a OS A tem um de 02/12; a B, de 01/12)
    expect(await contarAvisosChegada("e1")).toEqual({ avisosChegada: 2, avisoChegadaOsId: osA });
    // "Ver só os próprios" de Vera: só a OS que ela abriu
    const vera = { id: "uV", role: "OPERADOR", permissoes: montarPermissoes({ ordens: ["visualizar", "verSoProprios" as any] }) };
    const so = filtroOrdens(vera as any);
    if (Object.keys(so).length) expect(await contarAvisosChegada("e1", so)).toEqual({ avisosChegada: 1, avisoChegadaOsId: osB });

    // Ciente: sem Ordens › Editar = 403; outra empresa = 404; com permissão marca os 2 e deixa no histórico
    como(montarPermissoes({ ordens: ["visualizar"] }));
    expect((await ciente(osA)).status).toBe(403);
    como(permissoesTotais(), "e2");
    expect((await ciente(osA)).status).toBe(404);
    como();
    expect(await ciente(osA)).toEqual({ status: 200, json: { marcados: 2 } });
    expect(await avisosChegadaDaOs("e1", osA)).toEqual([]);
    expect(await contarAvisosChegada("e1")).toEqual({ avisosChegada: 1, avisoChegadaOsId: osB });
    const hist = await prisma.osHistorico.findMany({ where: { ordemServicoId: osA }, select: { acao: true, detalhes: true, usuarioId: true } });
    expect(hist).toEqual([{ acao: "Aviso de chegada não enviado: ciente", detalhes: "2 avisos ao cliente que não saíram", usuarioId: "uA" }]);
    const marcados = await prisma.atividadeAviso.findMany({ where: { atividade: { ordemServicoId: osA } }, select: { avisoCienteEm: true, avisoCientePorId: true, avisoDetalhe: true } });
    // O que não pedia ação (escolha do cliente) fica como estava
    expect(marcados.filter((m: any) => m.avisoCienteEm).map((m: any) => m.avisoCientePorId)).toEqual(["uA", "uA"]);
    expect(marcados.find((m: any) => m.avisoDetalhe === MOTIVO_CLIENTE_NAO_RECEBE).avisoCienteEm).toBeNull();
    // De novo: nada a marcar, nenhum histórico a mais
    expect(await ciente(osA)).toEqual({ status: 200, json: { marcados: 0 } });
    expect(await prisma.osHistorico.count({ where: { ordemServicoId: osA } })).toBe(1);
  });

  it("o painel de Pendências conta pelo contarSino; o sino (sem o painel) não consulta", async () => {
    const { contarSino } = await import("@/lib/alertas/sino-server");
    const { escopoDoSino } = await import("@/lib/alertas/sino");
    const escopo = escopoDoSino({ permissoes: permissoesTotais(), role: "ADMIN", restrito: false });
    const base = { empresaId: "e1", usuarioId: "uA", escopo, filtroTecnico: {} as any, quem: { id: "uA", role: "ADMIN", permissoes: permissoesTotais() } };
    const painel = await contarSino({ ...base, painel: true });
    expect(painel.foraDoNumero.avisosChegada).toBe(1);
    const sino = await contarSino({ ...base, painel: false });
    expect(sino.foraDoNumero.avisosChegada).toBe(0);
  });
});
