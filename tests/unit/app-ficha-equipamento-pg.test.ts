/**
 * Item 7 (2ª rodada, A14+A32) — a ficha do equipamento no app com o Prisma real num PostgreSQL real (schema
 * descartável, dados FICTÍCIOS):
 *  - o retrato da OS leva a ficha de cada equipamento: a capa, os dados técnicos, o PMOC vigente, as pendências
 *    abertas, os 3 últimos atendimentos (de outras visitas), a última medição de cada item e as peças trocadas;
 *  - sempre da empresa da sessão; o histórico só com "Equipamentos › Visualizar" e o módulo; as ocorrências só com
 *    Ocorrências ligada; o valor das peças só com "Esconder valores" desligado;
 *  - a foto do cadastro pela rota do app: só equipamento de uma atividade que o técnico vê;
 *  - "Adicionar foto" (sincronização): só no cadastro SEM foto, nunca troca; outra empresa recusada; desligado o
 *    cadastro em campo, recusa; fica no histórico da OS.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/postgres" npx vitest run --maxWorkers=1 tests/unit/app-ficha-equipamento-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESET_PARCEIRO } from "@/lib/empresa/padroes";
import { PRESETS, montarPermissoes, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_ficha_equip_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const comoTecnico = (permissoes = PRESETS.TECNICO, tecnicoId = "t1") => {
  sessao.atual = { user: { id: "uT", name: "Técnico", email: "tecnico@exemplo.test", empresaId: "e1", role: "TECNICO", permissoes, tecnicoId } };
};

async function chamar(rota: string, metodo: string, params: Record<string, string>, corpo?: unknown, busca = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${busca}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, tipo: res.headers.get("content-type") ?? "", json: (res.headers.get("content-type") ?? "").includes("json") ? await res.json() : null };
}
const sync = async (operacoes: unknown[]) => (await chamar("tecnico/sync", "POST", {}, { operacoes })).json.resultados as any[];
const fotoCadastro = (equipamentoId: string, dataUrl = PNG) => ({ id: randomUUID(), tipo: "fotoCadastroEquipamento", atividadeId: "a1", em: new Date().toISOString(), equipamentoId, dados: { dataUrl } });

describe.skipIf(!URL_PG)("item 7: a ficha do equipamento no app (PostgreSQL real)", () => {
  let prisma: any;
  let fichasParaRetrato: typeof import("@/lib/execucao/ficha-equipamento").fichasParaRetrato;
  let esquecerModulos: (e?: string) => void;
  let MSG_CADASTRO_JA_TEM_FOTO = "", ACAO_FOTO_CADASTRO_CAMPO = "";
  const QUEM = { permissoes: PRESETS.TECNICO, role: "TECNICO" };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await import("@/app/api/tecnico/sync/route");
    ({ fichasParaRetrato } = await import("@/lib/execucao/ficha-equipamento"));
    ({ esquecerModulos } = await import("@/lib/modulos/servidor"));
    ({ MSG_CADASTRO_JA_TEM_FOTO, ACAO_FOTO_CADASTRO_CAMPO } = await import("@/lib/execucao/foto-cadastro-campo"));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Empresa Exemplo", cnpj: "12.345.678/0001-90", email: "e@exemplo.test" },
      { id: "e2", nome: "Outra Exemplo", cnpj: "98.765.432/0001-10", email: "o@exemplo.test" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Escritório Exemplo", email: "adm@exemplo.test", senha: "x" },
      { id: "uT", empresaId: "e1", nome: "Técnico Exemplo", email: "tecnico@exemplo.test", senha: "x", role: "TECNICO" },
    ] });
    await prisma.tecnico.createMany({ data: [
      { id: "t1", empresaId: "e1", nome: "Técnico Exemplo", cpf: "1", telefone: "1", email: "tecnico@exemplo.test" },
      { id: "t2", empresaId: "e1", nome: "Colega Exemplo", cpf: "2", telefone: "2", email: "colega@exemplo.test" },
    ] });
    await prisma.configuracao.create({ data: { empresaId: "e1", appCadastrarEquipamento: true } });
    await prisma.cliente.createMany({ data: [{ id: "c1", empresaId: "e1", nome: "Cliente Exemplo", cpfCnpj: "1" }, { id: "cE2", empresaId: "e2", nome: "Cliente Outro", cpfCnpj: "9" }] });
    await prisma.unidade.createMany({ data: [{ id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" }, { id: "unE2", empresaId: "e2", clienteId: "cE2", nome: "Sede" }] });
    await prisma.tipoEquipamentoCustom.create({ data: { id: "te1", empresaId: "e1", nome: "Split Hi-Wall", chaveEnum: "AR_CONDICIONADO_SPLIT" } });
    await prisma.checklistTipoItem.create({ data: { id: "it1", empresaId: "e1", tipoEquipamentoId: "te1", texto: "Pressão de sucção" } });
    const eq = (id: string, extra: Record<string, unknown> = {}) => ({ id, empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "Marca Fria", modelo: "MF-12", ...extra });
    await prisma.equipamento.createMany({ data: [
      eq("eqA", { localizacao: "Sala 1", fotos: [PNG], fluido: "R-410A", tensao: "220 V", anoFabricacao: "2017" }),
      eq("eqB", { localizacao: "Sala 2" }),
      eq("eqFora", { localizacao: "Sala 9", fotos: [PNG] }),
      { id: "eqE2", empresaId: "e2", unidadeId: "unE2", tipo: "AR_CONDICIONADO_SPLIT", marca: "Outra", modelo: "X", fotos: [PNG] },
    ] });
    await prisma.ordemServico.createMany({ data: [
      { id: "osA", empresaId: "e1", numero: "OS-0001", clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "Preventiva" },
      { id: "osV", empresaId: "e1", numero: "OS-0000", clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "Visitas anteriores" },
    ] });
    // a visita de agora (a1) e as anteriores: 4 concluídas (a ficha mostra 3) e uma cancelada (não conta)
    await prisma.atividadeOs.create({ data: { id: "a1", empresaId: "e1", ordemServicoId: "osA", titulo: "Preventiva mensal", tecnicoId: "t1", status: "EM_ANDAMENTO" } });
    for (let n = 1; n <= 4; n++) {
      await prisma.atividadeOs.create({ data: { id: `v${n}`, empresaId: "e1", ordemServicoId: "osV", titulo: `Visita ${n}`, tecnicoId: "t2", status: "CONCLUIDA", concluidaEm: new Date(`2026-0${n}-10T13:00:00.000Z`) } });
    }
    await prisma.atividadeOs.create({ data: { id: "vC", empresaId: "e1", ordemServicoId: "osV", titulo: "Cancelada", tecnicoId: "t2", status: "CANCELADA", dataAgendada: new Date("2026-06-01T13:00:00.000Z") } });
    // a outra OS do colega (eqFora): fora do escopo do técnico
    await prisma.atividadeOs.create({ data: { id: "aColega", empresaId: "e1", ordemServicoId: "osV", titulo: "Do colega", tecnicoId: "t2", status: "AGENDADA" } });
    await prisma.atividadeEquipamento.createMany({ data: [
      ...["eqA", "eqB", "eqE2"].map((equipamentoId) => ({ atividadeId: "a1", equipamentoId })), // eqE2: vínculo FORJADO (o banco não impede)
      ...["v1", "v2", "v3", "v4", "vC"].map((atividadeId) => ({ atividadeId, equipamentoId: "eqA" })),
      { atividadeId: "aColega", equipamentoId: "eqFora" },
    ] });
    // medições: a última de outra visita vale; a da visita de agora e a da cancelada não
    const med = (atividadeId: string, valor: number, quando: string) => ({ empresaId: "e1", atividadeId, equipamentoId: "eqA", itemId: "it1", textoItem: "Pressão de sucção", valor, unidade: "psi", respondidoEm: new Date(quando) });
    await prisma.checklistResposta.createMany({ data: [med("v1", 120, "2026-01-10T13:00:00.000Z"), med("v4", 132.5, "2026-04-10T13:00:00.000Z"), med("a1", 999, "2026-12-01T13:00:00.000Z"), med("vC", 777, "2026-06-01T13:00:00.000Z")] });
    // peças: a de outra visita (cobrada à parte, com valor); a de agora, a tirada e a da cancelada não contam
    const mat = (atividadeId: string, descricao: string, extra: Record<string, unknown> = {}) => ({ id: `m-${atividadeId}-${descricao.length}`, empresaId: "e1", ordemServicoId: "osV", atividadeId, equipamentoId: "eqA", descricao, quantidade: 1, clientId: randomUUID(), ...extra });
    await prisma.atividadeMaterial.createMany({ data: [
      mat("v4", "Capacitor 35 uF"), mat("a1", "Da visita de agora"), mat("v3", "Tirada", { removidoEm: new Date() }), mat("vC", "Da cancelada"),
    ] });
    await prisma.osItemOrcamento.create({ data: { ordemServicoId: "osV", descricao: "Capacitor 35 uF", quantidade: 1, valorUnitario: 85, valorTotal: 85, materialCampoId: "m-v4-15" } });
    // PMOC publicado e vigente, e as pendências (aberta, resolvida, não conformidade do plano)
    await prisma.pmoc.create({ data: { id: "p1", empresaId: "e1", clienteId: "c1", unidadeId: "un1", nome: "Plano exemplo", status: "PUBLICADO", dataInicio: new Date("2026-01-01"), dataExpiracao: new Date("2030-12-31") } });
    await prisma.pmocEquipamento.create({ data: { pmocId: "p1", equipamentoId: "eqA" } });
    await prisma.pmocOcorrencia.createMany({ data: [
      { id: "oc1", empresaId: "e1", equipamentoId: "eqA", tipo: "PARADO", data: new Date("2026-11-20"), descricao: "Compressor não parte", gravidade: "ALTA" },
      { id: "oc2", empresaId: "e1", equipamentoId: "eqA", tipo: "ATENCAO", data: new Date("2026-10-20"), descricao: "Já resolvida", gravidade: "MEDIA", situacao: "RESOLVIDA" },
      { id: "oc3", empresaId: "e1", equipamentoId: "eqA", pmocId: "p1", data: new Date("2026-11-01"), descricao: "Filtro fora do padrão", gravidade: "MEDIA" },
      { id: "oc4", empresaId: "e2", equipamentoId: "eqE2", tipo: "PARADO", data: new Date("2026-11-20"), descricao: "Da outra empresa", gravidade: "ALTA" },
    ] });
    comoTecnico();
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("a ficha de cada equipamento: capa, dados técnicos, PMOC, pendências abertas, 3 atendimentos, medição e peças", async () => {
    const f = await fichasParaRetrato("e1", "a1", ["eqA", "eqB", "eqE2"], { esconderValores: true }, QUEM);
    expect(Object.keys(f).sort()).toEqual(["eqA", "eqB"]); // a outra empresa nunca entra (mesmo vinculada à força)
    const a = f.eqA;
    expect(a.foto).toMatch(/^\/api\/tecnico\/equipamentos\/eqA\/foto\?i=0&v=[0-9a-f]{12}$/);
    expect(f.eqB.foto).toBeNull();
    expect(a.tecnicos).toMatchObject({ fluido: "R-410A", tensao: "220 V", anoFabricacao: "2017", potencia: null });
    expect(a.historico).toBe(true);
    expect(a.pmoc).toMatchObject({ nome: "Plano exemplo" });
    expect(a.pendencias.map((p) => p.id).sort()).toEqual(["oc1", "oc3"]);
    expect(a.atendimentos.map((h) => h.chave)).toEqual(["at-v4", "at-v3", "at-v2"]);
    expect(a.atendimentos[0]).toMatchObject({ osNumero: "OS-0000", medicoes: [{ texto: "Pressão de sucção", valor: 132.5, unidade: "psi" }] });
    expect(a.medicoes).toEqual([expect.objectContaining({ itemId: "it1", valor: 132.5, unidade: "psi" })]);
    expect(a.pecas.map((p) => p.descricao)).toEqual(["Capacitor 35 uF"]);
    expect(a.pecas[0]).not.toHaveProperty("valor"); // padrão de fábrica: valores escondidos — nem sai do servidor
    const comValor = await fichasParaRetrato("e1", "a1", ["eqA"], { esconderValores: false }, QUEM);
    expect(comValor.eqA.pecas[0].valor).toBe(85);
  });

  it("RBAC e módulos: sem 'Equipamentos › Visualizar' (ou o módulo desligado), só o cadastro", async () => {
    const semEquip = montarPermissoes({ ordens: ["visualizar", "editar"] });
    const f = await fichasParaRetrato("e1", "a1", ["eqA"], { esconderValores: false }, { permissoes: semEquip, role: "TECNICO" });
    expect(f.eqA).toMatchObject({ historico: false, pmoc: null, pendencias: [], atendimentos: [], medicoes: [], pecas: [] });
    expect(f.eqA.tecnicos.fluido).toBe("R-410A");
    await prisma.empresaModulo.create({ data: { empresaId: "e1", modulo: "equipamentos", ativo: false } }); esquecerModulos();
    try {
      expect((await fichasParaRetrato("e1", "a1", ["eqA"], { esconderValores: true }, QUEM)).eqA.historico).toBe(false);
    } finally {
      await prisma.empresaModulo.deleteMany({ where: { empresaId: "e1", modulo: "equipamentos" } }); esquecerModulos();
    }
  });

  it("Ocorrências desligada: só a não conformidade do PMOC; PMOC desligado: sem selo e sem a não conformidade", async () => {
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { ocorrenciasLigadas: false } });
    try {
      expect((await fichasParaRetrato("e1", "a1", ["eqA"], { esconderValores: true }, QUEM)).eqA.pendencias.map((p) => p.id)).toEqual(["oc3"]);
    } finally {
      await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { ocorrenciasLigadas: true } });
    }
    await prisma.empresaModulo.create({ data: { empresaId: "e1", modulo: "pmoc", ativo: false } }); esquecerModulos();
    try {
      const f = await fichasParaRetrato("e1", "a1", ["eqA"], { esconderValores: true }, QUEM);
      expect(f.eqA.pmoc).toBeNull();
      expect(f.eqA.pendencias.map((p) => p.id)).toEqual(["oc1"]);
    } finally {
      await prisma.empresaModulo.deleteMany({ where: { empresaId: "e1", modulo: "pmoc" } }); esquecerModulos();
    }
  });

  it("o retrato da OS (a rota do app) leva as fichas", async () => {
    comoTecnico();
    const r = await chamar("tecnico/atividades/[atividadeId]", "GET", { atividadeId: "a1" });
    expect(r.status).toBe(200);
    expect(r.json.fichas.eqA.atendimentos).toHaveLength(3);
    expect(r.json.fichas.eqA.pecas[0]).not.toHaveProperty("valor");
  });

  it("nenhum valor de dinheiro da OS sai na visita, na agenda nem no dia, seja qual for a permissão do login do app", async () => {
    const V = /6543[.,]21/;
    const v = 6543.21;
    await prisma.produto.create({ data: { id: "pV", empresaId: "e1", nome: "Compressor", valorPadrao: v, custoInformado: v } });
    await prisma.osItemOrcamento.create({ data: { id: "iV", ordemServicoId: "osA", descricao: "Compressor", quantidade: 1, valorUnitario: v, valorTotal: v } });
    await prisma.orcamento.create({ data: { id: "orV", empresaId: "e1", codigo: "ORC-9", tokenPublico: "tok-orc-9", nome: "Troca", clienteId: "c1", criadoPorId: "uA", tipo: "PROPOSTA_CONTRATO", status: "APROVADO", totalGeral: v, valorMensal: v } });
    await prisma.orcamentoOs.create({ data: { orcamentoId: "orV", ordemServicoId: "osA" } });
    await prisma.pedidoCompraInterno.create({ data: { id: "pcV", empresaId: "e1", numero: "PC-9", solicitanteId: "uA", ordemServicoId: "osA", itens: { create: { descricao: "Compressor", quantidade: 1, unidade: "un", valorEstimado: v } } } });
    await prisma.atividadeOs.update({ where: { id: "a1" }, data: { dataAgendada: new Date() } });
    try {
      for (const permissoes of [PRESETS.TECNICO, PRESET_PARCEIRO, permissoesTotais()]) {
        comoTecnico(permissoes);
        const visita = await chamar("tecnico/atividades/[atividadeId]", "GET", { atividadeId: "a1" });
        expect(visita.status).toBe(200);
        expect(visita.json.execucao.equipamentos.length).toBeGreaterThan(0);
        expect(JSON.stringify(visita.json)).not.toMatch(V);
        for (const rota of ["tecnico/agenda", "tecnico/meu-dia"]) {
          const r = await chamar(rota, "GET", {});
          expect([rota, r.status]).toEqual([rota, 200]);
          expect(JSON.stringify(r.json), rota).not.toMatch(V);
        }
      }
    } finally { comoTecnico(); }
  });

  it("a foto pela rota do app: equipamento de atividade dele; de outra empresa ou fora do escopo, 404", async () => {
    comoTecnico();
    const ok = await chamar("tecnico/equipamentos/[id]/foto", "GET", { id: "eqA" }, undefined, "?i=0");
    expect(ok.status).toBe(200);
    expect(ok.tipo).toBe("image/png");
    expect((await chamar("tecnico/equipamentos/[id]/foto", "GET", { id: "eqE2" }, undefined, "?i=0")).status).toBe(404);
    expect((await chamar("tecnico/equipamentos/[id]/foto", "GET", { id: "eqFora" }, undefined, "?i=0")).status).toBe(404);
    expect((await chamar("tecnico/equipamentos/[id]/foto", "GET", { id: "eqB" }, undefined, "?i=0")).status).toBe(404); // sem foto
    // sem "OS › Visualizar": nem a porta
    comoTecnico(montarPermissoes({ equipamentos: ["visualizar"] }));
    expect((await chamar("tecnico/equipamentos/[id]/foto", "GET", { id: "eqA" }, undefined, "?i=0")).status).toBe(403);
    comoTecnico();
  });

  it("'Adicionar foto': só no cadastro sem foto; histórico da OS; com foto, recusa e não troca; outra empresa, recusa", async () => {
    comoTecnico();
    const [r] = await sync([fotoCadastro("eqB")]);
    expect(r.erro).toBeUndefined();
    expect(r).toMatchObject({ ok: true, dados: { equipamentoId: "eqB", gravada: true } });
    const eqB = await prisma.equipamento.findUnique({ where: { id: "eqB" }, select: { fotos: true } });
    expect(eqB.fotos).toHaveLength(1);
    expect(await prisma.osHistorico.count({ where: { ordemServicoId: "osA", acao: ACAO_FOTO_CADASTRO_CAMPO, usuarioId: "uT" } })).toBe(1);
    // já tem foto (a que o técnico acabou de pôr, ou a do escritório): nada troca
    const [de_novo] = await sync([fotoCadastro("eqB")]);
    expect(de_novo).toMatchObject({ ok: false, status: 409, erro: MSG_CADASTRO_JA_TEM_FOTO });
    expect((await prisma.equipamento.findUnique({ where: { id: "eqB" }, select: { fotos: true } })).fotos).toEqual(eqB.fotos);
    const [outra] = await sync([fotoCadastro("eqE2")]);
    expect(outra.ok).toBe(false);
    expect((await prisma.equipamento.findUnique({ where: { id: "eqE2" }, select: { fotos: true } })).fotos).toEqual([PNG]);
    // não é imagem: recusa
    await prisma.equipamento.update({ where: { id: "eqB" }, data: { fotos: [] } });
    const [falsa] = await sync([fotoCadastro("eqB", `data:image/png;base64,${Buffer.from("<html>nao</html>").toString("base64")}`)]);
    expect(falsa).toMatchObject({ ok: false, status: 400 });
    expect((await prisma.equipamento.findUnique({ where: { id: "eqB" }, select: { fotos: true } })).fotos).toEqual([]);
  });

  it("'Permitir cadastrar equipamento em campo' desligado: recusa", async () => {
    comoTecnico();
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { appCadastrarEquipamento: false } });
    try {
      const [r] = await sync([fotoCadastro("eqB")]);
      expect(r).toMatchObject({ ok: false, status: 403 });
      expect((await prisma.equipamento.findUnique({ where: { id: "eqB" }, select: { fotos: true } })).fotos).toEqual([]);
    } finally {
      await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { appCadastrarEquipamento: true } });
    }
  });
});
