/**
 * VARREDURA DE PERMISSÃO — Importações (fila dos documentos de despesa) e alertas da Frivo IA. Rotas de verdade com
 * PostgreSQL: a empresa vizinha recebe "não encontrado", cada perfil faz só o que pode e a folha continua em sigilo.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { URL_PG } from "../util/modulos-pg";
import { bancoComDuasEmpresas, daEmpresa, entrar, pedir, type Perfil } from "../util/varredura-pg";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const banco = bancoComDuasEmpresas("teste_varr_imp");
const A = daEmpresa("a", "Empresa"), B = daEmpresa("b", "Empresa");
const HOJE = "2026-12-20";
const PIXEL = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const lancar = { descricao: "Conta de energia", valor: 100, vencimento: HOJE };
const SEM_FOLHA = { financeiro: { folha: false } };

const doc = (id: string, empresaId: string, mais: object = {}) => banco.prisma.documentoImportado.create({
  data: { id, empresaId, nome: `${id}.png`, tipo: "image/png", tamanho: 70, conteudo: PIXEL, sha256: id, arquivoPendente: true, situacao: "PENDENTE", ...mais },
});
const situacao = async (id: string) => (await banco.prisma.documentoImportado.findUnique({ where: { id } })).situacao;

describe.skipIf(!URL_PG)("varredura: Importações", () => {
  beforeAll(async () => {
    await banco.subir();
    const p = banco.prisma;
    await p.categoriaFinanceira.create({ data: { id: "catFolha", empresaId: A, nome: "Salários", tipo: "DESPESA" } });
    await p.categoriaFinanceira.create({ data: { id: "catEnergia", empresaId: A, nome: "Energia elétrica", tipo: "DESPESA" } });
    await p.contaPagar.create({ data: { id: "cpFolha", empresaId: A, numero: "CP-9001", fornecedor: "Colaborador", descricao: "Salário de dezembro", valorTotal: 4321, saldoRestante: 4321, categoriaId: "catFolha" } });
  }, 180_000);
  afterAll(() => banco.descer());
  beforeEach(async () => {
    await banco.prisma.documentoImportado.deleteMany({ where: { id: { startsWith: "doc" } } });
    await doc("docA", A);
    await doc("docB", B);
  });

  it("a empresa B não alcança o documento da A em nenhuma rota, e nada muda na A", async () => {
    entrar(sessao, "b", "administrador");
    const r = (rota: string, m: string, corpo?: unknown) => pedir(`contas-pagar/importacoes/[id]/${rota}`, m, { params: { id: "docA" }, corpo });
    for (const x of [await r("arquivo", "GET"), await r("anexar", "POST", { contaId: daEmpresa("b", "ContaPagar"), tipo: "DESPESA" }), await r("lancar", "POST", lancar), await r("ler", "POST")]) {
      expect(x.status).toBe(404);
      expect(x.texto).not.toMatch(/CANARIO_A|docA/);
    }
    for (const acao of ["lancar", "descartar"]) await pedir("contas-pagar/importacoes/lote", "POST", { corpo: { acao, ids: ["docA"] } });
    expect(await situacao("docA")).toBe("PENDENTE");
    // E o documento da B não vai para a conta, a categoria, o centro nem o banco da A
    expect((await pedir("contas-pagar/importacoes/[id]/anexar", "POST", { params: { id: "docB" }, corpo: { contaId: "cpFolha", tipo: "DESPESA" } })).status).toBe(404);
    expect((await pedir("contas-pagar/importacoes/buscar", "GET", { busca: "?tipo=DESPESA&q=Sal" })).texto).not.toMatch(/cpFolha|dezembro/);
    for (const alheio of [{ categoriaId: "catEnergia" }]) {
      expect((await pedir("contas-pagar/importacoes/[id]/lancar", "POST", { params: { id: "docB" }, corpo: { ...lancar, ...alheio } })).status).toBe(400);
    }
    expect(await situacao("docB")).toBe("PENDENTE");
  });

  it("cada perfil: só lança quem tem Fluxo de caixa; quem só vê o financeiro baixa o arquivo e não grava", async () => {
    const espera: [Perfil, number, number][] = [["semNada", 403, 403], ["tecnico", 403, 403], ["supervisor", 403, 403], ["soVe", 200, 403], ["financeiro", 200, 201], ["administrador", 200, 201]];
    for (const [perfil, ver, gravar] of espera) {
      await banco.prisma.documentoImportado.updateMany({ where: { id: "docA" }, data: { situacao: "PENDENTE", contaPagarId: null } });
      entrar(sessao, "a", perfil);
      expect([perfil, (await pedir("contas-pagar/importacoes/[id]/arquivo", "GET", { params: { id: "docA" } })).status]).toEqual([perfil, ver]);
      if (gravar === 403) for (const [rota, m] of [["[id]/ler", "POST"], ["[id]/anexar", "POST"], ["buscar", "GET"], ["lote", "POST"], ["email", "GET"], ["email", "PUT"]]) {
        expect([perfil, rota, (await pedir(`contas-pagar/importacoes/${rota}`, m, { params: { id: "docA" }, busca: "?tipo=DESPESA", corpo: m === "GET" ? undefined : {} })).status]).toEqual([perfil, rota, 403]);
      }
      expect([perfil, (await pedir("contas-pagar/importacoes/[id]/lancar", "POST", { params: { id: "docA" }, corpo: lancar })).status]).toEqual([perfil, gravar]);
    }
  });

  describe("sigilo da folha", () => {
    it("lançar numa categoria de folha pede a permissão Folha, como na Nova despesa", async () => {
      entrar(sessao, "a", "financeiro", SEM_FOLHA);
      const pede = () => pedir("contas-pagar/importacoes/[id]/lancar", "POST", { params: { id: "docA" }, corpo: { ...lancar, categoriaId: "catFolha" } });
      expect((await pede()).status).toBe(403);
      expect(await situacao("docA")).toBe("PENDENTE");
      entrar(sessao, "a", "financeiro");
      expect((await pede()).status).toBe(201);
    });

    it("no lote, a categoria de folha da regra também pede a permissão", async () => {
      await banco.prisma.fornecedor.create({ data: { id: "fSind", empresaId: A, nome: "Sindicato", documento: "11222333000181", categoriaPadraoId: "catFolha" } });
      await banco.prisma.documentoImportado.update({ where: { id: "docA" }, data: { leitura: { tipo: "BOLETO", valor: 50, vencimento: HOJE, fornecedorNome: "Sindicato", fornecedorDocumento: "11222333000181", parcelas: [], duvidosos: [] } } });
      entrar(sessao, "a", "financeiro", SEM_FOLHA);
      const r = await pedir("contas-pagar/importacoes/lote", "POST", { corpo: { acao: "lancar", ids: ["docA"] } });
      expect(r.json.resultados).toEqual([{ id: "docA", ok: false, erro: "Lançamento de folha: é preciso a permissão Custo de pessoal." }]);
      expect(await situacao("docA")).toBe("PENDENTE");
    });

    it("o documento ligado a uma conta de folha some da fila e o arquivo não baixa sem a permissão", async () => {
      await doc("docHolerite", A, { situacao: "LANCADO", contaPagarId: "cpFolha", nome: "holerite.png", leitura: { tipo: "RECIBO", valor: 4321, parcelas: [], duvidosos: [] } });
      const { carregarFila } = await import("@/lib/importacoes/servidor");
      const ids = async (semFolha: boolean) => (await carregarFila(A, { aba: "lancados", doc: "docHolerite", semFolha })).itens.map((i) => i.id);
      const aberto = async (semFolha: boolean) => (await carregarFila(A, { aba: "lancados", doc: "docHolerite", semFolha })).selecionado?.id;
      expect(await ids(false)).toContain("docHolerite");
      expect(await ids(true)).not.toContain("docHolerite");
      expect(await aberto(true)).not.toBe("docHolerite");
      const baixa = () => pedir("contas-pagar/importacoes/[id]/arquivo", "GET", { params: { id: "docHolerite" } });
      entrar(sessao, "a", "soVe");
      expect((await baixa()).status).toBe(404);
      entrar(sessao, "a", "financeiro", SEM_FOLHA);
      expect((await baixa()).status).toBe(404);
      entrar(sessao, "a", "financeiro");
      expect((await baixa()).status).toBe(200);
    });

    it("um arquivo com vários lançamentos: um deles é de folha, o arquivo inteiro some (é o mesmo PDF)", async () => {
      await doc("docVarios", A, { nome: "varios.png" });
      await doc("docVarios2", A, { nome: "varios.png", situacao: "LANCADO", contaPagarId: "cpFolha", documentoOrigemId: "docVarios", parte: 2 });
      const { carregarFila } = await import("@/lib/importacoes/servidor");
      const tela = (semFolha: boolean) => carregarFila(A, { aba: "pendentes", doc: "docVarios", semFolha });
      const [com, sem] = [await tela(false), await tela(true)];
      expect(com.lancamentos.map((l) => l.id)).toEqual(["docVarios", "docVarios2"]);
      expect(sem.lancamentos).toEqual([]);
      expect(sem.itens.map((i) => i.id)).not.toContain("docVarios");
      expect(com.contagem.pendentes - sem.contagem.pendentes).toBe(1);
      entrar(sessao, "a", "financeiro", SEM_FOLHA);
      for (const id of ["docVarios", "docVarios2"]) expect((await pedir("contas-pagar/importacoes/[id]/arquivo", "GET", { params: { id } })).status).toBe(404);
      // Pesquisar lançamento e Anexar não mostram nem aceitam a conta de folha
      expect((await pedir("contas-pagar/importacoes/buscar", "GET", { busca: "?tipo=DESPESA&q=Sal" })).texto).not.toMatch(/cpFolha|dezembro/);
      expect((await pedir("contas-pagar/importacoes/[id]/anexar", "POST", { params: { id: "docA" }, corpo: { contaId: "cpFolha", tipo: "DESPESA" } })).status).toBe(403);
      expect(await situacao("docA")).toBe("PENDENTE");
    });
  });

  it("alertas da Frivo IA: a empresa B não recebe nada da A, e o técnico não recebe alerta", async () => {
    entrar(sessao, "b", "administrador");
    const b = await pedir("ia/alertas", "GET");
    expect(b.texto).not.toMatch(/cana0|CANARIO_A|docA/);
    entrar(sessao, "a", "tecnico");
    const t = await pedir("ia/alertas", "GET");
    expect(t.status === 403 || t.json.alertas.length === 0).toBe(true);
  });
});
