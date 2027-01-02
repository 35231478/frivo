/**
 * Frivo IA, a ação em que se pode confiar, no PostgreSQL real:
 *  1. cada tipo com Desfazer: prepara, confirma, desfaz, e o banco volta a ser o de antes (contas, baixas, visitas, OS,
 *     cadastros, extrato);
 *  2. o cartão do que já existia mostra o valor de antes e o novo;
 *  3. mexeu no meio-tempo, venceu, já foi desfeito, é de outra pessoa ou de outra empresa: nada muda;
 *  4. confirmar ou desfazer duas vezes ao mesmo tempo grava uma vez só, até quando o histórico falha depois de gravar;
 *  5. quem não pode desfazer na tela não ganha o botão; quem não tem volta exata também não.
 *   PG_TESTE_URL="postgresql://…" npx vitest run tests/unit/frivo-ia-desfazer-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { criptografar } from "@/lib/crypto";
import { mudancaDaLinha, SEM_DESFAZER } from "@/lib/ia/desfazer";
import { TIPOS_ACAO } from "@/lib/ia/acoes-token";
import type { FeitoIA, PropostaIA } from "@/lib/ia/proposta";
import { AGORA, PESSOAS, ctxDe, semear, type Persona } from "./helpers/prova-ia/semente";
import { semearFinanceiro } from "./helpers/prova-ia/semente-financeiro";
import { semearBanco } from "./helpers/prova-ia/semente-banco";
import { semearOperacao } from "./helpers/prova-ia/semente-operacao";
import { semearComercial } from "./helpers/prova-ia/semente-comercial";
import { atrasarPrimeiraReserva } from "./helpers/prova-ia/reserva-lenta";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_ia_desfazer_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const limpa = (s: string) => s.replace(/\u00a0/g, " ");

interface Caso {
  tipo: string; ferramenta: string; entrada: Record<string, unknown>; arquivo?: string;
  /** A frase antes de desfazer e a de depois */
  volta: RegExp; feito: RegExp;
  /** O que mudava no registro que já existia: campo, antes e depois, como o cartão mostra */
  muda?: [string, string, string][];
}
const FINANCEIRO: Caso[] = [
  { tipo: "criar_despesa", ferramenta: "preparar_despesa", entrada: { valor: 90, vencimento: "2026-12-20", descricao: "Estacionamento", fornecedor: "Posto Shell" }, volta: /^A CP-\S+ fica cancelada\.$/, feito: /^CP-\S+ cancelada\.$/ },
  { tipo: "criar_despesa", ferramenta: "preparar_despesa", entrada: { valor: 90, paga: true, descricao: "Estacionamento", fornecedor: "Posto Shell", conta: "Inter" }, volta: /cancelada, com o pagamento estornado\.$/, feito: /cancelada/ },
  { tipo: "criar_despesa", ferramenta: "preparar_despesa", entrada: { valor: 900, vencimento: "2027-01-10", descricao: "Ferramentas", fornecedor: "Frigelar", parcelas: 3 }, volta: /^As 3 contas ficam canceladas\.$/, feito: /^3 contas canceladas\.$/ },
  { tipo: "criar_cobranca", ferramenta: "preparar_cobranca", entrada: { cliente: "Hospital", valor: 900, vencimento: "2027-01-10", descricao: "Limpeza" }, volta: /fica cancelada\.$/, feito: /cancelada/ },
  { tipo: "criar_cobranca", ferramenta: "preparar_cobranca", entrada: { cliente: "Hospital", valor: 900, vencimento: "2027-01-10", descricao: "Limpeza", parcelas: 3 }, volta: /^As 3 contas ficam canceladas\.$/, feito: /^3 contas canceladas\.$/ },
  { tipo: "baixar_pagar", ferramenta: "preparar_baixa", entrada: { lado: "pagar", quem: "Enel" }, volta: /^O pagamento é estornado e a CP-p2 volta para em aberto\.$/, feito: /^Pagamento da CP-p2 estornado\.$/, muda: [["Situação", "Em aberto", "Paga"]] },
  { tipo: "baixar_pagar", ferramenta: "preparar_baixa", entrada: { lado: "pagar", contas: ["CP-p1"], valor: 500 }, volta: /CP-p1 volta/, feito: /CP-p1 estornado/, muda: [["Em aberto", "R$ 1.250,00", "R$ 750,00"]] },
  { tipo: "baixar_pagar", ferramenta: "preparar_baixa", entrada: { lado: "pagar", contas: ["CP-p1", "CP-p2", "CP-p3"] }, volta: /as 3 contas voltam para em aberto\.$/, feito: /^3 pagamentos estornados\.$/ },
  { tipo: "baixar_receber", ferramenta: "preparar_baixa", entrada: { lado: "receber", contas: ["CR-r7"], forma: "PIX" }, volta: /^O recebimento é estornado e a CR-r7/, feito: /^Recebimento da CR-r7 estornado\.$/, muda: [["Situação", "Em aberto", "Recebida"]] },
  { tipo: "vencimento_pagar", ferramenta: "preparar_vencimento", entrada: { lado: "pagar", quem: "Enel", data: "2026-12-22" }, volta: /^A CP-p2 volta ao vencimento 15\/12\/2026\.$/, feito: /^CP-p2 de volta ao vencimento 15\/12\/2026\.$/, muda: [["Vencimento", "15/12/2026", "22/12/2026"]] },
  { tipo: "vencimento_pagar", ferramenta: "preparar_vencimento", entrada: { lado: "pagar", contas: ["CP-p1", "CP-p2"], data: "2026-12-29" }, volta: /^As 2 contas voltam ao vencimento de antes\.$/, feito: /^2 contas de volta ao vencimento de antes\.$/ },
  { tipo: "vencimento_receber", ferramenta: "preparar_vencimento", entrada: { lado: "receber", contas: ["CR-r7"], data: "2026-12-30" }, volta: /^A CR-r7 volta ao vencimento/, feito: /^CR-r7 de volta/ },
  { tipo: "trocar_conta_pagar", ferramenta: "preparar_mudanca_conta", entrada: { acao: "trocar_banco", lado: "pagar", contas: ["CP-p1", "CP-p2"], contaBancaria: "Itaú" }, volta: /^As 2 contas voltam à conta bancária de antes\.$/, feito: /^2 contas de volta à conta bancária de antes\.$/, muda: [["CP-p2, Enel Energia, R$ 640,00", "Inter PJ", "Itaú movimento"]] },
  { tipo: "excluir_pagar", ferramenta: "preparar_mudanca_conta", entrada: { acao: "excluir", lado: "pagar", contas: ["CP-p1", "CP-p2"], motivo: "Lancei em dobro" }, volta: /^As 2 contas voltam para em aberto\.$/, feito: /^2 contas reabertas\.$/ },
  { tipo: "excluir_receber", ferramenta: "preparar_mudanca_conta", entrada: { acao: "excluir", lado: "receber", contas: ["CR-r7"], motivo: "Lancei em dobro" }, volta: /^A CR-r7 volta para em aberto\.$/, feito: /^CR-r7 reaberta\.$/ },
  { tipo: "anexar_pagar", ferramenta: "preparar_mudanca_conta", entrada: { acao: "anexar", lado: "pagar", quem: "Enel" }, arquivo: PNG, volta: /^O comprovante sai da CP-p2\.$/, feito: /^Comprovante tirado da CP-p2\.$/ },
  { tipo: "transferir", ferramenta: "preparar_transferencia", entrada: { valor: 300, de: "Itaú", para: "Caixa" }, volta: /^A transferência é excluída/, feito: /^Transferência excluída\.$/ },
  { tipo: "conciliar", ferramenta: "preparar_extrato", entrada: { acao: "conciliar", valor: 1250 }, volta: /^O lançamento do banco volta para as pendentes, com a baixa estornada\.$/, feito: /^Conciliação desfeita\.$/ },
  { tipo: "conciliar", ferramenta: "preparar_extrato", entrada: { acao: "conciliar_tudo" }, volta: /^Os 2 lançamentos do banco voltam/, feito: /^2 conciliações desfeitas\.$/ },
  { tipo: "lancar_extrato", ferramenta: "preparar_extrato", entrada: { acao: "lancar", valor: 35, descricao: "Tarifa bancária" }, volta: /^A despesa é excluída e o lançamento do banco volta/, feito: /^Despesa excluída\./ },
  { tipo: "renegociar", ferramenta: "preparar_acordo", entrada: { quem: "hospital", vezes: 2, primeiro: "2027-01-10" }, volta: /^O acordo é cancelado/, feito: /^Acordo desfeito\./ },
];
const OPERACAO: Caso[] = [
  { tipo: "criar_os", ferramenta: "preparar_os", entrada: { cliente: "Padaria São João", descricao: "Câmara fria sem gelar", tecnico: "Rafael Lima", data: "2026-12-16", hora: "09:00", tipo: "Corretiva" }, volta: /^A OS-\S+ fica cancelada\.$/, feito: /^OS-\S+ cancelada\.$/ },
  { tipo: "agendar_visita", ferramenta: "preparar_agendamento", entrada: { os: "OS-105", data: "2026-12-18", hora: "14:00" }, volta: /^A visita da OS-105 volta para 16\/12 às 08:00\.$/, feito: /^A visita da OS-105 voltou para 16\/12 às 08:00\.$/, muda: [["Quando", "16/12 às 08:00", "18/12 às 14:00"]] },
  { tipo: "agendar_visita", ferramenta: "preparar_agendamento", entrada: { os: "OS-105", data: "2026-12-18", hora: "14:00", tecnico: "Bruno" }, volta: /para 16\/12 às 08:00, com Ana Costa\.$/, feito: /Ana Costa/ },
  { tipo: "trocar_tecnico", ferramenta: "preparar_troca_tecnico", entrada: { os: "OS-106", tecnico: "Bruno" }, volta: /^A visita da OS-106 volta com Rafael Lima\.$/, feito: /^A visita da OS-106 voltou com Rafael Lima\.$/, muda: [["Quem executa", "Rafael Lima", "Bruno Teixeira"]] },
  { tipo: "trocar_tecnico", ferramenta: "preparar_troca_tecnico", entrada: { os: "OS-109", tecnico: "Bruno", sai: "Ana" }, volta: /^A visita da OS-109 volta com/, feito: /OS-109/ },
  { tipo: "pedir_compra", ferramenta: "preparar_compra", entrada: { os: "OS-106", itens: [{ peca: "abraçadeira de 200 mm", quantidade: 10 }] }, volta: /^O pedido de compra fica cancelado\.$/, feito: /^Pedido de compra cancelado\.$/ },
  { tipo: "nova_visita", ferramenta: "preparar_visita", entrada: { os: "OS-106", tecnico: "Bruno", data: "2026-12-18", hora: "10:00" }, volta: /^A visita de 18\/12 às 10:00 fica cancelada\.$/, feito: /cancelada\.$/ },
  { tipo: "cancelar_visita", ferramenta: "preparar_cancelamento_visita", entrada: { os: "OS-105", motivo: "A escola fecha" }, volta: /^A visita volta para a agenda, 16\/12 às 08:00\.$/, feito: /de volta na agenda, 16\/12 às 08:00\.$/, muda: [["Situação", "Agendada", "Cancelada"]] },
  { tipo: "aceitar_chamado", ferramenta: "preparar_aceite_chamado", entrada: { chamado: "OS-113", data: "2026-12-18", hora: "15:00", tecnicos: ["Bruno"] }, volta: /^A solicitação OS-113 volta para pendente e a visita de 18\/12 às 15:00 fica cancelada\./, feito: /^Solicitação OS-113 de volta para pendente\./ },
  { tipo: "separar_material", ferramenta: "preparar_separacao", entrada: { os: "OS-106", itens: [{ peca: "rolamento" }] }, volta: /^Volta ao estoque, da OS-106: 1.un de Rolamento 6205\.$/, feito: /^Separação desfeita na OS-106/ },
  { tipo: "ajustar_os", ferramenta: "preparar_ajuste_os", entrada: { os: "OS-112", prioridade: "URGENTE", prazo: "2026-12-20" }, volta: /^A OS-112 volta para prioridade Normal e prazo /, feito: /^A OS-112 voltou para prioridade Normal/, muda: [["Prioridade", "Normal", "Urgente"]] },
  { tipo: "despesa_os", ferramenta: "preparar_despesa_os", entrada: { os: "OS-103", valor: 45, categoria: "ESTACIONAMENTO", quemPagou: "COLABORADOR" }, arquivo: PNG, volta: /^A despesa sai da OS\.$/, feito: /^Despesa excluída da OS\.$/ },
  { tipo: "novo_orcamento", ferramenta: "preparar_orcamento", entrada: { cliente: "Bom Preço", itens: [{ descricao: "Limpeza do self", valor: 1200 }] }, volta: /^O orçamento fica cancelado\.$/, feito: /^Orçamento cancelado\.$/ },
  { tipo: "os_do_orcamento", ferramenta: "preparar_os_orcamento", entrada: { orcamento: "ORC-202", tecnico: "Ana", data: "2026-12-17", hora: "09:00" }, volta: /fica cancelada\.$/, feito: /cancelada\.$/ },
  { tipo: "faturar_os", ferramenta: "preparar_faturamento_os", entrada: { os: "OS-107", vencimento: "2026-12-30" }, volta: /^A fatura e a conta a receber dela ficam canceladas\.$/, feito: /^Fatura cancelada\.$/ },
  { tipo: "novo_cliente", ferramenta: "preparar_cliente", entrada: { nome: "Mercearia da Praça", telefone: "62999887766" }, volta: /^O cliente fica inativo no cadastro\.$/, feito: /^Cliente inativado\.$/ },
  { tipo: "novo_local", ferramenta: "preparar_local", entrada: { cliente: "Escola Horizonte", nome: "Filial Norte" }, volta: /^O local fica inativo no cadastro\.$/, feito: /^Local inativado\.$/ },
  { tipo: "novo_equipamento", ferramenta: "preparar_equipamento", entrada: { cliente: "Escola Horizonte", local: "Prédio principal", tipo: "AR_CONDICIONADO_SPLIT", marca: "Elgin", ambiente: "Sala 5" }, volta: /^O equipamento fica inativo no cadastro\.$/, feito: /^Equipamento inativado\.$/ },
  { tipo: "novo_conjunto", ferramenta: "preparar_cliente", entrada: { nome: "Mercearia da Praça", local: "Loja do Centro", equipamentos: [{ tipo: "split", marca: "Elgin", quantidade: 2 }] }, volta: /^Ficam inativos no cadastro: cliente e 2 equipamentos\.$/, feito: /^Inativados: cliente e 2 equipamentos\.$/ },
];

