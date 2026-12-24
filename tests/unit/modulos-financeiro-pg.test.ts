/**
 * Loja de Módulos — PR 7: o FINANCEIRO, com o Prisma real num PostgreSQL real e as rotas de verdade. Dados fictícios.
 *
 * RISCO Nº 1 (escritas entrelaçadas): com o Financeiro desligado, NADA do núcleo falha — a parte do dinheiro
 * simplesmente não acontece (`if` no servidor, nunca 403):
 *  - CONCLUIR A OS (escritório e app) dá certo e não nasce medição nem conta;
 *  - APROVAR O RELATÓRIO pelo link (mesmo o de medição completa, com valor) dá certo e não nasce medição nem conta;
 *  - LANÇAR A NF DE COMPRA dá certo: a mercadoria entra no estoque, sem conta a pagar — e quem só gerencia o
 *    estoque lança (a permissão do financeiro nem é pedida, a matriz de Perfis nem a mostra);
 *  - o contrato não ganha previsão nova; as rotinas (recorrentes e faturamento do contrato) pulam a empresa e
 *    retomam sem retroativo; a execução que já estava aberta pausa;
 * O gate: telas e APIs do financeiro = redireciona / 403 com o módulo; Fornecedores continua (é de quem compra).
 * Decisão: a medição que já foi ao cliente continua sendo aprovada pelo link (e a cobrança dela nasce).
 * Desligar não apaga.
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/modulos-financeiro-pg
 */
import { PRESET_ALMOXARIFE } from "@/lib/empresa/padroes";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { hojeDiaCivil } from "@/lib/fuso";
import { randomUUID } from "node:crypto";
import { URL_PG, bancoDeTeste, chamarRota, contar, desligar, logarComo, religarTudo } from "../util/modulos-pg";
import { montarPermissoes, permissoesTotais, PRESETS } from "@/lib/permissoes";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.setConfig({ testTimeout: 90_000 });

const DIA = 86_400_000;
const ASSINATURA = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const APROVACAO = { nome: "Cliente Fictício da Silva", cpf: "529.982.247-25", assinaturaUrl: ASSINATURA };
const TABELAS = ["contaReceber", "contaPagar", "medicao", "notaCompra", "fornecedor", "contaPagarRecorrencia", "faturamentoContratoExecucao", "relatorioOs", "ordemServico"];

async function destinoDoRedirect(pagina: () => Promise<unknown>): Promise<string | null> {
  try { await pagina(); return null; } catch (e: any) {
    const d = String(e?.digest ?? "");
    if (!d.startsWith("NEXT_REDIRECT")) throw e;
    return d.split(";")[2] ?? d;
  }
}

