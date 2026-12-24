/**
 * Configurações › Orçamentos e propostas valem em TODO caminho (PostgreSQL real, dados fictícios):
 *  - o orçamento gerado da ocorrência do PMOC e o do lead do site nascem com a validade, as garantias, o não incluso, as
 *    normas, a cobrança dos materiais, o responsável técnico e o ISS da empresa; sem configuração, com os de fábrica;
 *  - campo de número vazio é erro no campo (nada muda); dentro da faixa grava; ausente fica como está; ISS acima de 5% passa;
 *  - lembretes: o máximo soma os quatro tipos; gasto, nada mais sai; maior, volta a sair.
 *   PG_TESTE_URL=... npx vitest run tests/unit/config-orcamento-todo-caminho-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { diaCivilDeChave, chaveHojeBR } from "@/lib/fuso";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_cfg_orc_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
// Nenhum e-mail de verdade: o canal é falso e guarda o que sairia
const canal = vi.hoisted(() => ({ lembretes: [] as [string, string][] }));
vi.mock("@/lib/email", async (orig) => ({
  ...(await orig<object>()), enviarEmailInterno: vi.fn(async () => ({ ok: true })),
  enviarLembreteOrcamento: vi.fn(async (id: string, tipo: string) => { canal.lembretes.push([id, tipo]); return { ok: true, para: "cliente@exemplo.ficticio" }; }),
}));
vi.setConfig({ testTimeout: 60_000 });

const emDias = (n: number) => new Date(diaCivilDeChave(chaveHojeBR())!.getTime() + n * 86_400_000).toISOString().slice(0, 10);
const haDias = (n: number) => new Date(Date.now() - n * 86_400_000);

describe.skipIf(!URL_PG)("padrões do orçamento em todo caminho (PostgreSQL real)", () => {
  let prisma: any;
  const salvar = async (corpo: object) => {
    const { PUT } = await import("@/app/api/configuracoes/route");
    const r = await PUT(new NextRequest("http://localhost/api/configuracoes", { method: "PUT", body: JSON.stringify(corpo) }));
    return { status: r.status, json: await r.json() };
  };
  const daOcorrencia = async (id: string) => {
    await prisma.pmocOcorrencia.create({ data: { id, pmocId: "p1", empresaId: "e1", descricao: "Compressor com ruído", gravidade: "MEDIA", data: new Date() } });
    const { gerarOrcamentoDaOcorrencia } = await import("@/lib/pmoc-ocorrencias-gerar-server");
    const r = await gerarOrcamentoDaOcorrencia("p1", id, { empresaId: "e1", usuarioId: "uA" });
    return prisma.orcamento.findUnique({ where: { id: r.id } });
  };
  const doLead = async (email: string) => {
    const { criarLeadDoSite } = await import("@/lib/leads/criar-lead-site");
    const r = await criarLeadDoSite({
      nome: "Maria Fictícia", whatsapp: "(62) 90000-0001", email, cidade: "Goiânia", tipoUso: "Residencial",
      ambientes: [{ nome: "Sala", areaM2: 20, btuCalculado: 13860, btuRecomendado: 18000, tipoEquipamento: "Split", justificativa: "" }],
      preOrcamento: { totalMin: 3000, totalMax: 4000 },
    });
    if (!r.ok) throw new Error(r.erro);
    return prisma.orcamento.findUnique({ where: { id: r.orcamentoId } });
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.TERMOFRIO_EMPRESA_ID = "e1";
    process.env.CRON_SECRET = "segredo-de-teste-0123456789";
    delete process.env.TERMOFRIO_EMAIL_NOTIFICACAO;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Gelo Norte (fictícia)", cnpj: "12345678000190", email: "e@exemplo.ficticio" } });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@exemplo.ficticio", senha: "x", role: "ADMIN" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Clínica (fictícia)", cpfCnpj: "11222333000181" } });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Sede" } });
    await prisma.pmoc.create({ data: { id: "p1", empresaId: "e1", clienteId: "c1", unidadeId: "un1", nome: "Plano 1", dataInicio: haDias(30), dataExpiracao: haDias(-300) } });
    sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@exemplo.ficticio", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
  }, 240_000);
  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("sem configuração: os de fábrica, sem ISS", async () => {
    for (const o of [await daOcorrencia("oc1"), await doLead("a@exemplo.ficticio")]) {
      expect(o).toMatchObject({ garantiaServico: "90 dias", garantiaPecas: "Conforme garantia do fabricante", naoIncluso: null, normas: [], cobrancaMateriais: "INCLUSO", mostrarMateriais: true, responsavelTecnicoId: null });
      expect(o.validadeEm.toISOString().slice(0, 10)).toBe(emDias(10));
      expect([Number(o.issAliquota), Number(o.valorIss)]).toEqual([0, 0]);
    }
  });

  it("com a configuração da empresa: a mesma nos dois caminhos, e o ISS entra no total do lead", async () => {
    await prisma.tecnico.create({ data: { id: "rt1", empresaId: "e1", nome: "Rui RT", cpf: "11122233344", telefone: "62900000002", tipo: "RESPONSAVEL_TECNICO" } });
    await prisma.empresa.update({ where: { id: "e1" }, data: { responsavelTecnicoId: "rt1" } });
    expect((await salvar({
      orcamentoValidadeDias: "15", orcamentoGarantiaServico: "120 dias", orcamentoGarantiaPecas: "", orcamentoNaoIncluso: "Obra civil", orcamentoNormas: ["PMOC"],
      orcamentoCobrancaMateriais: "A_PARTE", orcamentoMostrarMateriais: false, issAliquota: "5",
    })).status).toBe(200);
    const oc = await daOcorrencia("oc2"), lead = await doLead("b@exemplo.ficticio");
    for (const o of [oc, lead]) {
      expect(o).toMatchObject({ garantiaServico: "120 dias", garantiaPecas: null, naoIncluso: "Obra civil", normas: ["PMOC"], cobrancaMateriais: "A_PARTE", mostrarMateriais: false, responsavelTecnicoId: "rt1" });
      expect(o.validadeEm.toISOString().slice(0, 10)).toBe(emDias(15));
      expect(Number(o.issAliquota)).toBe(5);
    }
    // 900 de serviço + 5% e 3.500 de equipamento
    expect([Number(lead.totalServicos), Number(lead.valorIss), Number(lead.totalProdutos), Number(lead.totalGeral)]).toEqual([900, 45, 3500, 4445]);
  });

  it("número vazio é erro no campo e nada muda; na faixa grava; ausente fica; ISS acima de 5% passa, acima de 100% não", async () => {
    for (const campo of ["orcamentoValidadeDias", "pedidoClienteDiasAlerta", "orcamentoPendenciaDias"]) {
      expect((await salvar({ [campo]: "3" })).status).toBe(200);
      for (const ruim of ["", "  ", "0", "9999"]) {
        const r = await salvar({ [campo]: ruim, orcamentoGarantiaServico: "não pode gravar" });
        expect(r.status, `${campo}=${ruim}`).toBe(400);
        expect(r.json.campos[campo]).toBeTruthy();
      }
    }
    expect((await salvar({ issAliquota: "6" })).status).toBe(200);
    expect((await salvar({ issAliquota: "101" })).status).toBe(400);
    expect(await prisma.configuracao.findUnique({ where: { empresaId: "e1" } })).toMatchObject({ orcamentoValidadeDias: 3, pedidoClienteDiasAlerta: 3, orcamentoPendenciaDias: 3, orcamentoGarantiaServico: "120 dias" });
  });

  it("lembretes: 'aprovado sem OS' sai ligado e não sai desligado; com o máximo gasto, só volta com o máximo maior", async () => {
    const { GET } = await import("@/app/api/email/processar-lembretes/route");
    const rodar = async () => { canal.lembretes = []; const r = await GET(new NextRequest("http://localhost/x", { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } })); expect(r.status).toBe(200); return canal.lembretes; };
    await prisma.orcamento.deleteMany({});
    await prisma.orcamento.create({ data: {
      id: "oAp", empresaId: "e1", codigo: "ORC-AP", nome: "Aprovado", clienteId: "c1", criadoPorId: "uA", status: "APROVADO", tokenPublico: "tok-ap",
      assinadoEm: haDias(6), totalLembretes: 2, lembreteEnviadoEm: haDias(8),
    } });
    await prisma.emailConfig.create({ data: { empresaId: "e1", ativo: true, lembreteOrcAprovadoSemOs: false, diasAposAprovacaoSemOs: 5, maxLembretesOrcamento: 3 } });
    expect(await rodar()).toEqual([]);
    await prisma.emailConfig.update({ where: { empresaId: "e1" }, data: { lembreteOrcAprovadoSemOs: true } });
    expect(await rodar()).toEqual([["oAp", "aprovado_sem_os"]]);
    // Outro prazo depois, com o máximo gasto
    await prisma.orcamento.update({ where: { id: "oAp" }, data: { totalLembretes: 3, lembreteEnviadoEm: haDias(5) } });
    expect(await rodar()).toEqual([]);
    // Com o máximo maior, a repetição volta
    await prisma.emailConfig.update({ where: { empresaId: "e1" }, data: { maxLembretesOrcamento: 10 } });
    expect(await rodar()).toEqual([["oAp", "aprovado_sem_os"]]);
  });
});