describe.skipIf(!URL_PG)("Frivo IA: a prévia do que muda e o Desfazer (PostgreSQL real)", () => {
  let prisma: any;
  const segredoAntes = process.env.AUTH_SECRET;

  const entrar = (p: Persona, permissoes: Permissoes = PESSOAS[p].permissoes, empresaId = "e1", id = PESSOAS[p].usuarioId) => {
    sessao.atual = { user: { id, name: PESSOAS[p].nome, email: "x@x.exemplo", empresaId, role: PESSOAS[p].role, permissoes } };
  };
  async function montar(quais: "financeiro" | "operacao") {
    await prisma.$executeRawUnsafe(`TRUNCATE "${SCHEMA}".empresas CASCADE`);
    await semear(prisma);
    if (quais === "financeiro") { await semearFinanceiro(prisma); await semearBanco(prisma, { chaveEmail: criptografar("chave-ficticia") });
      // A fatura já com a nota: é ela que deixa a conta em aberto como cobrança (sem a nota, a conta é previsão)
      await prisma.medicao.update({ where: { id: "med5" }, data: { status: "NF_EMITIDA", nfNumero: "88" } });
    }
    else {
      await semearOperacao(prisma); await semearComercial(prisma);
      // A OS-106 com uma peça prevista e em estoque: é o que a separação move
      await (await import("@/lib/estoque/locais-server")).garantirLocalPrincipal("e1");
      const peca = { ordemServicoId: "o106", produtoId: "pd-rol", descricao: "Rolamento 6205", quantidade: 1 };
      await prisma.produto.create({ data: { id: "pd-rol", empresaId: "e1", codigo: 90, nome: peca.descricao, saldo: 8, unidade: "un" } });
      await prisma.osItemOrcamento.create({ data: { id: "it-rol", ...peca, valorUnitario: 30, valorTotal: 30, ordem: 9 } });
      await prisma.osMaterial.create({ data: { id: "om-rol", ...peca, osItemId: "it-rol", unidade: "un", comportamento: "VENDA_A_PARTE", valorVendaUnit: 30 } });
    }
    entrar("dono");
  }
  /**
   * O que vale na empresa: o cancelado, o excluído e o inativo não contam, nem o lançamento parcelado, que não aparece
   * nas listas. "Atrasada" é a conta em aberto depois do vencimento: a volta reabre, e a rotina do dia marca o atraso.
   */
  const vale = async () => {
    const cr = await prisma.contaReceber.findMany({ where: { excluidaEm: null, status: { notIn: ["CANCELADO", "PARCELADO"] } }, orderBy: { id: "asc" }, include: { recebimentos: { where: { estornadoEm: null }, select: { valor: true } }, _count: { select: { anexos: true } } } });
    const cp = await prisma.contaPagar.findMany({ where: { status: { not: "CANCELADO" } }, orderBy: { id: "asc" }, include: { pagamentos: { where: { estornadoEm: null }, select: { valor: true } }, _count: { select: { anexos: true } } } });
    const aberta: Record<string, string> = { ATRASADO: "A_RECEBER", VENCIDO: "PENDENTE" };
    const conta = (c: any) => [c.numero, aberta[c.status] ?? c.status, c.dataVencimento, c.contaBancariaId, c.descricao, String(c.valor ?? c.valorTotal), String(c.valorRecebido ?? c.saldoRestante), (c.pagamentos ?? c.recebimentos).map((x: any) => String(x.valor)), c._count.anexos];
    return JSON.parse(JSON.stringify({
      receber: cr.map(conta), pagar: cp.map(conta),
      visitas: (await prisma.atividadeOs.findMany({ where: { status: { not: "CANCELADA" }, ordemServico: { status: { not: "CANCELADA" } } }, orderBy: { id: "asc" }, include: { tecnicosEquipe: { orderBy: { tecnicoId: "asc" } } } }))
        .map((v: any) => [v.id, v.status, v.dataAgendada, v.semHorario, v.tecnicoId, v.equipeId, v.tecnicosEquipe.map((t: any) => t.tecnicoId)]),
      os: await prisma.ordemServico.findMany({ where: { status: { not: "CANCELADA" } }, orderBy: { id: "asc" }, select: { numero: true, status: true, prioridade: true, prazoExecucao: true } }),
      orcamentos: await prisma.orcamento.findMany({ where: { status: { notIn: ["CANCELADO"] } }, orderBy: { id: "asc" }, select: { codigo: true, status: true, totalGeral: true } }),
      faturas: await prisma.medicao.findMany({ where: { status: { not: "CANCELADA" } }, orderBy: { id: "asc" }, select: { numero: true, status: true } }),
      compras: await prisma.pedidoCompraInterno.findMany({ where: { status: { not: "CANCELADO" } }, orderBy: { id: "asc" }, select: { numero: true, status: true } }),
      despesas: await prisma.despesaCampo.findMany({ where: { status: { not: "EXCLUIDA" } }, orderBy: { id: "asc" }, select: { id: true, status: true, valor: true } }),
      transferencias: await prisma.transferenciaConta.findMany({ where: { excluidaEm: null }, orderBy: { id: "asc" }, select: { id: true, valor: true } }),
      separado: (await prisma.osMaterial.findMany({ where: { quantidadeSeparada: { gt: 0 } }, orderBy: { id: "asc" }, select: { id: true, quantidadeSeparada: true } })),
      extrato: await prisma.extratoItem.findMany({ orderBy: { id: "asc" }, select: { id: true, situacao: true } }),
      cadastros: [await prisma.cliente.count({ where: { ativo: true } }), await prisma.unidade.count({ where: { ativo: true, cliente: { ativo: true } } }), await prisma.equipamento.count({ where: { ativo: true } })],
    }));
  };
  async function propor(c: Pick<Caso, "ferramenta" | "entrada">, quem: Persona = "dono", ctx = ctxDe(quem)): Promise<PropostaIA> {
    const { executarFerramenta } = await import("@/lib/ia/ferramentas");
    const r = await executarFerramenta(c.ferramenta, c.entrada, ctx) as any;
    const p = (r.dados ?? r).proposta ?? r.propostas?.[0];
    expect(p, JSON.stringify(r).slice(0, 600)).toBeTruthy();
    return p;
  }
  async function mandar(token: string, arquivo?: string) {
    const mod = await import("@/app/api/ia/acoes/route");
    const res = await mod.POST(new NextRequest("http://localhost/api/ia/acoes", { method: "POST", body: JSON.stringify({ token, ...(arquivo && { comprovante: arquivo, arquivoNome: "comprovante.png" }) }), headers: { "content-type": "application/json" } }));
    const j = await res.json().catch(() => null);
    return { status: res.status, feito: j?.feito as FeitoIA | undefined, erro: limpa(j?.erro ?? "") };
  }
  /** O clique duplo, com a primeira reserva atrasada no banco: um grava, o outro é recusado. Devolve o que gravou */
  async function mandarEmDobro(token: string, arquivo?: string) {
    await atrasarPrimeiraReserva(prisma, SCHEMA);
    const rs = await Promise.all([mandar(token, arquivo), mandar(token, arquivo)]);
    expect(rs.map((r) => r.status).sort(), JSON.stringify(rs)).toEqual([200, 409]);
    return rs.find((r) => r.status === 200)!;
  }

  beforeAll(async () => {
    process.env.AUTH_SECRET = "segredo-de-teste";
    vi.stubEnv("NEXTAUTH_URL", "http://localhost");
    vi.stubEnv("ENCRYPTION_KEY", "chave-de-teste");
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    prisma = (await import("@/lib/prisma")).prisma;
    await import("@/app/api/ia/acoes/route");
  });
  beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"], now: AGORA }); vi.setSystemTime(AGORA); });
  afterAll(async () => {
    vi.useRealTimers(); vi.unstubAllEnvs();
    if (segredoAntes === undefined) delete process.env.AUTH_SECRET; else process.env.AUTH_SECRET = segredoAntes;
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`).catch(() => {});
    await prisma?.$disconnect();
  });

  describe.each([["financeiro", FINANCEIRO], ["operacao", OPERACAO]] as const)("%s", (semente, casos) => {
    beforeEach(() => montar(semente));

    it.each(casos.map((c) => [`${c.tipo} ${JSON.stringify(c.entrada).slice(0, 90)}`, c] as const))("%s", async (_, c) => {
      const antes = await vale();
      const p = await propor(c);
      expect(p.tipo).toBe(c.tipo);
      expect(await vale()).toEqual(antes);
      const mudancas = p.linhas.map((l) => mudancaDaLinha(limpa(l))).filter(Boolean).map((m) => [m!.campo, m!.de, m!.para]);
      if (c.muda) expect(mudancas).toEqual(expect.arrayContaining(c.muda));

      const feito = await mandarEmDobro(p.token, c.arquivo);
      expect(feito.status, feito.erro).toBe(200);
      const depois = await vale();
      expect(depois).not.toEqual(antes);
      const d = feito.feito!.desfazer;
      expect(d, feito.feito!.texto).toBeTruthy();
      expect(limpa(d!.texto)).toMatch(c.volta);
      expect(d!.ate).toBe(AGORA.getTime() + 30 * 60_000);
      // Oferecer não grava: só o toque no Desfazer
      expect(await vale()).toEqual(depois);

      const v = await mandarEmDobro(d!.token);
      expect(limpa(v.feito!.texto)).toMatch(c.feito);
      expect(v.feito!.desfazer).toBeUndefined();
      expect(await vale()).toEqual(antes);
      const uso = await prisma.iaUso.findFirst({ where: { ferramentas: { has: `desfazer:${c.tipo}` }, NOT: { ferramentas: { has: "repetida" } } } });
      expect([uso.sucesso, limpa(uso.pergunta).startsWith("Desfeito pelo chat: "), uso.origem]).toEqual([true, true, "chat_acao"]);
      // Uma vez só
      expect(await mandar(d!.token)).toMatchObject({ status: 409, erro: "Esta ação já foi desfeita." });
      expect(await vale()).toEqual(antes);
    });
  });

  it("todo tipo de ação ou tem Desfazer provado aqui, ou diz no cartão por que não tem", () => {
    const provados = new Set([...FINANCEIRO, ...OPERACAO].map((c) => c.tipo));
    const semProva = TIPOS_ACAO.filter((t) => !provados.has(t) && !SEM_DESFAZER[t]);
    // O gêmeo do outro lado usa o mesmo caminho (lado: receber)
    expect(semProva).toEqual(["trocar_conta_receber", "anexar_receber"]);
    expect(TIPOS_ACAO.filter((t) => provados.has(t) && SEM_DESFAZER[t])).toEqual([]);
  });

  it.each([
    ["comentar_os", "osComentario", "preparar_comentario", { os: "OS-106", texto: "Levar a escada" }],
    ["nova_visita", "atividadeOs", "preparar_visita", { os: "OS-106", tecnico: "Bruno", data: "2026-12-18", hora: "10:00" }],
    ["despesa_os", "despesaCampo", "preparar_despesa_os", { os: "OS-103", valor: 45, categoria: "ESTACIONAMENTO", quemPagou: "COLABORADOR" }],
  ] as const)("%s: o histórico falhou depois de gravar; o cartão diz o que foi feito e o Confirmar de novo não repete", async (tipo, tabela, ferramenta, entrada) => {
    await montar("operacao");
    const p = await propor({ ferramenta, entrada });
    const antes = await prisma[tabela].count();
    await prisma.$executeRawUnsafe(`CREATE OR REPLACE FUNCTION "${SCHEMA}".historico_falha() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'historico fora'; END $$`);
    await prisma.$executeRawUnsafe(`CREATE TRIGGER historico_falha BEFORE INSERT ON "${SCHEMA}".os_historico FOR EACH ROW WHEN (NEW.acao = 'Frivo IA') EXECUTE FUNCTION "${SCHEMA}".historico_falha()`);
    const aviso = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const r = await mandar(p.token, tipo === "despesa_os" ? PNG : undefined);
      expect(r.status, r.erro).toBe(200);
      expect(await mandar(p.token, tipo === "despesa_os" ? PNG : undefined)).toMatchObject({ status: 409, erro: "Esta proposta já foi confirmada." });
      expect(await prisma[tabela].count()).toBe(antes + 1);
      expect(aviso.mock.calls.some(([m]) => String(m).includes("a ação foi gravada, mas o histórico"))).toBe(true);
    } finally {
      aviso.mockRestore();
      await prisma.$executeRawUnsafe(`DROP TRIGGER historico_falha ON "${SCHEMA}".os_historico`);
    }
  });

  describe("quando não desfaz", () => {
    beforeEach(() => montar("financeiro"));
    const vencimento = { ferramenta: "preparar_vencimento", entrada: { lado: "pagar", quem: "Enel", data: "2026-12-22" } };
    const feitoDe = async () => { const r = await mandar((await propor(vencimento)).token); return r.feito!.desfazer!.token; };

    it("alguém mexeu no registro no meio-tempo: recusa e deixa como está", async () => {
      const token = await feitoDe();
      await prisma.contaPagar.update({ where: { id: "p2" }, data: { dataVencimento: new Date("2026-12-28T00:00:00Z") } });
      const antes = await vale();
      const r = await mandar(token);
      expect([r.status, r.erro]).toEqual([409, "O registro mudou depois da confirmação. Confira na tela antes de desfazer."]);
      expect(await vale()).toEqual(antes);
    });

    it("venceu, é de outra pessoa ou de outra empresa, ou foi adulterado: nada muda", async () => {
      const token = await feitoDe();
      const antes = await vale();
      entrar("financeiro");
      expect((await mandar(token)).status).toBe(400);
      entrar("dono", undefined, "e2");
      expect((await mandar(token)).status).toBe(400);
      entrar("dono");
      expect((await mandar(`${token.slice(0, -3)}abc`)).status).toBe(400);
      vi.setSystemTime(new Date(AGORA.getTime() + 31 * 60_000));
      const r = await mandar(token);
      expect([r.status, r.erro.includes("Desfazer")]).toEqual([410, true]);
      expect(await vale()).toEqual(antes);
    });

    it("permissão tirada depois: 403, e a tela continua sendo quem manda", async () => {
      const token = await feitoDe();
      const antes = await vale();
      const sem: Permissoes = { ...permissoesTotais(), financeiro: { visualizar: true } };
      sessao.atual.user = { ...sessao.atual.user, role: "OPERADOR", permissoes: sem };
      expect((await mandar(token)).status).toBe(403);
      expect(await vale()).toEqual(antes);
    });
  });

  describe("quando o botão não aparece", () => {
    it("quem abre OS sem poder excluir OS não ganha o Desfazer, e a OS fica aberta", async () => {
      await montar("operacao");
      const p = PESSOAS.gestor;
      const permissoes: Permissoes = { ...p.permissoes, ordens: { ...p.permissoes.ordens, excluir: false } };
      entrar("gestor", permissoes);
      const r = await mandar((await propor(OPERACAO[0], "gestor", { ...ctxDe("gestor"), permissoes })).token);
      expect(r.status, r.erro).toBe(200);
      expect(r.feito!.desfazer).toBeUndefined();
    });

    // Pacote AN: o escopo do técnico (#2122) vale também aqui. No app, a mudança de visita não se confirma pelo chat
    it("o técnico não muda a visita pelo chat: nada é gravado e não há o que desfazer", async () => {
      await montar("operacao");
      entrar("tecnico");
      sessao.atual.user.tecnicoId = "t1";
      const antes = await vale();
      const r = await mandar((await propor({ ferramenta: "preparar_agendamento", entrada: { os: "OS-106", data: "2026-12-18", hora: "14:00" } }, "tecnico")).token);
      expect(r.status, r.erro).toBe(403);
      expect(r.feito).toBeUndefined();
      expect(await vale()).toEqual(antes);
    });

    it("conta que não tinha banco: a volta não seria exata", async () => {
      await montar("financeiro");
      const r = await mandar((await propor({ ferramenta: "preparar_mudanca_conta", entrada: { acao: "trocar_banco", lado: "pagar", contas: ["CP-p3"], contaBancaria: "Itaú" } })).token);
      expect(r.status, r.erro).toBe(200);
      expect(r.feito!.desfazer).toBeUndefined();
    });

    it("estorno e comentário: sem Desfazer, e o cartão avisa antes", async () => {
      await montar("financeiro");
      const r = await mandar((await propor({ ferramenta: "preparar_estorno", entrada: { lado: "pagar", quem: "Frigelar", motivo: "Lancei errado" } })).token);
      expect(r.status, r.erro).toBe(200);
      expect(r.feito!.desfazer).toBeUndefined();
      expect(SEM_DESFAZER.estornar_pagar).toMatch(/^Sem Desfazer: /);
    });
  });
});