describe.skipIf(!URL_PG)("Loja de Módulos — Financeiro (PostgreSQL real)", () => {
  const banco = bancoDeTeste("teste_mod_financeiro");
  let prisma: any;
  let seq = 0;

  const SO_ESTOQUE = montarPermissoes({ estoque: ["visualizar", "gerenciar"] });
  const SO_FLUXO = montarPermissoes({ financeiro: ["visualizar", "fluxoCaixa"] });
  const SO_CONFIG = montarPermissoes({ configuracoes: ["visualizar", "gerenciar"] });

  const tecnico = () => logarComo(sessao, { id: "uT", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "t1" });
  const sync = (op: Record<string, unknown>) => {
    tecnico();
    return chamarRota("tecnico/sync", "POST", { operacoes: [{ id: randomUUID(), em: new Date().toISOString(), ...op }] });
  };
  /** A fila do app responde 200 com o resultado de cada operação: o que importa é o `ok` dela */
  const opOk = async (r: Promise<{ status: number; json: any }>) => {
    const x = await r;
    expect(x.status).toBe(200);
    return x.json?.resultados?.[0]?.ok === true ? true : JSON.stringify(x.json?.resultados?.[0]);
  };
  async function novaOs() {
    logarComo(sessao);
    const r = await chamarRota("ordens", "POST", {
      clienteId: "c1", unidadeId: "un1", descricao: `OS de teste ${++seq}`,
      execucao: { tipoOsId: "tpCorr", tecnicoIds: ["t1"], responsavelId: "t1" },
    });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    const atividadeId = (await prisma.atividadeOs.findFirst({ where: { ordemServicoId: r.json.id } })).id as string;
    return { osId: r.json.id as string, atividadeId };
  }
  const dinheiroDaOs = async (osId: string) => ({
    medicoes: await prisma.medicaoItem.count({ where: { ordemServicoId: osId } }),
    contas: await prisma.contaReceber.count({ where: { empresaId: "e1" } }),
  });

  /** Relatório de MEDIÇÃO COMPLETA com valor, como o "Gerar medição" da OS deixa — o caso que fatura ao aprovar */
  async function relatorioComValor(osId: string) {
    const token = `rel-${randomUUID()}`;
    await prisma.relatorioOs.create({ data: {
      empresaId: "e1", ordemServicoId: osId, numero: `REL-${++seq}`, tipo: "PMOC", escopo: "MEDICAO_COMPLETA",
      mesReferencia: 11, anoReferencia: 2026, valorFinanceiro: 1200, status: "ENVIADO", tokenPublico: token,
    } });
    return token;
  }

  /** NF de compra com os itens já conciliados (produto escolhido), pronta para lançar */
  async function nota() {
    seq++;
    return (await prisma.notaCompra.create({ data: {
      empresaId: "e1", fornecedorId: "fFrig", chaveAcesso: String(seq).padStart(44, "7"), numero: String(5100 + seq), serie: "1",
      dataEmissao: new Date(Date.now() - 2 * DIA), valorTotal: 400, xml: "<x/>", emitenteNome: "FORNECEDOR FICTICIO SA", emitenteCnpj: "11222333000181",
      status: "CONCILIADA",
      itens: { create: [{ numeroItem: 1, codigoFornecedor: `C${seq}`, descricaoFornecedor: "Gás refrigerante (fictício)", unidade: "KG", quantidade: 10, valorUnitario: 40, valorTotal: 400, produtoId: "pGas", fatorConversao: 1 }] },
    } })).id as string;
  }
  const lancar = (id: string, corpo: Record<string, unknown> = {}) => chamarRota("compras/notas/[id]/lancar", "POST", corpo, { id });

  beforeAll(async () => {
    prisma = await banco.subir();
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Teste Um", cnpj: "11111111000111", email: "e1@ficticio.test" },
      { id: "e2", nome: "Clima Teste Dois", cnpj: "22222222000122", email: "e2@ficticio.test" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uAdmin", empresaId: "e1", nome: "Admin Um", email: "a1@ficticio.test", senha: "x", role: "ADMIN" },
      { id: "uT", empresaId: "e1", nome: "Técnico Teste", email: "tec@ficticio.test", senha: "x", role: "TECNICO" },
      { id: "uEst", empresaId: "e1", nome: "Almoxarife Teste", email: "est@ficticio.test", senha: "x" },
      { id: "uB", empresaId: "e2", nome: "Admin Dois", email: "a2@ficticio.test", senha: "x", role: "ADMIN" },
    ] });
    await prisma.configuracao.createMany({ data: [{ empresaId: "e1" }, { empresaId: "e2" }] });
    await prisma.tipoOs.create({ data: { id: "tpCorr", empresaId: "e1", nome: "Corretiva", exigeEquipamento: false } });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "Técnico Teste", cpf: "00000000191", telefone: "11999990000", competencias: { connect: { id: "tpCorr" } } } });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Cliente Fictício", cpfCnpj: "11222333000181" },
      { id: "c2", empresaId: "e2", nome: "Cliente da Vizinha", cpfCnpj: "99888777000166" },
    ] });
    await prisma.unidade.create({ data: { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Sede" } });
    await prisma.produto.create({ data: { id: "pGas", empresaId: "e1", nome: "Gás R410A (fictício)", unidade: "kg" } });
    await prisma.fornecedor.create({ data: { id: "fFrig", empresaId: "e1", nome: "Fornecedor Fictício", documento: "11222333000181" } });
    logarComo(sessao);
  }, 180_000);

  afterEach(async () => { logarComo(sessao); await religarTudo(prisma); });
  afterAll(() => banco.descer());

  describe("RISCO Nº 1: concluir a OS nunca falha por causa do Financeiro", () => {
    it("desligado: concluir pelo ESCRITÓRIO dá certo e nada nasce no financeiro", async () => {
      await desligar(prisma, "e1", "financeiro");
      const { osId } = await novaOs();
      const r = await chamarRota("ordens/[id]", "PUT", { status: "CONCLUIDA" }, { id: osId });
      expect(r.status, JSON.stringify(r.json)).toBe(200);
      expect((await prisma.ordemServico.findUnique({ where: { id: osId } })).status).toBe("CONCLUIDA");
      expect(await dinheiroDaOs(osId)).toEqual({ medicoes: 0, contas: 0 });
    });

    it("desligado: iniciar e concluir pelo APP dá certo e nada nasce no financeiro", async () => {
      await desligar(prisma, "e1", "financeiro");
      const { osId, atividadeId } = await novaOs();
      expect(await opOk(sync({ tipo: "iniciar", atividadeId }))).toBe(true);
      expect(await opOk(sync({ tipo: "concluir", atividadeId, dados: { resumo: "Filtro trocado (fictício)." } }))).toBe(true);
      expect((await prisma.ordemServico.findUnique({ where: { id: osId } })).status).toBe("CONCLUIDA");
      expect(await dinheiroDaOs(osId)).toEqual({ medicoes: 0, contas: 0 });
    });
  });

  describe("RISCO Nº 1: aprovar o relatório pelo link nunca falha por causa do Financeiro", () => {
    it("ligado (controle): o relatório de medição completa aprovado vira medição e conta a receber", async () => {
      const { osId } = await novaOs();
      await prisma.ordemServico.update({ where: { id: osId }, data: { status: "CONCLUIDA" } });
      const token = await relatorioComValor(osId);
      const r = await chamarRota("publico/relatorios/[token]/aprovar", "POST", APROVACAO, { token });
      expect(r.status, JSON.stringify(r.json)).toBe(200);
      expect((await dinheiroDaOs(osId)).medicoes).toBe(1);
      await prisma.contaReceber.deleteMany({}); await prisma.medicaoItem.deleteMany({}); await prisma.relatorioOs.updateMany({ data: { medicaoId: null } }); await prisma.medicao.deleteMany({});
    });

    it("desligado: o cliente aprova (APROVADO, assinatura gravada) e não nasce medição nem conta", async () => {
      const { osId } = await novaOs();
      await prisma.ordemServico.update({ where: { id: osId }, data: { status: "CONCLUIDA" } });
      const token = await relatorioComValor(osId);
      await desligar(prisma, "e1", "financeiro");
      const r = await chamarRota("publico/relatorios/[token]/aprovar", "POST", APROVACAO, { token });
      expect(r).toMatchObject({ status: 200, json: { ok: true, status: "APROVADO" } });
      expect(await prisma.relatorioOs.findUnique({ where: { tokenPublico: token } })).toMatchObject({ status: "APROVADO", assinadoPor: APROVACAO.nome, assinadoCpf: "52998224725", medicaoId: null });
      expect(await dinheiroDaOs(osId)).toEqual({ medicoes: 0, contas: 0 });
      // religado: nada nasce para trás (a medição sai pelo "Gerar medição" da OS, quando a empresa quiser)
      await religarTudo(prisma);
      expect(await dinheiroDaOs(osId)).toEqual({ medicoes: 0, contas: 0 });
    });
  });

  describe("RISCO Nº 1: lançar a NF de compra nunca falha por causa do Financeiro", () => {
    it("ligado (controle): quem só gerencia o estoque NÃO lança (gera conta a pagar); o admin lança e a conta nasce", async () => {
      const n = await nota();
      logarComo(sessao, { id: "uEst", permissoes: SO_ESTOQUE, role: "OPERADOR" });
      expect(await lancar(n)).toMatchObject({ status: 403, json: { erro: "Lançar a nota gera conta a pagar: precisa também de Compras › Lançar notas de compra." } });
      logarComo(sessao);
      const r = await lancar(n);
      expect(r.status, JSON.stringify(r.json)).toBe(201);
      expect(r.json.contas).toHaveLength(1);
      expect(await prisma.contaPagar.count({ where: { notaCompraId: n } })).toBe(1);
    });

    it("o Almoxarife pronto lança a nota e a conta a pagar nasce, sem abrir o Contas a pagar", async () => {
      const n = await nota();
      logarComo(sessao, { id: "uEst", permissoes: PRESET_ALMOXARIFE, role: "OPERADOR" });
      const r = await lancar(n);
      expect(r.status, JSON.stringify(r.json)).toBe(201);
      expect(await prisma.contaPagar.count({ where: { notaCompraId: n } })).toBe(1);
      expect((await chamarRota("contas-pagar", "GET")).status).toBe(403);
      logarComo(sessao);
    });

    it("desligado: quem só gerencia o estoque LANÇA — a mercadoria entra, sem conta a pagar, com o aviso", async () => {
      const n = await nota();
      await desligar(prisma, "e1", "financeiro");
      logarComo(sessao, { id: "uEst", permissoes: SO_ESTOQUE, role: "OPERADOR" });
      const r = await lancar(n);
      expect(r.status, JSON.stringify(r.json)).toBe(201);
      expect(r.json.contas).toEqual([]);
      expect(r.json.avisos).toContain("Módulo Financeiro desligado: a mercadoria entrou no estoque, sem conta a pagar.");
      expect(r.json.entradas).toMatchObject([{ quantidade: 10 }]);
      expect(await prisma.movimentacaoEstoque.count({ where: { refId: n } })).toBe(1);
      expect(await prisma.contaPagar.count({ where: { notaCompraId: n } })).toBe(0);
      expect((await prisma.notaCompra.findUnique({ where: { id: n } })).status).toBe("LANCADA");
    });

    it("desligado: o rascunho financeiro na tela (categoria, parcelas) é ignorado, não recusado — nem no lançar, nem no salvar", async () => {
      const n = await nota();
      await desligar(prisma, "e1", "financeiro");
      logarComo(sessao, { id: "uEst", permissoes: SO_ESTOQUE, role: "OPERADOR" });
      const fin = { formaPagamento: "BOLETO", parcelas: [{ vencimento: "2027-01-10", valor: 400 }] };
      const salvo = await chamarRota("compras/notas/[id]/conciliacao", "PUT", { itens: [], financeiro: fin }, { id: n });
      expect(salvo.status, JSON.stringify(salvo.json)).toBe(200);
      expect((await prisma.notaCompra.findUnique({ where: { id: n } })).formaPagamento).toBeNull();
      const r = await lancar(n, { financeiro: fin });
      expect(r.status, JSON.stringify(r.json)).toBe(201);
      expect(await prisma.contaPagar.count({ where: { notaCompraId: n } })).toBe(0);
    });
  });

  describe("contratos e rotinas: pulam a empresa e retomam sem retroativo", () => {
    const contrato = (id: string, empresaId: string, clienteId: string) => prisma.contrato.create({ data: {
      id, empresaId, clienteId, numero: `CT-${id}`, tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", valorMensal: 500, dataInicio: new Date(Date.now() - 30 * DIA),
    } });
    const previsoes = (contratoId: string) => prisma.contaReceber.count({ where: { contratoId } });

    it("previsão do contrato: desligado não gera; religado gera só daqui para frente", async () => {
      const { gerarPrevisaoContratoContasReceber } = await import("@/lib/financeiro-server");
      await contrato("ctA", "e1", "c1");
      await desligar(prisma, "e1", "financeiro");
      expect(await gerarPrevisaoContratoContasReceber("ctA")).toBe(0);
      expect(await previsoes("ctA")).toBe(0);
      await religarTudo(prisma);
      expect(await gerarPrevisaoContratoContasReceber("ctA")).toBeGreaterThan(0);
      const hoje = hojeDiaCivil(); // o mês de Brasília: na última noite do mês, o universal já é o seguinte
      const antigas = await prisma.contaReceber.count({ where: { contratoId: "ctA", OR: [{ refAno: { lt: hoje.getUTCFullYear() } }, { refAno: hoje.getUTCFullYear(), refMes: { lt: hoje.getUTCMonth() } }] } });
      expect(antigas).toBe(0);
    });

    it("contas a pagar recorrentes: a rodada pula a empresa desligada (a vizinha segue) e religada gera de hoje em diante", async () => {
      const { rolarHorizonteDeRecorrentes } = await import("@/lib/financeiro/conta-pagar-recorrencia-server");
      const agora = hojeDiaCivil();
      const regra = (id: string, empresaId: string) => prisma.contaPagarRecorrencia.create({ data: {
        id, empresaId, descricao: "Aluguel (fictício)", favorecidoNome: "Imobiliária Fictícia", diaVencimento: 10, valor: 1000,
        inicioAno: agora.getUTCFullYear() - 1, inicioMes: 1,
      } });
      await regra("rA", "e1"); await regra("rB", "e2");
      await desligar(prisma, "e1", "financeiro");
      await rolarHorizonteDeRecorrentes();
      expect(await prisma.contaPagar.count({ where: { recorrenciaId: "rA" } })).toBe(0);
      expect(await prisma.contaPagar.count({ where: { recorrenciaId: "rB" } })).toBeGreaterThan(0);
      await religarTudo(prisma);
      await rolarHorizonteDeRecorrentes();
      const geradas = await prisma.contaPagar.findMany({ where: { recorrenciaId: "rA" }, select: { dataVencimento: true } });
      expect(geradas.length).toBeGreaterThan(0);
      const inicioDoMes = Date.UTC(agora.getUTCFullYear(), agora.getUTCMonth(), 1) - DIA;
      expect(geradas.every((c: any) => c.dataVencimento.getTime() >= inicioDoMes)).toBe(true); // nada para trás
    });

    it("faturamento automático: a execução que já estava aberta PAUSA (fica como estava) e segue ao religar", async () => {
      const { rodarFaturamentoContratos } = await import("@/lib/faturamento/rotina-contratos-server");
      await contrato("ctX", "e1", "c1");
      const agora = hojeDiaCivil();
      const exec = await prisma.faturamentoContratoExecucao.create({ data: { empresaId: "e1", contratoId: "ctX", refAno: agora.getUTCFullYear(), refMes: agora.getUTCMonth() + 1 } });
      const antes = await prisma.faturamentoContratoExecucao.findUnique({ where: { id: exec.id } });
      await desligar(prisma, "e1", "financeiro");
      const r = await rodarFaturamentoContratos();
      expect(r.processadas).toBe(0);
      expect(await prisma.faturamentoContratoExecucao.findUnique({ where: { id: exec.id } })).toEqual(antes);
      await religarTudo(prisma);
      expect((await rodarFaturamentoContratos()).processadas).toBeGreaterThanOrEqual(1);
    });

    it("NFS-e → Financeiro: a nota autorizada (aviso do PlugNotas / reconciliação) não empurra a execução para o boleto com o módulo desligado", async () => {
      const { avancarPelaMedicao } = await import("@/lib/faturamento/rotina-contratos-server");
      await contrato("ctN", "e1", "c1");
      const m = await prisma.medicao.create({ data: {
        empresaId: "e1", clienteId: "c1", numero: `MED-${++seq}`, status: "APROVADA", valorTotal: 500, valorLiquido: 500, mes: 10, ano: 2026, tokenPublico: `med-${randomUUID()}`,
      } });
      const exec = await prisma.faturamentoContratoExecucao.create({ data: {
        empresaId: "e1", contratoId: "ctN", refAno: 2026, refMes: 10, medicaoId: m.id, etapa: "NFSE", situacao: "AGUARDANDO",
      } });
      const antes = await prisma.faturamentoContratoExecucao.findUnique({ where: { id: exec.id } });
      // Financeiro desligado, e depois só Contratos: a execução PAUSA (nem posse, nem tentativa, nem e-mail)
      for (const mod of ["financeiro", "contratos"]) {
        await religarTudo(prisma);
        await desligar(prisma, "e1", mod);
        expect(await avancarPelaMedicao(m.id), mod).toBeNull();
        expect(await prisma.faturamentoContratoExecucao.findUnique({ where: { id: exec.id } }), mod).toEqual(antes);
        // "Tentar de novo" na tela: o módulo desligado responde (o Financeiro pela rota, Contratos pelo gate da rota)
        const r = await chamarRota("faturamento-contratos/[id]/tentar", "POST", {}, { id: exec.id });
        expect(r, mod).toMatchObject({ status: 403, json: { modulo: mod } });
        expect(await prisma.faturamentoContratoExecucao.findUnique({ where: { id: exec.id } }), mod).toEqual(antes);
      }
      // religado: a mesma chamada processa (a execução sai de onde estava)
      await religarTudo(prisma);
      expect(await avancarPelaMedicao(m.id)).not.toBeNull();
    });
  });

  describe("decisão: a medição que JÁ foi ao cliente continua sendo aprovada pelo link", () => {
    it("desligado: o cliente aprova a medição enviada e a cobrança dela nasce (o documento já estava no ar; religado, está tudo coerente)", async () => {
      const token = `med-${randomUUID()}`;
      const m = await prisma.medicao.create({ data: {
        empresaId: "e1", clienteId: "c1", numero: `MED-${++seq}`, status: "AGUARDANDO_APROVACAO", valorTotal: 800, valorLiquido: 800,
        tokenPublico: token, dataEnvio: new Date(), mes: 11, ano: 2026,
      } });
      await desligar(prisma, "e1", "financeiro");
      const r = await chamarRota("publico/medicoes/[token]/aprovar", "POST", APROVACAO, { token });
      expect(r.status, JSON.stringify(r.json)).toBe(200);
      expect((await prisma.medicao.findUnique({ where: { id: m.id } })).status).not.toBe("AGUARDANDO_APROVACAO");
      expect(await prisma.contaReceber.count({ where: { medicaoId: m.id } })).toBe(1);
    });
  });

  describe("o gate nas 3 camadas", () => {
    it("API: as rotas do financeiro respondem 403 com o módulo (nem o admin passa); a vizinha segue normal", async () => {
      await desligar(prisma, "e1", "financeiro");
      for (const [rota, metodo] of [["contas-receber", "POST"], ["contas-pagar", "GET"], ["medicoes", "GET"]]) {
        const r = await chamarRota(rota, metodo, metodo === "POST" ? { clienteId: "c1", descricao: "Cobrança fictícia", valor: 100, dataVencimento: "2027-01-10" } : undefined);
        expect(r, rota).toMatchObject({ status: 403, json: { modulo: "financeiro" } });
      }
      const despesa = await prisma.despesaCampo.create({ data: {
        empresaId: "e1", tecnicoId: "t1", usuarioId: "uT", categoria: "COMBUSTIVEL", valor: 50, data: new Date(), pagamento: "PROPRIO", clientId: randomUUID(),
      } });
      expect(await chamarRota("despesas-campo/[id]/antecipar", "POST", {}, { id: despesa.id })).toMatchObject({ status: 403, json: { modulo: "financeiro" } });
      expect(await prisma.contaPagar.count({ where: { empresaId: "e1", tecnicoId: "t1" } })).toBe(0);
      logarComo(sessao, { id: "uB", empresaId: "e2" });
      expect((await chamarRota("contas-pagar", "GET")).status).toBe(200);
    });

    it("páginas: as telas do financeiro redirecionam; Fornecedores continua (é de quem compra também)", async () => {
      await desligar(prisma, "e1", "financeiro");
      for (const p of ["financeiro/page", "financeiro/contas-pagar/page", "financeiro/faturas/page", "financeiro/contas-bancarias/page"]) {
        const mod = await import(/* @vite-ignore */ `@/app/(dashboard)/${p}`);
        expect(await destinoDoRedirect(() => mod.default({ searchParams: Promise.resolve({}), params: Promise.resolve({}) })), p).toBe("/sem-permissao?modulo=financeiro");
      }
      const forn = await import("@/app/(dashboard)/financeiro/fornecedores/page");
      // Tela única (22/12): o endereço antigo abre Clientes e fornecedores na aba Fornecedores (sem o gate do financeiro)
      expect(await destinoDoRedirect(async () => forn.default({}))).toBe("/clientes?perfil=fornecedores");
      const { moduloDaRotaModular } = await import("@/lib/modulos/catalogo");
      expect([moduloDaRotaModular("/financeiro/fornecedores"), moduloDaRotaModular("/financeiro/contas-pagar")]).toEqual([null, "financeiro"]);
    });

    it("cadastro de fornecedor: com o Financeiro desligado, quem só tem fluxo de caixa não grava; quem gerencia as configurações grava; listar continua", async () => {
      await desligar(prisma, "e1", "financeiro");
      logarComo(sessao, { id: "uFin", permissoes: SO_FLUXO, role: "OPERADOR" });
      const recusa = await chamarRota("cadastros/[entidade]", "POST", { nome: "Fornecedor Novo (fictício)" }, { entidade: "fornecedores" });
      expect(recusa).toMatchObject({ status: 403, json: { modulo: "financeiro" } });
      logarComo(sessao, { id: "uCfg", permissoes: SO_CONFIG, role: "OPERADOR" });
      const ok = await chamarRota("cadastros/[entidade]", "POST", { nome: "Fornecedor Novo (fictício)" }, { entidade: "fornecedores" });
      expect(ok.status, JSON.stringify(ok.json)).toBe(201);
      logarComo(sessao, { id: "uFin", permissoes: SO_FLUXO, role: "OPERADOR" });
      expect((await chamarRota("cadastros/[entidade]", "GET", undefined, { entidade: "fornecedores" })).status).toBe(200);
    });

    it("ações em massa de fornecedores: quem gerencia as configurações inativa com o Financeiro desligado (antes, só o fluxo de caixa: sempre 403)", async () => {
      const f = await prisma.fornecedor.create({ data: { empresaId: "e1", nome: "Fornecedor Em Massa (fictício)" } });
      await desligar(prisma, "e1", "financeiro");
      logarComo(sessao, { id: "uFin", permissoes: SO_FLUXO, role: "OPERADOR" });
      expect(await chamarRota("acoes-massa", "POST", { entidade: "fornecedores", acao: "inativar", ids: [f.id] })).toMatchObject({ status: 403, json: { modulo: "financeiro" } });
      logarComo(sessao, { id: "uCfg", permissoes: SO_CONFIG, role: "OPERADOR" });
      const r = await chamarRota("acoes-massa", "POST", { entidade: "fornecedores", acao: "inativar", ids: [f.id] });
      expect(r.status, JSON.stringify(r.json)).toBe(200);
      expect((await prisma.fornecedor.findUnique({ where: { id: f.id } })).ativo).toBe(false);
    });

    it("sino: boletos pagos hoje e despesas de campo a decidir somem com o módulo desligado — e voltam ao religar", async () => {
      const { contarSino } = await import("@/lib/alertas/sino-server");
      const quem = { id: "uAdmin", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais() };
      const entrada = { empresaId: "e1", usuarioId: "uAdmin", escopo: { boletos: true, despesasCampo: true, medicoes: true } as any, filtroTecnico: {} as any, quem: quem as any };
      // O recebimento é dia civil: das 21h à meia-noite de Brasília, `new Date()` já cairia no dia seguinte
      const hoje = hojeDiaCivil();
      await prisma.contaReceber.create({ data: {
        empresaId: "e1", numero: `CR-${++seq}`, clienteId: "c1", descricao: "Boleto fictício", valor: 100, valorRecebido: 100,
        status: "RECEBIDO", boletoStatus: "PAGO", dataVencimento: hoje, dataRecebimento: hoje,
      } });
      await prisma.despesaCampo.create({ data: { empresaId: "e1", tecnicoId: "t1", usuarioId: "uT", categoria: "COMBUSTIVEL", valor: 30, data: new Date(), pagamento: "PROPRIO", clientId: randomUUID() } });
      const ligado = (await contarSino(entrada)) as any;
      expect(ligado.boletosPagos).toBeGreaterThanOrEqual(1);
      expect(ligado.despesasCampo).toBeGreaterThanOrEqual(1);
      await desligar(prisma, "e1", "financeiro");
      const off = (await contarSino(entrada)) as any;
      expect([off.boletosPagos, off.despesasCampo, off.faturamentoContratos]).toEqual([0, 0, 0]);
      await religarTudo(prisma);
      const volta = (await contarSino(entrada)) as any;
      expect([volta.boletosPagos, volta.despesasCampo]).toEqual([ligado.boletosPagos, ligado.despesasCampo]);
    });
  });

  it("desligar e religar não apaga nada (só a linha de quem desligou fica na tabela, com quem e quando)", async () => {
    const antes = await contar(prisma, TABELAS);
    const { definirModulo } = await import("@/lib/modulos/servidor");
    await definirModulo("e1", "financeiro", false, "uAdmin");
    expect(await prisma.empresaModulo.findUnique({ where: { empresaId_modulo: { empresaId: "e1", modulo: "financeiro" } } })).toMatchObject({ ativo: false, alteradoPorId: "uAdmin" });
    // NFS-e e Custo de pessoal dependem do Financeiro e têm gate (PR 8): a cascata leva os dois, com a mesma auditoria
    expect((await prisma.empresaModulo.findMany({ where: { empresaId: "e1", ativo: false } })).map((m: any) => m.modulo).sort()).toEqual(["financeiro", "fiscal", "folha"]);
    expect(await contar(prisma, TABELAS)).toEqual(antes);
    await definirModulo("e1", "financeiro", true, "uAdmin");
    expect(await contar(prisma, TABELAS)).toEqual(antes);
  });
});
