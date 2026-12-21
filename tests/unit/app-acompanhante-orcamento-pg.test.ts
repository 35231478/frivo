/**
 * Item 4 (2ª rodada do app) — ACOMPANHANTE E ORÇAMENTO AUTOMÁTICOS NO CONCLUIR, no PostgreSQL real (rotas de verdade,
 * dados fictícios de duas empresas):
 *  - escritório: o tipo de OS novo nasce com o padrão de fábrica (Sugerido; orçamento pela situação ligado); a escolha
 *    vale; valor estranho recusa;
 *  - o RETRATO da atividade leva a sugestão (sem chamada nova no Concluir): a última atividade concluída NA MESMA
 *    unidade com o nome preenchido; sem ela, o contato do cliente (o operacional antes do principal); outra unidade e
 *    outra empresa não entram; a privacidade do App do colaborador vale; o gravado na atividade vem como "atual";
 *  - a FILA: o "concluir" com o acompanhante grava nas colunas de sempre; sem ele, nada é gravado; tipo "Não usa" não
 *    grava; o reenvio na atividade já concluída não regrava;
 *  - o retrato diz se o tipo quer o orçamento pela situação.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/frivo" npx vitest run tests/unit/app-acompanhante-orcamento-pg --maxWorkers=1
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_item4_acomp_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/push/eventos", async (orig) => ({ ...(await orig<typeof import("@/lib/push/eventos")>()), agendarPush: () => {} }));

const comoTecnico = () => { sessao.atual = { user: { id: "uT", name: "João", email: "joao@clima.com", empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "t1" } }; };
const comoGestor = () => { sessao.atual = { user: { id: "uG", name: "Ana", email: "ana@clima.com", empresaId: "e1", role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } }; };
async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const op = (tipo: string, atividadeId: string, extra: Record<string, unknown> = {}) => ({ id: randomUUID(), tipo, atividadeId, em: new Date().toISOString(), ...extra });
const sync = async (operacoes: unknown[]) => (await chamar("tecnico/sync", "POST", {}, { operacoes, agora: new Date().toISOString() })).json.resultados as any[];
const retrato = async (atividadeId: string) => (await chamar("tecnico/atividades/[atividadeId]", "GET", { atividadeId })).json;
const DIA = 86_400_000;

describe.skipIf(!URL_PG)("Item 4: acompanhante e orçamento automáticos no Concluir (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  /** Uma atividade (OS nova) na unidade dada; aberta (do João) ou concluída há `diasAtras` com o acompanhante */
  async function atividade(o: { unidadeId: string | null; empresaId?: string; tipoOsId?: string | null; concluida?: { diasAtras: number; nome: string | null; funcao?: string | null; semData?: boolean }; acompanhante?: string }) {
    const k = ++n; const empresaId = o.empresaId ?? "e1";
    const osId = `os${k}`; const id = `a${k}`;
    await prisma.ordemServico.create({ data: { id: osId, empresaId, numero: `OS-${k}`, clienteId: empresaId === "e1" ? "c1" : "cE2", unidadeId: o.unidadeId, criadoPorId: empresaId === "e1" ? "uG" : "uX", descricao: "Preventiva" } });
    const c = o.concluida;
    await prisma.atividadeOs.create({ data: {
      id, empresaId, ordemServicoId: osId, titulo: "Preventiva", tipoOsId: o.tipoOsId ?? null, tecnicoId: empresaId === "e1" ? "t1" : null,
      dataAgendada: new Date(Date.now() - (c?.diasAtras ?? 0) * DIA), status: c ? "CONCLUIDA" : "EM_ANDAMENTO", iniciadaEm: new Date(Date.now() - 3_600_000),
      ...(c && { concluidaEm: c.semData ? null : new Date(Date.now() - c.diasAtras * DIA), acompanhanteNome: c.nome, acompanhanteFuncao: c.funcao ?? null }),
      ...(o.acompanhante && { acompanhanteNome: o.acompanhante, acompanhanteFuncao: "Gerente" }),
    } });
    return { id, osId };
  }
  const colunas = async (id: string) => prisma.atividadeOs.findUnique({ where: { id }, select: { acompanhanteNome: true, acompanhanteFuncao: true, status: true } });
  const privacidade = (dados: boolean, contatos: boolean) => prisma.configuracao.update({ where: { empresaId: "e1" }, data: { appExibirDadosCliente: dados, appExibirContatosCliente: contatos } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["tecnico/sync", "tecnico/atividades/[atividadeId]", "cadastros/[entidade]", "cadastros/[entidade]/[id]"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Exemplo (fictícia)", cnpj: "12.345.678/0001-90", email: "e@x.exemplo" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "o@x.exemplo" },
    ] });
    await prisma.configuracao.createMany({ data: [{ empresaId: "e1", appOsSimultaneas: "LIVRE" }, { empresaId: "e2", appOsSimultaneas: "LIVRE" }] });
    await prisma.usuario.createMany({ data: [
      { id: "uT", empresaId: "e1", nome: "João Técnico", email: "joao@clima.com", senha: "x", role: "TECNICO" },
      { id: "uG", empresaId: "e1", nome: "Ana", email: "ana@clima.com", senha: "x", role: "OPERADOR" },
      { id: "uX", empresaId: "e2", nome: "Bia", email: "bia@outra.com", senha: "x", role: "OPERADOR" },
    ] });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "João Técnico", cpf: "1", telefone: "1", email: "joao@clima.com" } });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Mercado Exemplo", cpfCnpj: "1", contato: "Recepção" },
      { id: "cE2", empresaId: "e2", nome: "Da outra", cpfCnpj: "2" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" }, { id: "un2", empresaId: "e1", clienteId: "c1", nome: "Filial" },
      { id: "un3", empresaId: "e1", clienteId: "c1", nome: "Depósito" }, { id: "unE2", empresaId: "e2", clienteId: "cE2", nome: "Sede" },
    ] });
    await prisma.contatoCliente.createMany({ data: [
      { id: "kFin", empresaId: "e1", clienteId: "c1", nome: "Bia Financeiro", cargo: "Financeiro", tipo: "FINANCEIRO", principal: true },
      { id: "kOp", empresaId: "e1", clienteId: "c1", nome: "Seu Jorge", cargo: "Manutenção", tipo: "OPERACIONAL" },
      { id: "kInativo", empresaId: "e1", clienteId: "c1", nome: "Saiu da empresa", cargo: "Zelador", tipo: "OPERACIONAL", ativo: false },
    ] });
    // (sem exigir equipamento: a conclusão aqui é só o caminho do acompanhante)
    await prisma.tipoOs.createMany({ data: [
      { id: "tSug", empresaId: "e1", nome: "Visita técnica", exigeEquipamento: false },
      { id: "tBranco", empresaId: "e1", nome: "Corretiva", exigeEquipamento: false, acompanhanteAoConcluir: "EM_BRANCO" },
      { id: "tNao", empresaId: "e1", nome: "PMOC", exigeEquipamento: false, acompanhanteAoConcluir: "NAO_USA", orcamentoPelaSituacao: false },
    ] });
    // Histórico da Matriz (un1): a mais nova concluída sem nome; antes, a da Maria; a mais velha, outra pessoa
    await atividade({ unidadeId: "un1", concluida: { diasAtras: 2, nome: null } });
    await atividade({ unidadeId: "un1", concluida: { diasAtras: 7, nome: "Maria Souza", funcao: "Zeladora" } });
    await atividade({ unidadeId: "un1", concluida: { diasAtras: 30, nome: "Antigo Zelador" } });
    // A concluída antes da coluna concluida_em existir (sem a data): vai pelo dia agendado, depois das outras
    await atividade({ unidadeId: "un1", concluida: { diasAtras: 1, nome: "Sem data", semData: true } });
    // Outra unidade do mesmo cliente, mais nova: não entra na Matriz
    await atividade({ unidadeId: "un2", concluida: { diasAtras: 1, nome: "Pessoa da Filial", funcao: "Gerente" } });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  describe("o tipo de OS (escritório)", () => {
    const tiposOs = (metodo: string, corpo?: unknown, id?: string) => id
      ? chamar("cadastros/[entidade]/[id]", metodo, { entidade: "tipos-os", id }, corpo)
      : chamar("cadastros/[entidade]", metodo, { entidade: "tipos-os" }, corpo);
    it("tipo novo nasce com o padrão de fábrica (Sugerido, orçamento pela situação ligado); a escolha vale; valor estranho recusa", async () => {
      comoGestor();
      const novo = await tiposOs("POST", { nome: "Instalação" });
      expect(novo.status).toBe(201);
      const ler = async () => prisma.tipoOs.findUnique({ where: { id: novo.json.id }, select: { acompanhanteAoConcluir: true, orcamentoPelaSituacao: true } });
      expect(await ler()).toEqual({ acompanhanteAoConcluir: "SUGERIDO", orcamentoPelaSituacao: true });
      expect((await tiposOs("PUT", { nome: "Instalação", acompanhanteAoConcluir: "NAO_USA", orcamentoPelaSituacao: "false" }, novo.json.id)).status).toBe(200);
      expect(await ler()).toEqual({ acompanhanteAoConcluir: "NAO_USA", orcamentoPelaSituacao: false });
      expect((await tiposOs("PUT", { nome: "Instalação", acompanhanteAoConcluir: "" }, novo.json.id)).status).toBe(200);
      expect((await ler()).acompanhanteAoConcluir).toBe("SUGERIDO");
      expect((await tiposOs("POST", { nome: "Outro", acompanhanteAoConcluir: "SEMPRE" })).status).toBe(400);
      await prisma.tipoOs.delete({ where: { id: novo.json.id } });
    });
  });

  describe("o retrato da atividade leva a sugestão (vale sem sinal)", () => {
    it("Matriz: quem acompanhou a última visita concluída com nome, na mesma unidade (outra unidade e a sem nome não entram)", async () => {
      comoTecnico();
      const a = await atividade({ unidadeId: "un1", tipoOsId: "tSug" });
      const r = await retrato(a.id);
      expect(r.execucao.acompanhante).toMatchObject({ modo: "SUGERIDO", atual: null, sugestao: { nome: "Maria Souza", funcao: "Zeladora", origem: "ULTIMA_VISITA" } });
      expect(new Date(r.execucao.acompanhante.sugestao.em).getTime()).toBeLessThan(Date.now() - 6 * DIA);
      // OS sem tipo: o padrão de fábrica (Sugerido; orçamento pela situação ligado)
      const semTipo = await atividade({ unidadeId: "un1" });
      const r2 = await retrato(semTipo.id);
      expect(r2.execucao.acompanhante.sugestao.nome).toBe("Maria Souza");
      expect(r2.execucao.orcamento).toMatchObject({ precisa: false, aoConcluir: false, pelaSituacao: true });
    });

    it("unidade sem histórico: o contato do cliente (o operacional antes do principal; o inativo não)", async () => {
      comoTecnico();
      const a = await atividade({ unidadeId: "un3", tipoOsId: "tSug" });
      expect((await retrato(a.id)).execucao.acompanhante.sugestao).toEqual({ nome: "Seu Jorge", funcao: "Manutenção", origem: "CONTATO" });
    });

    // App de campo, item 2 (19/12): a sugestão usa só o NOME e o cargo dos contatos (sem telefone nem e-mail), então não
    // depende mais da antiga "Exibir contatos do cliente" (que ficou sempre desligada)
    it("privacidade: a sugestão pelos contatos traz só nome e função; sem 'Exibir dados do cliente', nenhuma", async () => {
      comoTecnico();
      const deposito = await atividade({ unidadeId: "un3", tipoOsId: "tSug" });
      const matriz = await atividade({ unidadeId: "un1", tipoOsId: "tSug" });
      await privacidade(true, false);
      const pelosContatos = (await retrato(deposito.id)).execucao.acompanhante.sugestao;
      expect(pelosContatos?.nome).toBeTruthy();
      expect(Object.keys(pelosContatos).sort()).toEqual(expect.not.arrayContaining(["telefone", "email", "whatsapp", "celular"]));
      expect((await retrato(matriz.id)).execucao.acompanhante.sugestao.nome).toBe("Maria Souza");
      await privacidade(false, true);
      expect((await retrato(matriz.id)).execucao.acompanhante.sugestao).toBeNull();
      await privacidade(true, true);
    });

    it("o que a atividade já tem gravado vem como atual (sem sugestão); Em branco e Não usa: sem sugestão; o tipo diz o orçamento", async () => {
      comoTecnico();
      const gravada = await atividade({ unidadeId: "un1", tipoOsId: "tSug", acompanhante: "Carlos" });
      expect((await retrato(gravada.id)).execucao.acompanhante).toEqual({ modo: "SUGERIDO", atual: { nome: "Carlos", funcao: "Gerente" }, sugestao: null });
      const branco = await atividade({ unidadeId: "un1", tipoOsId: "tBranco" });
      expect((await retrato(branco.id)).execucao.acompanhante).toEqual({ modo: "EM_BRANCO", atual: null, sugestao: null });
      const nao = await atividade({ unidadeId: "un1", tipoOsId: "tNao" });
      const r = await retrato(nao.id);
      expect(r.execucao.acompanhante).toEqual({ modo: "NAO_USA", atual: null, sugestao: null });
      expect(r.execucao.orcamento.pelaSituacao).toBe(false);
    });

    it("OS sem unidade: as do mesmo cliente também sem unidade; outra empresa nunca entra", async () => {
      comoTecnico();
      await atividade({ unidadeId: "unE2", empresaId: "e2", concluida: { diasAtras: 1, nome: "Da outra empresa" } });
      await atividade({ unidadeId: null, concluida: { diasAtras: 3, nome: "Sem unidade", funcao: "Porteiro" } });
      const a = await atividade({ unidadeId: null, tipoOsId: "tSug" });
      expect((await retrato(a.id)).execucao.acompanhante.sugestao).toMatchObject({ nome: "Sem unidade", funcao: "Porteiro", origem: "ULTIMA_VISITA" });
    });
  });

  describe("a fila: só o confirmado ou digitado é gravado", () => {
    it("o concluir com o acompanhante grava nas colunas de sempre (as do relatório e da aba Relatórios)", async () => {
      comoTecnico();
      const a = await atividade({ unidadeId: "un1", tipoOsId: "tSug" });
      const [r] = await sync([op("concluir", a.id, { dados: { resumo: "Feito.", acompanhante: { nome: " Maria Souza ", funcao: "Zeladora" } } })]);
      expect(r.ok).toBe(true);
      expect(await colunas(a.id)).toEqual({ acompanhanteNome: "Maria Souza", acompanhanteFuncao: "Zeladora", status: "CONCLUIDA" });
      // Agora ela é a "última visita" da Matriz
      const proxima = await atividade({ unidadeId: "un1", tipoOsId: "tSug" });
      expect((await retrato(proxima.id)).execucao.acompanhante.sugestao).toMatchObject({ nome: "Maria Souza", origem: "ULTIMA_VISITA" });
    });

    it("sem o toque (concluir sem acompanhante): nada é gravado, nem a sugestão", async () => {
      comoTecnico();
      const a = await atividade({ unidadeId: "un1", tipoOsId: "tSug" });
      expect((await sync([op("concluir", a.id, { dados: { resumo: "Feito." } })]))[0].ok).toBe(true);
      expect(await colunas(a.id)).toEqual({ acompanhanteNome: null, acompanhanteFuncao: null, status: "CONCLUIDA" });
    });

    it("tipo 'Não usa': conclui sem gravar; o reenvio na atividade já concluída não regrava o que o escritório corrigiu", async () => {
      comoTecnico();
      const nao = await atividade({ unidadeId: "un1", tipoOsId: "tNao" });
      expect((await sync([op("concluir", nao.id, { dados: { acompanhante: { nome: "Fulano" } } })]))[0].ok).toBe(true);
      expect(await colunas(nao.id)).toEqual({ acompanhanteNome: null, acompanhanteFuncao: null, status: "CONCLUIDA" });
      const a = await atividade({ unidadeId: "un1", tipoOsId: "tSug" });
      const concluir = op("concluir", a.id, { dados: { acompanhante: { nome: "Maria Souza", funcao: null } } });
      await sync([concluir]);
      await prisma.atividadeOs.update({ where: { id: a.id }, data: { acompanhanteNome: "Maria Souza Lima", acompanhanteFuncao: "Zeladora" } });
      expect((await sync([{ ...concluir, id: randomUUID() }]))[0].ok).toBe(true);
      expect(await colunas(a.id)).toEqual({ acompanhanteNome: "Maria Souza Lima", acompanhanteFuncao: "Zeladora", status: "CONCLUIDA" });
    });

    it("nome vazio não passa na fila (a operação é recusada como inválida)", async () => {
      comoTecnico();
      const a = await atividade({ unidadeId: "un1", tipoOsId: "tSug" });
      const [r] = await sync([op("concluir", a.id, { dados: { acompanhante: { nome: "   " } } })]);
      expect(r.ok).toBe(false);
      expect((await colunas(a.id)).status).toBe("EM_ANDAMENTO");
    });
  });
});
