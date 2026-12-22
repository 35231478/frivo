/**
 * A34 (segunda rodada, item 2): OCORRÊNCIAS, Prisma real, PostgreSQL real, rotas reais:
 *  - abre sozinha quando a visita conclui com o equipamento em Parado/Atenção (A orçar, com o Encarregado do técnico);
 *    sincronizar de novo não duplica; a visita seguinte entra no histórico da mesma;
 *  - painel: só os tipos que a pessoa trata; outra empresa não vê;
 *  - corretiva em lote: a OS nasce ligada (etapa Corretiva) e, concluída em Normal, a ocorrência resolve sozinha;
 *  - outra visita em Normal: "Resolvida? Confirmar"; confirmar resolve; reincidente se voltar dentro da janela;
 *  - dispensar com motivo; reabrir;
 *  - Configurações › Ocorrências: padrão de fábrica, gravar, pessoa de fora recusada, sem "gerenciar" 403;
 *  - rotina diária: escalona para o Gestor depois dos dias da regra e lembra uma vez por etapa;
 *  - portal: "Equipamentos que precisam de atenção" e "Registrar reclamação" (e as duas desligáveis);
 *  - técnico: a reclamação numa OS dele; noutra OS, 404;
 *  - desligadas: nada abre e as rotas recusam.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/a34-ocorrencias-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_a34_ocorrencias_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any, portal: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const internos = vi.hoisted(() => ({ para: [] as string[], falhar: false }));
vi.mock("@/lib/email", async (orig) => ({
  ...(await orig<object>()),
  enviarEmailInterno: vi.fn(async (_e: string, para: string) => {
    if (internos.falhar) return { ok: false, erro: "Fora do ar" };
    internos.para.push(para); return { ok: true };
  }),
}));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: vi.fn(async () => sessao.portal) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/push/eventos", async (orig) => ({ ...(await orig<object>()), agendarPush: () => {} }));

const TRATA_TUDO = ["tratarParado", "tratarAtencao", "tratarReclamacao", "tratarImpedimento"] as const;
const GESTOR = montarPermissoes({ ocorrencias: [...TRATA_TUDO], ordens: ["visualizar", "criar"], orcamentos: ["visualizar", "criar"], configuracoes: ["visualizar"] });
const como = (id: string, permissoes: Permissoes, role = "OPERADOR", empresaId = "e1") => {
  sessao.atual = { user: { id, name: id, email: `${id}@ficticio.test`, empresaId, role, permissoes, tecnicoId: null } };
};
const comoGestor = () => como("uG", GESTOR);
const comoPortal = (permissoes: Record<string, boolean> = { verEquipamentos: true, abrirChamados: true }) => {
  sessao.portal = { user: { id: "ct1", name: "Contato Fictício", empresaId: "e1", clienteId: "c1", clienteNome: "Cliente", permissoes } };
};

async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown, query = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${query}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const DIA = 86_400_000;

describe.skipIf(!URL_PG)("A34: ocorrências (PostgreSQL real)", () => {
  let prisma: any;
  let sincronizar: typeof import("@/lib/ocorrencias/servidor").sincronizarOcorrenciasDaOs;
  let processarEmpresa: typeof import("@/lib/ocorrencias/avisos-server").processarEmpresa;
  let atencao: typeof import("@/lib/ocorrencias/portal-server").equipamentosQuePrecisamDeAtencao;
  let n = 0;

  /** Uma visita CONCLUÍDA do técnico t1 com a situação de cada equipamento; sincroniza as ocorrências da OS */
  async function visita(situacoes: Record<string, string>, extra: { osId?: string; status?: string } = {}) {
    n++;
    const osId = extra.osId ?? `os${n}`;
    if (!extra.osId) {
      await prisma.ordemServico.create({ data: { id: osId, empresaId: "e1", numero: `OS-${1000 + n}`, clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "Preventiva", status: extra.status ?? "CONCLUIDA" } });
    } else if (extra.status) {
      await prisma.ordemServico.update({ where: { id: osId }, data: { status: extra.status } });
    }
    const atividade = await prisma.atividadeOs.findFirst({ where: { ordemServicoId: osId } })
      ?? await prisma.atividadeOs.create({ data: { empresaId: "e1", ordemServicoId: osId, tecnicoId: "t1", titulo: "Visita" } });
    await prisma.atividadeOs.update({ where: { id: atividade.id }, data: { status: "CONCLUIDA", concluidaEm: new Date(Date.now() + 1000) } });
    for (const [equipamentoId, situacao] of Object.entries(situacoes)) {
      const ja = await prisma.atividadeEquipamento.findFirst({ where: { atividadeId: atividade.id, equipamentoId } });
      if (ja) await prisma.atividadeEquipamento.update({ where: { id: ja.id }, data: { situacao } });
      else await prisma.atividadeEquipamento.create({ data: { atividadeId: atividade.id, equipamentoId, situacao, necessidade: situacao === "FUNCIONANDO" ? null : "Trocar capacitor" } });
    }
    await sincronizar(osId, "e1", null);
    return { osId, atividadeId: atividade.id as string };
  }
  const doEquip = (equipamentoId: string) => prisma.pmocOcorrencia.findMany({ where: { empresaId: "e1", equipamentoId, tipo: { not: null } }, orderBy: { criadoEm: "asc" }, include: { eventos: { orderBy: { criadoEm: "asc" } } } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ sincronizarOcorrenciasDaOs: sincronizar } = await import("@/lib/ocorrencias/servidor"));
    ({ processarEmpresa } = await import("@/lib/ocorrencias/avisos-server"));
    ({ equipamentosQuePrecisamDeAtencao: atencao } = await import("@/lib/ocorrencias/portal-server"));
    await Promise.all(["ocorrencias", "ocorrencias/[id]", "ocorrencias/lote", "ocorrencias/reclamacao-tecnico", "configuracoes/ocorrencias", "portal/reclamacoes"]
      .map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Refrigeração Teste (fictícia)", cnpj: "45.723.174/0001-10", email: "e1@ficticio.test" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "11.222.333/0001-81", email: "e2@ficticio.test" },
    ] });
    // ligadas antes de tudo (o "desde quando" da abertura automática)
    await prisma.configuracao.create({ data: { empresaId: "e1", ocorrenciasLigadasEm: new Date(Date.now() - DIA) } });
    await prisma.tipoOs.create({ data: { id: "tpCorr", empresaId: "e1", nome: "Corretiva", exigeEquipamento: false } });
    await prisma.perfilAcesso.createMany({ data: [
      { id: "pfG", empresaId: "e1", nome: "Gestor", permissoes: GESTOR },
      { id: "pfL", empresaId: "e1", nome: "Encarregado", permissoes: montarPermissoes({ ocorrencias: [...TRATA_TUDO] }) },
      { id: "pfR", empresaId: "e1", nome: "Reclamações", permissoes: montarPermissoes({ ocorrencias: ["tratarReclamacao"] }) },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Admin", email: "uA@ficticio.test", senha: "x", role: "ADMIN" },
      { id: "uG", empresaId: "e1", nome: "Gestora", email: "uG@ficticio.test", senha: "x", role: "OPERADOR", perfilAcessoId: "pfG" },
      { id: "uL", empresaId: "e1", nome: "Líder", email: "uL@ficticio.test", senha: "x", role: "OPERADOR", perfilAcessoId: "pfL" },
      { id: "uR", empresaId: "e1", nome: "Só reclamação", email: "uR@ficticio.test", senha: "x", role: "OPERADOR", perfilAcessoId: "pfR" },
      { id: "uT", empresaId: "e1", nome: "Técnico", email: "uT@ficticio.test", senha: "x", role: "TECNICO" },
      { id: "uB", empresaId: "e2", nome: "Beto", email: "uB@ficticio.test", senha: "x", role: "ADMIN" },
    ] });
    await prisma.tecnico.createMany({ data: [
      { id: "t1", empresaId: "e1", nome: "João Técnico", cpf: "1", telefone: "1", email: "uT@ficticio.test" },
      { id: "t2", empresaId: "e1", nome: "Outro Técnico", cpf: "2", telefone: "2", email: "t2@ficticio.test" },
      { id: "tL", empresaId: "e1", nome: "Líder Técnico", cpf: "3", telefone: "3", email: "uL@ficticio.test" },
    ] });
    await prisma.tecnico.update({ where: { id: "t1" }, data: { competencias: { connect: { id: "tpCorr" } } } });
    await prisma.equipe.create({ data: { id: "eqp1", empresaId: "e1", nome: "Equipe A", liderId: "tL", membros: { connect: [{ id: "t1" }] } } });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Cliente Teste A", cpfCnpj: "1" },
      { id: "cE2", empresaId: "e2", nome: "Cliente da outra", cpfCnpj: "2" },
    ] });
    await prisma.unidade.createMany({ data: [{ id: "un1", empresaId: "e1", clienteId: "c1", nome: "Sede" }, { id: "unE2", empresaId: "e2", clienteId: "cE2", nome: "Sede" }] });
    const eq = (id: string, nome: string) => ({ id, empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "Marca", modelo: "M1", nome });
    await prisma.equipamento.createMany({ data: [eq("eqA", "Split recepção"), eq("eqB", "Split sala 2"), eq("eqC", "Split sala 3")] });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("visita concluída com o equipamento Parado abre a ocorrência: A orçar, com o Encarregado do técnico; sincronizar de novo não duplica", async () => {
    const { osId } = await visita({ eqA: "PARADO", eqB: "FUNCIONANDO" });
    await sincronizar(osId, "e1", null);
    const [o, ...resto] = await doEquip("eqA");
    expect(resto).toEqual([]);
    expect(o).toMatchObject({ tipo: "PARADO", origem: "SITUACAO", gravidade: "ALTA", etapa: "A_ORCAR", pmocId: null, clienteId: "c1", unidadeId: "un1", ordemServicoId: osId, indicadaPorTecnicoId: "t1" });
    expect(o.responsaveis).toEqual(["uL"]);
    expect(o.descricao).toContain("Trocar capacitor");
    expect(o.eventos.map((e: any) => e.tipo)).toEqual(["ABERTA"]);
    // Normal não abre nada
    expect(await doEquip("eqB")).toEqual([]);
  });

  it("a visita seguinte que acha o problema entra no histórico da mesma (sem duplicar) e o tipo segue a situação", async () => {
    await visita({ eqA: "COM_RESTRICAO" });
    const lista = await doEquip("eqA");
    expect(lista).toHaveLength(1);
    expect(lista[0].tipo).toBe("ATENCAO");
    expect(lista[0].eventos.map((e: any) => e.tipo)).toEqual(["ABERTA", "VISITA"]);
  });

  it("painel: quem trata vê, com dias e etapa; quem só trata reclamação não vê equipamento; outra empresa não vê", async () => {
    comoGestor();
    const r = await chamar("ocorrencias", "GET", {}, undefined, "?aba=equipamentos");
    expect(r.status).toBe(200);
    expect(r.json.linhas.map((l: any) => [l.equipamento?.id, l.tipo, l.etapa, l.diasAberta])).toEqual([["eqA", "ATENCAO", "A_ORCAR", 0]]);
    como("uR", montarPermissoes({ ocorrencias: ["tratarReclamacao"] }));
    expect((await chamar("ocorrencias", "GET", {}, undefined, "?aba=equipamentos")).json.linhas).toEqual([]);
    como("uB", permissoesTotais(), "ADMIN", "e2");
    expect((await chamar("ocorrencias", "GET", {}, undefined, "?aba=equipamentos")).json.linhas).toEqual([]);
    como("uX", montarPermissoes({ ordens: ["visualizar"] }));
    expect((await chamar("ocorrencias", "GET")).status).toBe(403);
  });

  it("corretiva em lote: a OS nasce ligada (etapa Corretiva); concluída com o equipamento em Normal, resolve sozinha", async () => {
    const [o] = await doEquip("eqA");
    comoGestor();
    const r = await chamar("ocorrencias/lote", "POST", {}, { acao: "corretiva", ids: [o.id], execucao: { tipoOsId: "tpCorr", tecnicoIds: ["t1"], responsavelId: "t1" } });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    expect(r.json.ordens).toHaveLength(1);
    const osId = r.json.ordens[0].id;
    let atual = await prisma.pmocOcorrencia.findUnique({ where: { id: o.id } });
    expect([atual.osCorretivaId, atual.etapa]).toEqual([osId, "CORRETIVA"]);
    // agendar de novo a mesma: recusado (já tem corretiva em andamento)
    expect((await chamar("ocorrencias/lote", "POST", {}, { acao: "corretiva", ids: [o.id], execucao: { tipoOsId: "tpCorr", tecnicoIds: ["t1"], responsavelId: "t1" } })).status).toBe(409);
    await visita({ eqA: "FUNCIONANDO" }, { osId, status: "CONCLUIDA" });
    atual = await prisma.pmocOcorrencia.findUnique({ where: { id: o.id } });
    expect([atual.situacao, atual.etapa]).toEqual(["RESOLVIDA", "RESOLVIDA"]);
  });

  it("voltou a parar dentro da janela: a nova vem reincidente da anterior", async () => {
    await visita({ eqA: "PARADO" });
    const lista = await doEquip("eqA");
    expect(lista).toHaveLength(2);
    expect(lista[1].reincidenteDeId).toBe(lista[0].id);
  });

  it("outra visita em Normal leva a \"Resolvida? Confirmar\"; confirmar sim resolve", async () => {
    await visita({ eqB: "COM_RESTRICAO" });
    await visita({ eqB: "FUNCIONANDO" });
    const [o] = await doEquip("eqB");
    expect(o.etapa).toBe("CONFIRMAR");
    comoGestor();
    expect((await chamar("ocorrencias/[id]", "PATCH", { id: o.id }, { acao: "confirmar", resolvida: true })).status).toBe(200);
    expect((await prisma.pmocOcorrencia.findUnique({ where: { id: o.id } })).etapa).toBe("RESOLVIDA");
  });

  it("dispensar pede motivo e grava quem e quando; reabrir volta para o ciclo", async () => {
    await visita({ eqC: "PARADO" });
    const [o] = await doEquip("eqC");
    comoGestor();
    expect((await chamar("ocorrencias/lote", "POST", {}, { acao: "dispensar", ids: [o.id], motivo: "x" })).status).toBe(400);
    expect((await chamar("ocorrencias/lote", "POST", {}, { acao: "dispensar", ids: [o.id], motivo: "Cliente vai trocar o aparelho" })).json).toEqual({ dispensadas: 1 });
    let atual = await prisma.pmocOcorrencia.findUnique({ where: { id: o.id } });
    expect([atual.etapa, atual.dispensaMotivo, atual.dispensadaPorId]).toEqual(["DISPENSADA", "Cliente vai trocar o aparelho", "uG"]);
    expect((await chamar("ocorrencias/[id]", "PATCH", { id: o.id }, { acao: "reabrir" })).status).toBe(200);
    atual = await prisma.pmocOcorrencia.findUnique({ where: { id: o.id } });
    expect([atual.etapa, atual.dispensadaEm]).toEqual(["A_ORCAR", null]);
  });

  it("OP M5 (18/12): editar corrige a descrição e o equipamento da aberta, com histórico; equipamento de outro cliente, outra empresa ou encerrada, não", async () => {
    comoGestor();
    const r = await chamar("ocorrencias", "POST", {}, { tipo: "RECLAMACAO", clienteId: "c1", descricao: "Barulho no aparelho" });
    expect(r.status).toBe(201);
    const id = r.json.id as string;
    // a descrição e o equipamento novos; o local segue o do equipamento; o que mudou vai para o histórico
    expect((await chamar("ocorrencias/[id]", "PATCH", { id }, { acao: "editar", descricao: "Barulho no split da sala 2", equipamentoId: "eqB" })).status).toBe(200);
    let o = await prisma.pmocOcorrencia.findUnique({ where: { id }, include: { eventos: { orderBy: { criadoEm: "asc" } } } });
    expect([o.descricao, o.equipamentoId, o.unidadeId]).toEqual(["Barulho no split da sala 2", "eqB", "un1"]);
    const ev = o.eventos.at(-1);
    expect([ev.tipo, ev.usuarioId]).toEqual(["EDITADA", "uG"]);
    expect(ev.texto).toContain("era: Barulho no aparelho");
    expect(ev.texto).toContain("Split sala 2");
    // sem mudança: nada no histórico
    const antes = o.eventos.length;
    expect((await chamar("ocorrencias/[id]", "PATCH", { id }, { acao: "editar", descricao: "Barulho no split da sala 2", equipamentoId: "eqB" })).status).toBe(200);
    expect(await prisma.ocorrenciaEvento.count({ where: { ocorrenciaId: id } })).toBe(antes);
    // tirar o equipamento
    expect((await chamar("ocorrencias/[id]", "PATCH", { id }, { acao: "editar", descricao: "Barulho no split da sala 2", equipamentoId: null })).status).toBe(200);
    expect((await prisma.pmocOcorrencia.findUnique({ where: { id } })).equipamentoId).toBeNull();
    // descrição curta: 400 com o campo
    const curta = await chamar("ocorrencias/[id]", "PATCH", { id }, { acao: "editar", descricao: "ab", equipamentoId: null });
    expect(curta.status).toBe(400);
    // equipamento de outro cliente da mesma empresa: 400
    await prisma.cliente.create({ data: { id: "cM5", empresaId: "e1", nome: "Outro cliente", cpfCnpj: "9" } });
    await prisma.unidade.create({ data: { id: "unM5", empresaId: "e1", clienteId: "cM5", nome: "Filial" } });
    await prisma.equipamento.create({ data: { id: "eqM5", empresaId: "e1", unidadeId: "unM5", tipo: "AR_CONDICIONADO_SPLIT", marca: "Marca", modelo: "M1", nome: "Split de outro cliente" } });
    expect((await chamar("ocorrencias/[id]", "PATCH", { id }, { acao: "editar", descricao: "Barulho no split", equipamentoId: "eqM5" })).status).toBe(400);
    // outra empresa: 404
    como("uB", permissoesTotais(), "ADMIN", "e2");
    expect((await chamar("ocorrencias/[id]", "PATCH", { id }, { acao: "editar", descricao: "Tentativa de fora", equipamentoId: null })).status).toBe(404);
    // encerrada (resolvida): não se edita; reabrir antes
    comoGestor();
    expect((await chamar("ocorrencias/[id]", "PATCH", { id }, { acao: "resolver", texto: "Trocado o rolamento" })).status).toBe(200);
    expect((await chamar("ocorrencias/[id]", "PATCH", { id }, { acao: "editar", descricao: "Depois de resolvida", equipamentoId: null })).status).toBe(404);
    o = await prisma.pmocOcorrencia.findUnique({ where: { id } });
    expect(o.descricao).toBe("Barulho no split da sala 2");
  });

  it("rotina diária: escalona para o Gestor depois de 7 dias e lembra uma vez por etapa", async () => {
    const [o] = await doEquip("eqC");
    const daqui8 = new Date(Date.now() + 8 * DIA);
    const r1 = await processarEmpresa("e1", daqui8);
    expect(r1.escalonadas).toBeGreaterThanOrEqual(1);
    expect(r1.lembretes).toBeGreaterThanOrEqual(1);
    const atual = await prisma.pmocOcorrencia.findUnique({ where: { id: o.id }, include: { eventos: true } });
    expect(atual.escalonadaEm).not.toBeNull();
    expect(atual.responsaveis).toEqual(expect.arrayContaining(["uL", "uG"]));
    expect(atual.eventos.filter((e: any) => e.tipo === "LEMBRETE")).toHaveLength(1);
    // de novo no mesmo dia: nada repete
    const r2 = await processarEmpresa("e1", daqui8);
    expect([r2.escalonadas, r2.lembretes]).toEqual([0, 0]);
  });

  it("resumo por e-mail: um por pessoa por dia, mesmo com rodadas juntas; a falha é tentada de novo", async () => {
    const antes = await prisma.ocorrenciaRegra.findMany({ where: { empresaId: "e1" } });
    await prisma.ocorrenciaRegra.upsert({
      where: { empresaId_tipo: { empresaId: "e1", tipo: "PARADO" } },
      create: { empresaId: "e1", tipo: "PARADO", responsavel: "PAPEL", papel: "GESTOR", avisoResumo: true }, update: { avisoResumo: true },
    });
    await prisma.pmocOcorrencia.create({ data: { id: "ocResumo", empresaId: "e1", data: new Date(), descricao: "Parado", gravidade: "ALTA", tipo: "PARADO", responsaveis: ["uG"], etapa: "A_ORCAR", etapaEm: new Date() } });
    const agora = new Date();
    internos.para = [];
    internos.falhar = true;
    expect((await processarEmpresa("e1", agora)).resumos).toBe(0);
    internos.falhar = false;
    await Promise.all([processarEmpresa("e1", agora), processarEmpresa("e1", agora)]);
    await processarEmpresa("e1", agora);
    expect(internos.para.filter((p) => p === "uG@ficticio.test")).toHaveLength(1);
    expect(new Set(internos.para).size).toBe(internos.para.length);
    await processarEmpresa("e1", new Date(agora.getTime() + DIA));
    expect(internos.para.filter((p) => p === "uG@ficticio.test")).toHaveLength(2);
    await prisma.pmocOcorrencia.delete({ where: { id: "ocResumo" } });
    if (!antes.length) await prisma.ocorrenciaRegra.deleteMany({ where: { empresaId: "e1" } });
  });

  it("Configurações › Ocorrências: padrão de fábrica; grava a Reclamação para uma pessoa; pessoa de fora recusada; sem gerenciar 403", async () => {
    como("uA", permissoesTotais(), "ADMIN");
    const g = await chamar("configuracoes/ocorrencias", "GET");
    expect(g.status).toBe(200);
    expect(g.json.config).toMatchObject({ ligadas: true, reincidenciaDias: 90, portalAtencao: true, portalReclamacao: true, comissaoIndicacao: false });
    const regras = g.json.regras.map((r: any) => (r.tipo === "RECLAMACAO" ? { ...r, responsavel: "PESSOA", usuarioId: "uR", papel: null } : r));
    const corpo = { ...g.json.config, regras };
    expect((await chamar("configuracoes/ocorrencias", "PUT", {}, { ...corpo, regras: regras.map((r: any) => (r.tipo === "RECLAMACAO" ? { ...r, usuarioId: "uB" } : r)) })).status).toBe(400);
    const p = await chamar("configuracoes/ocorrencias", "PUT", {}, corpo);
    expect(p.status, JSON.stringify(p.json)).toBe(200);
    expect(p.json.regras.find((r: any) => r.tipo === "RECLAMACAO")).toMatchObject({ responsavel: "PESSOA", usuarioId: "uR" });
    comoGestor();
    expect((await chamar("configuracoes/ocorrencias", "PUT", {}, corpo)).status).toBe(403);
  });

  it("portal: \"Equipamentos que precisam de atenção\" com situação, desde quando e etapa do cliente; a seção desliga", async () => {
    const itens = await atencao({ empresaId: "e1", clienteId: "c1" });
    expect(itens.map((i) => [i.equipamentoId, i.situacao, i.etapa])).toEqual([["eqA", "Parado", "Em análise"], ["eqC", "Parado", "Em análise"]]);
    expect(itens[0].desde).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    // jornada 20/12: o nome de toda tela do portal (o cadastrado), e o local com o bloco antes da sala
    expect(itens[0].equipamento).toBe("Split recepção");
    await prisma.equipamento.update({ where: { id: "eqC" }, data: { nome: null, marca: "Gree", modelo: "G-Top", capacidade: "9000", setor: "Bloco 01", localizacao: "Sala 03" } });
    const semNome = (await atencao({ empresaId: "e1", clienteId: "c1" })).find((i) => i.equipamentoId === "eqC")!;
    expect(semNome.equipamento).not.toBe("Gree G-Top"); // marca e modelo nunca é o nome
    // Decisão 9 (jornada 20/12): sem nome, a sala é o nome no portal, e ela não se repete no local
    expect(semNome.equipamento).toBe("Sala 03");
    expect(semNome.local).toBe("Bloco 01");
    await prisma.equipamento.update({ where: { id: "eqC" }, data: { nome: "Split sala 3", marca: "Marca", modelo: "M1", capacidade: null, setor: null, localizacao: null } });
    expect(await atencao({ empresaId: "e2", clienteId: "c1" })).toEqual([]);
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { ocorrenciasPortalAtencao: false } });
    expect(await atencao({ empresaId: "e1", clienteId: "c1" })).toEqual([]);
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { ocorrenciasPortalAtencao: true } });
  });

  it("portal: \"Registrar reclamação\" vira Reclamação (origem Portal) para quem trata; sem abrir chamados ou desligada, 403", async () => {
    comoPortal();
    const r = await chamar("portal/reclamacoes", "POST", {}, { descricao: "O técnico deixou o forro sujo", equipamentoId: "eqB" });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    const o = await prisma.pmocOcorrencia.findUnique({ where: { id: r.json.id } });
    expect(o).toMatchObject({ tipo: "RECLAMACAO", origem: "PORTAL", clienteId: "c1", unidadeId: "un1", equipamentoId: "eqB", responsaveis: ["uR"] });
    comoPortal({ verEquipamentos: true });
    expect((await chamar("portal/reclamacoes", "POST", {}, { descricao: "Outra reclamação" })).status).toBe(403);
    comoPortal();
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { ocorrenciasPortalReclamacao: false } });
    expect((await chamar("portal/reclamacoes", "POST", {}, { descricao: "Outra reclamação" })).status).toBe(403);
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { ocorrenciasPortalReclamacao: true } });
  });

  it("técnico: a reclamação que ouviu numa OS dele vira ocorrência indicada por ele; noutra OS, 404", async () => {
    sessao.atual = { user: { id: "uT", name: "Técnico", email: "uT@ficticio.test", empresaId: "e1", role: "TECNICO", permissoes: {}, tecnicoId: "t1" } };
    const r = await chamar("ocorrencias/reclamacao-tecnico", "POST", {}, { ordemServicoId: "os1", descricao: "Cliente reclama do barulho" });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    expect(await prisma.pmocOcorrencia.findUnique({ where: { id: r.json.id } })).toMatchObject({ tipo: "RECLAMACAO", origem: "TECNICO", indicadaPorTecnicoId: "t1", ordemServicoId: "os1" });
    await prisma.ordemServico.create({ data: { id: "osT2", empresaId: "e1", numero: "OS-9999", clienteId: "c1", criadoPorId: "uA", descricao: "De outro", atividades: { create: { empresaId: "e1", tecnicoId: "t2", titulo: "Visita" } } } });
    expect((await chamar("ocorrencias/reclamacao-tecnico", "POST", {}, { ordemServicoId: "osT2", descricao: "Cliente reclama do barulho" })).status).toBe(404);
  });

  it("desligadas: a visita não abre nada, as rotas recusam e o portal não mostra", async () => {
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { ocorrenciasLigadas: false } });
    const antes = await prisma.pmocOcorrencia.count({ where: { tipo: { not: null } } });
    await visita({ eqB: "PARADO" });
    expect(await prisma.pmocOcorrencia.count({ where: { tipo: { not: null } } })).toBe(antes);
    comoGestor();
    expect((await chamar("ocorrencias", "GET")).status).toBe(403);
    expect(await atencao({ empresaId: "e1", clienteId: "c1" })).toEqual([]);
    comoPortal();
    expect((await chamar("portal/reclamacoes", "POST", {}, { descricao: "Outra reclamação" })).status).toBe(403);
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { ocorrenciasLigadas: true } });
  });
});
