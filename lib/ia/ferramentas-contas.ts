/**
 * Frivo IA, tarefas pelo chat (grupo 1): contas a pagar e a receber. Lançar despesa (à vista, já paga, parcelada ou que
 * se repete), informar pagamento e recebimento (uma, várias ou parte), estornar, alterar o vencimento e achar um
 * lançamento. As mesmas garantias de lib/ia/ferramentas-acoes: aqui nada grava; a proposta vai selada para o cartão, e o
 * Confirmar grava pela rota da tela (app/api/ia/acoes/executar-contas).
 *
 * - A permissão é a da tela, por lado: a pagar = Fluxo de caixa, a receber = Contas a receber. O perfil técnico nunca recebe.
 * - As recusas são as do financeiro (lib/financeiro/acoes-lote e vizinhos): o que a tela recusa não vira cartão.
 * - Valor só o que a pessoa disse ou o que está gravado na conta; a divisão em parcelas é a do financeiro.
 */
import { semAcento } from "@/lib/listagem";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { chaveDiaBR } from "@/lib/fuso";
import { formatarMoeda } from "@/lib/utils";
import { diaBR, lista, podeCtx, t, textoCurto, type ContextoIA, type Ferramenta, type Requisito } from "@/lib/ia/base";
import { nivelBloqueia, selar, type ResultadoAcao as Proposta } from "@/lib/ia/ferramentas-acoes";
import { acharContas, carregarContas, citados, hrefConta, LADOS, listaDeContas, mesmoNumero, rotuloConta, type ContaAchada, type Lado, type Pendencia } from "@/lib/ia/achar-conta-server";
import { motivoLotePagar, motivoLoteReceber, empurrarDiaCivil } from "@/lib/financeiro/acoes-lote";
import { diaValido, dividirEmParcelas, MAX_PARCELAS, motivoParcialComBoleto } from "@/lib/financeiro/parcelas";
import { motivoNaoParcelarDespesa } from "@/lib/financeiro/nova-despesa";
import { motivoRepeticao, regraDaEntrada } from "@/lib/financeiro/recorrencia-receber-server";
import { ocorrenciasDaRegra } from "@/lib/financeiro/recorrencia";
import { contaPadraoDaEmpresa } from "@/lib/financeiro/conta-padrao";
import { rotuloDoCentro } from "@/lib/financeiro/centros-custo";
import { baixaFutura } from "@/lib/financeiro/baixa-futura";
import { motivoNaoEstornarPagamento } from "@/lib/financeiro/pagamento-pagar";
import { motivoNaoEstornar } from "@/lib/financeiro/perda-estorno";
import { baixasConciliadas } from "@/lib/financeiro/conciliacao-guarda";
import { categoriasDeFolha, semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";
import { LISTA_PAGAR, LISTA_RECEBER } from "@/lib/financeiro/painel-links";
import { corpoDoPagamento, motivoEncargosRecebimento, motivoValorPagamento } from "@/lib/financeiro/detalhe-lancamento";
import { sugestaoEncargos } from "@/lib/financeiro/cobranca-encargos";
import { encargosPorMeio } from "@/lib/financeiro/cobranca-encargos-server";
import { feriadosDaEmpresa } from "@/lib/atendimento/prazo-server";
import { recebimentoRecente, semImportadas } from "@/lib/financeiro/confirmacao-pagamento";

type ResultadoAcao = Proposta | Pendencia;

export const FORMAS = ["PIX", "BOLETO", "TRANSFERENCIA", "DINHEIRO", "CARTAO", "CHEQUE"] as const;
export const ROTULO_FORMA: Record<string, string> = { PIX: "Pix", BOLETO: "Boleto", TRANSFERENCIA: "Transferência", DINHEIRO: "Dinheiro", CARTAO: "Cartão", CHEQUE: "Cheque" };
/** As contas citadas uma a uma no cartão; o resto vira "e mais N" */
const MAX_NO_CARTAO = 6;

export const PERMISSAO: Record<Lado, Requisito> = { pagar: ["financeiro", "fluxoCaixa"], receber: ["financeiro", "contasReceber"] };
export const semPermissao = (ctx: ContextoIA, lado: Lado): Pendencia | null =>
  podeCtx(ctx, ...PERMISSAO[lado]) ? null : { erro: `O perfil não dá acesso a alterar as contas a ${lado}.` };

export const dia = z.string().refine(diaValido, "Data no formato AAAA-MM-DD");
export const valorZ = z.number().positive("Valor maior que zero").max(9_999_999_999.99).refine((v) => Math.abs(Math.round(v * 100) - v * 100) < 1e-6, "Valor com mais de duas casas decimais");
const cent = (n: number) => Math.round(n * 100);
const hojeDe = (ctx: ContextoIA) => chaveDiaBR(ctx.agora ?? new Date());
export const dividir = (contas: ContaAchada[], linha: (c: ContaAchada) => string) => {
  const mostra = contas.length > MAX_NO_CARTAO ? contas.slice(0, MAX_NO_CARTAO - 1) : contas;
  return [...mostra.map(linha), ...(mostra.length < contas.length ? [`E mais ${contas.length - mostra.length} contas`] : [])];
};
export const registros = (contas: ContaAchada[]) => contas.slice(0, MAX_NO_CARTAO).map((c) => ({ rotulo: c.numero, href: hrefConta(c) }));

/* ───────── a conta bancária ───────── */

export const contasBancarias = (ctx: ContextoIA) => prisma.contaBancaria.findMany({ where: { empresaId: ctx.empresaId, ativo: true }, orderBy: [{ padrao: "desc" }, { nome: "asc" }], select: { id: true, nome: true, banco: true } });

export async function acharBanco(dita: string, ctx: ContextoIA): Promise<{ banco: { id: string; nome: string } } | Pendencia> {
  const todas = await contasBancarias(ctx);
  const achadas = citados(dita, todas, (c) => [c.nome, c.banco ?? ""].filter(Boolean));
  if (achadas.length === 1) return { banco: achadas[0] };
  if (achadas.length > 1) return { escolher: "conta bancária", opcoes: achadas.slice(0, 6).map((c) => c.nome) };
  return { erro: `Nenhuma conta bancária ativa com "${t(dita, 60)}". Cadastradas: ${todas.map((c) => c.nome).slice(0, 6).join(", ") || "nenhuma"}.` };
}

/** Sem conta bancária na conta, na fala nem padrão: a pessoa diz qual (ou cadastra a primeira) */
async function faltaBanco(lado: Lado, ctx: ContextoIA): Promise<Pendencia> {
  const todas = await contasBancarias(ctx);
  if (!todas.length) return { erro: "Nenhuma conta bancária cadastrada. Cadastre em Contas financeiras." };
  return { faltando: `${lado === "pagar" ? "de qual conta saiu" : "em qual conta entrou"} o dinheiro (${todas.map((c) => c.nome).slice(0, 6).join(", ")})` };
}

export const nomeDoBanco = async (id: string, ctx: ContextoIA) =>
  (await prisma.contaBancaria.findFirst({ where: { id, empresaId: ctx.empresaId }, select: { nome: true } }))?.nome ?? "conta não encontrada";

/* ───────── Nova despesa ───────── */

const entradaDespesa = z.object({
  fornecedor: textoCurto(120).optional(),
  descricao: textoCurto(200).optional(),
  valor: valorZ.optional(),
  vencimento: dia.optional(),
  paga: z.boolean().optional(),
  dataPagamento: dia.optional(),
  forma: z.enum(FORMAS).optional(),
  conta: textoCurto(120).optional(),
  categoria: textoCurto(120).optional(),
  centroCusto: textoCurto(120).optional(),
  /** A data, ou só o mês (AAAA-MM), que vale pelo dia 1 */
  competencia: z.string().transform((v) => (/^\d{4}-\d{2}$/.test(v) ? `${v}-01` : v)).pipe(dia).optional(),
  parcelas: z.number().int().min(1).max(MAX_PARCELAS).optional(),
  valorDaParcela: z.boolean().optional(),
  repetirVezes: z.number().int().min(1).max(120).optional(),
  repetirCada: z.enum(["SEMANA", "MES", "ANO"]).optional(),
}).strict();

/** Quem recebe: o fornecedor do cadastro. Fora do cadastro, a despesa vai sem fornecedor, com o nome na descrição */
export async function acharFornecedor(dito: string, ctx: ContextoIA) {
  const todos = await prisma.fornecedor.findMany({
    where: { empresaId: ctx.empresaId, ativo: true, perfilFornecedor: true }, take: 5000, orderBy: { nome: "asc" },
    select: { id: true, nome: true, categoriaPadraoId: true, centroCustoPadrao: { select: { id: true, nome: true, codigo: true, ativo: true } }, cliente: { select: { nomeFantasia: true } } },
  });
  return citados(dito, todos, (f) => [f.nome, f.cliente?.nomeFantasia ?? ""].filter(Boolean));
}

/** A categoria dita; sem dizer, a padrão do fornecedor ou a da última despesa dele. A de folha só para quem pode ver */
export async function acharCategoria(dita: string | undefined, fornecedor: { id: string; categoriaPadraoId: string | null } | null, ctx: ContextoIA):
  Promise<{ categoria: { id: string; nome: string } | null; origem?: string } | Pendencia> {
  const folha = semFolhaPara(ctx) ? await categoriasDeFolha(ctx.empresaId) : [];
  const todas = (await prisma.categoriaFinanceira.findMany({
    where: { empresaId: ctx.empresaId, ativo: true, grupo: false, OR: [{ tipo: "DESPESA" }, { tipo: null }] }, orderBy: { nome: "asc" }, select: { id: true, nome: true },
  })).filter((c) => !folha.includes(c.id));
  if (dita) {
    const achadas = citados(dita, todas, (c) => [c.nome]);
    if (achadas.length === 1) return { categoria: achadas[0] };
    if (achadas.length > 1) return { escolher: "categoria", opcoes: achadas.slice(0, 6).map((c) => c.nome) };
    return { erro: `Nenhuma categoria de despesa com "${t(dita, 60)}".` };
  }
  if (!fornecedor) return { categoria: null };
  const padrao = todas.find((c) => c.id === fornecedor.categoriaPadraoId);
  if (padrao) return { categoria: padrao, origem: "a padrão do fornecedor" };
  const ultima = await prisma.contaPagar.findFirst({
    where: { empresaId: ctx.empresaId, fornecedorId: fornecedor.id, categoriaId: { in: todas.map((c) => c.id) }, status: { not: "CANCELADO" } },
    orderBy: { criadoEm: "desc" }, select: { categoriaId: true },
  });
  const usada = todas.find((c) => c.id === ultima?.categoriaId);
  return usada ? { categoria: usada, origem: "a da última despesa do fornecedor" } : { categoria: null };
}

/** O centro de custo dito; sem dizer, o padrão do fornecedor */
async function acharCentro(dito: string | undefined, padrao: { id: string; nome: string; codigo: string | null; ativo: boolean } | null | undefined, ctx: ContextoIA):
  Promise<{ centro: { id: string; nome: string; codigo: string | null } | null; origem?: string } | Pendencia> {
  if (!dito) return padrao?.ativo ? { centro: padrao, origem: "o padrão do fornecedor" } : { centro: null };
  const todos = await prisma.centroCusto.findMany({ where: { empresaId: ctx.empresaId, ativo: true }, orderBy: { nome: "asc" }, select: { id: true, nome: true, codigo: true } });
  const achados = citados(dito, todos, (c) => [c.nome, c.codigo ?? ""].filter(Boolean));
  if (achados.length === 1) return { centro: achados[0] };
  if (achados.length > 1) return { escolher: "centro de custo", opcoes: achados.slice(0, 6).map(rotuloDoCentro) };
  return { erro: `Nenhum centro de custo com "${t(dito, 60)}". Cadastrados: ${todos.slice(0, 6).map(rotuloDoCentro).join(", ") || "nenhum"}.` };
}

const UNIDADE = { SEMANA: "semana", MES: "mês", ANO: "ano" } as const;

async function prepararDespesa(i: z.infer<typeof entradaDespesa>, ctx: ContextoIA): Promise<ResultadoAcao> {
  if (!i.valor) return { faltando: "o valor da despesa" };
  const { valor } = i, hoje = hojeDe(ctx);
  const parcelas = (i.parcelas ?? 1) > 1 ? i.parcelas! : 0;
  const vezes = (i.repetirVezes ?? 1) > 1 ? i.repetirVezes! : 0;
  if (parcelas && vezes) return { erro: "Parcelar e repetir não se combinam: vale um dos dois." };
  if (i.paga && (parcelas || vezes)) return { erro: "Despesa parcelada ou que se repete é lançada em aberto. Depois, informe o pagamento de cada conta." };
  const pagaEm = i.paga ? i.dataPagamento ?? hoje : null;
  if (pagaEm && baixaFutura(pagaEm, hoje)) return { erro: "A data do pagamento ainda não chegou: lance a despesa em aberto, com o vencimento." };
  const vencimento = i.vencimento ?? pagaEm;
  if (!vencimento) return { faltando: `o vencimento${parcelas ? " da primeira parcela" : vezes ? " da primeira conta" : i.paga === undefined ? " ou se já foi paga" : ""}` };

  let fornecedor: Awaited<ReturnType<typeof acharFornecedor>>[number] | null = null;
  const avisos: string[] = [];
  if (!i.descricao && !i.fornecedor) return { faltando: "do que é a despesa" };
  let descricao = i.descricao ?? "";
  if (i.fornecedor) {
    const achados = await acharFornecedor(i.fornecedor, ctx);
    if (achados.length > 1) return { escolher: "fornecedor", opcoes: achados.slice(0, 6).map((f) => f.nome) };
    fornecedor = achados[0] ?? null;
    if (!fornecedor) {
      avisos.push(`"${t(i.fornecedor, 60)}" não está nos fornecedores: a despesa vai sem fornecedor, com o nome na descrição.`);
      if (descricao && !semAcento(descricao).includes(semAcento(i.fornecedor))) descricao = `${descricao} (${i.fornecedor})`;
    }
  }
  // Sem dizer do que é: o nome de quem recebe
  descricao ||= fornecedor?.nome ?? i.fornecedor!;
  const cat = await acharCategoria(i.categoria, fornecedor, ctx);
  if (!("categoria" in cat)) return cat;
  const cc = await acharCentro(i.centroCusto, fornecedor?.centroCustoPadrao, ctx);
  if (!("centro" in cc)) return cc;
  const { centro } = cc;
  const competencia = i.competencia ?? pagaEm ?? (vezes ? vencimento : hoje);
  let banco: { id: string; nome: string } | null = null;
  if (i.conta) {
    const b = await acharBanco(i.conta, ctx);
    if (!("banco" in b)) return b;
    banco = b.banco;
  } else {
    const id = await contaPadraoDaEmpresa(ctx.empresaId);
    if (id) banco = { id, nome: await nomeDoBanco(id, ctx) };
  }
  if (pagaEm && !banco) return faltaBanco("pagar", ctx);

  const total = parcelas && i.valorDaParcela ? cent(valor) * parcelas / 100 : valor;
  const plano = parcelas ? dividirEmParcelas(total, parcelas, vencimento) : null;
  const motivoPlano = plano && motivoNaoParcelarDespesa(total, plano);
  if (motivoPlano) return { erro: motivoPlano };
  const repeticao = vezes ? { unidade: i.repetirCada ?? "MES" as const, passo: 1, ocorrencias: vezes, primeiroVencimento: vencimento } : null;
  const regra = repeticao && regraDaEntrada(repeticao, vencimento);
  const motivoRegra = regra && motivoRepeticao(regra, descricao, total);
  if (motivoRegra) return { erro: motivoRegra };

  // O que já está lançado: a mesma despesa (vira aviso) ou, na já paga, a conta em aberto que talvez seja a dela
  if (i.fornecedor || fornecedor) {
    const doMesmo = citados(fornecedor?.nome ?? i.fornecedor!, await carregarContas(ctx, "pagar", "todas"), (c) => c.nomes).filter((c) => c.status !== "CANCELADO");
    const aberta = pagaEm ? doMesmo.find((c) => c.saldo > 0 && cent(c.saldo) === cent(total)) : undefined;
    const igual = doMesmo.find((c) => c.vencimento === (plano?.[0].vencimento ?? vencimento) && cent(c.total) === cent(plano?.[0].valor ?? total));
    if (aberta) avisos.push(`Já existe em aberto: ${rotuloConta(aberta)}. Se for a mesma, informe o pagamento dela.`);
    else if (igual) avisos.push(`Já existe uma despesa igual: ${rotuloConta(igual)}.`);
  }
  if (!cat.categoria) avisos.push("Sem categoria: a despesa fica fora das categorias dos relatórios.");
  if (!pagaEm && vencimento < hoje) avisos.push("O vencimento já passou: a conta entra vencida.");

  const corpo = {
    ...(fornecedor && { fornecedorId: fornecedor.id }), descricao, valorTotal: total, dataVencimento: vencimento, dataCompetencia: competencia,
    ...(cat.categoria && { categoriaId: cat.categoria.id }), ...(centro && { centroCustoId: centro.id }), ...(banco && { contaBancariaId: banco.id }), ...(i.forma && { formaPagamento: i.forma }),
    ...(plano && { parcelas: plano }), ...(repeticao && { repeticao }),
  };
  const ultima = regra ? ocorrenciasDaRegra(regra).at(-1)?.vencimento : null;
  return selar(ctx, "criar_despesa", { conta: corpo, ...(pagaEm && { pagamento: { valor: total, dataPagamento: pagaEm, contaBancariaId: banco!.id, ...(i.forma && { formaPagamento: i.forma }) } }) },
    pagaEm ? "Nova despesa, já paga" : "Nova despesa", [
      // A ordem dos campos é a da tela Nova despesa
      `Fornecedor: ${fornecedor?.nome ?? "não informado"}`,
      `Competência: ${diaBR(competencia)}${vezes ? " na primeira conta" : ""}`,
      `Descrição: ${t(descricao, 160)}`,
      `Valor: ${formatarMoeda(total)}${vezes ? " em cada conta" : ""}`,
      `Categoria: ${cat.categoria ? `${cat.categoria.nome}${cat.origem ? ` (${cat.origem})` : ""}` : "não informada"}`,
      ...(centro ? [`Centro de custo: ${rotuloDoCentro(centro)}${cc.origem ? ` (${cc.origem})` : ""}`] : []),
      ...(plano ? [`Parcelas: ${plano.length}, ${plano.length <= 4 ? plano.map((p) => `${formatarMoeda(p.valor)} em ${diaBR(p.vencimento)}`).join("; ") : `de ${formatarMoeda(plano.at(-1)!.valor)}, de ${diaBR(plano[0].vencimento)} a ${diaBR(plano.at(-1)!.vencimento)}`}`] : []),
      ...(repeticao ? [`Repete: ${vezes} vezes, uma por ${UNIDADE[repeticao.unidade]}, de ${diaBR(vencimento)}${ultima ? ` a ${diaBR(ultima)}` : ""}`] : []),
      ...(!plano && !repeticao && !pagaEm ? [`Vencimento: ${diaBR(vencimento)}`] : []),
      ...(pagaEm ? [`Pagamento: ${diaBR(pagaEm)}`] : []),
      `Forma: ${i.forma ? ROTULO_FORMA[i.forma] : "a definir"}`,
      `Conta de pagamento: ${banco?.nome ?? "não informada"}`,
    ], avisos);
}

/* ───────── Informar pagamento e recebimento ───────── */

export const busca = { lado: z.enum(LADOS), contas: z.array(textoCurto(30)).min(1).max(50).optional(), quem: textoCurto(120).optional(), valor: valorZ.optional() };
const entradaBaixa = z.object({ ...busca, lado: busca.lado.optional(), data: dia.optional(), forma: z.enum(FORMAS).optional(), contaBancaria: textoCurto(120).optional(), juros: valorZ.optional(), multa: valorZ.optional(), desconto: valorZ.optional(), descricao: textoCurto(120).optional() }).strict();

const motivoDaAcao = (lado: Lado, acao: "baixar" | "vencimento", c: ContaAchada, p?: { modo: "data"; data: string } | { modo: "dias"; dias: number }, banco?: string | null) =>
  (lado === "pagar" ? motivoLotePagar(acao, c.regra, p, banco) : motivoLoteReceber(acao, c.regra, p, banco));

/** As que a regra deixa e as que ficam de fora, com o motivo (o mesmo da tela) */
export function separar(contas: ContaAchada[], motivo: (c: ContaAchada) => string | null): { entram: ContaAchada[]; avisos: string[] } | Pendencia {
  const fora = contas.map((c) => ({ c, m: motivo(c) })).filter((x) => x.m);
  if (fora.length === contas.length) {
    return { erro: fora.length === 1 ? `${fora[0].c.numero}: ${fora[0].m}` : fora.slice(0, 5).map((x) => `${x.c.numero}: ${x.m}`).join(" "), listas: [listaDeContas("Contas citadas", contas)] };
  }
  return { entram: contas.filter((c) => !fora.some((x) => x.c.id === c.id)), avisos: fora.slice(0, 2).map((x) => `${x.c.numero} fica de fora. ${x.m}`).concat(fora.length > 2 ? [`Mais ${fora.length - 2} contas ficam de fora.`] : []) };
}

/** O cliente recebe a confirmação por e-mail quando a conta é quitada (configuração da empresa e do cliente) */
async function avisaCliente(ids: string[], data: string, ctx: ContextoIA) {
  if (!recebimentoRecente(data)) return false;
  const cfg = await prisma.emailConfig.findUnique({ where: { empresaId: ctx.empresaId }, select: { notifConfirmacaoPagamento: true } });
  if (!cfg?.notifConfirmacaoPagamento) return false;
  return !!(await prisma.contaReceber.findFirst({ where: { empresaId: ctx.empresaId, id: { in: await semImportadas(ids) }, cliente: { emailReceberConfirmacoes: true } }, select: { id: true } }));
}

async function prepararBaixa(i: z.infer<typeof entradaBaixa> & { lado: Lado }, ctx: ContextoIA): Promise<ResultadoAcao> {
  const { lado } = i;
  const hoje = hojeDe(ctx);
  const data = i.data ?? hoje;
  const palavra = lado === "pagar" ? "pagamento" : "recebimento";
  if (baixaFutura(data, hoje)) return { erro: `A data do ${palavra} ainda não chegou: a conta fica em aberto até o dia.` };
  // Na busca vale o que abate a conta: o dinheiro sem os juros e a multa, e com o desconto de volta
  const daConta = i.valor ? (cent(i.valor) - cent(i.juros ?? 0) - cent(i.multa ?? 0) + cent(i.desconto ?? 0)) / 100 : undefined;
  const a = await acharContas({ ...i, valor: daConta && daConta > 0 ? daConta : i.valor }, ctx, "aberta");
  if (!("contas" in a)) return a;
  // Só o valor não diz de quem é o dinheiro
  if (!i.contas?.length && !i.quem && !i.descricao) return { escolher: "conta", opcoes: a.contas.map((c) => rotuloConta(c)), listas: [listaDeContas("Contas com esse valor", a.contas)] };
  let banco: { id: string; nome: string } | null = null;
  if (i.contaBancaria) {
    const b = await acharBanco(i.contaBancaria, ctx);
    if (!("banco" in b)) return b;
    banco = b.banco;
  } else if (a.contas.some((c) => !c.contaBancariaId)) {
    const id = await contaPadraoDaEmpresa(ctx.empresaId);
    if (id) banco = { id, nome: await nomeDoBanco(id, ctx) };
  }
  const s = separar(a.contas, (c) => motivoDaAcao(lado, "baixar", { ...c, regra: { ...c.regra, contaBancariaId: "x" } }));
  if (!("entram" in s)) return s;
  const contas = s.entram;
  if (!banco && contas.some((c) => !c.contaBancariaId)) return faltaBanco(lado, ctx);
  const ids = [...new Set(contas.map((c) => c.contaBancariaId!))];
  const linhaBanco = `Conta de ${palavra}: ${banco ? banco.nome : ids.length === 1 ? await nomeDoBanco(ids[0], ctx) : "a de cada conta"}`;
  const avisos = [...s.avisos];
  if (contas.some((c) => c.boletoEmitido)) avisos.push("Boleto emitido: o banco continua cobrando até o boleto ser cancelado.");
  const tipo = lado === "pagar" ? "baixar_pagar" as const : "baixar_receber" as const;
  const titulo = lado === "pagar" ? "Informar pagamento" : "Informar recebimento";

  if (contas.length > 1) {
    if (i.juros || i.multa || i.desconto) return { erro: "Juros, multa e desconto entram em uma conta por vez. Em qual delas, e quanto?", listas: [listaDeContas("Contas citadas", contas)] };
    const total = contas.reduce((x, c) => x + cent(c.saldo), 0) / 100;
    if (i.valor && cent(i.valor) !== cent(total)) return { erro: `As ${contas.length} contas somam ${formatarMoeda(total)}, e o valor dito é ${formatarMoeda(i.valor)}. Informe uma conta por vez.`, listas: [listaDeContas("Contas citadas", contas)] };
    if (lado === "receber" && await avisaCliente(contas.map((c) => c.id), data, ctx)) avisos.push("Os clientes recebem o e-mail de confirmação do pagamento.");
    return selar(ctx, tipo, { total, lote: { acao: "baixar", ids: contas.map((c) => c.id), data, ...(i.forma && { formaPagamento: i.forma }), ...(banco && { contaBancariaId: banco.id }) } },
      `${titulo} de ${contas.length} contas`, [
        ...dividir(contas, (c) => `${c.numero}, ${t(c.quem || c.descricao, 60)}: ${formatarMoeda(c.saldo)}`),
        `Data: ${diaBR(data)}`, `Forma: ${i.forma ? ROTULO_FORMA[i.forma] : "a definir"}`, linhaBanco, `Total: ${formatarMoeda(total)}`,
      ], avisos, registros(contas));
  }

  const c = contas[0];
  const e = { juros: i.juros ?? 0, multa: i.multa ?? 0, desconto: i.desconto ?? 0 };
  const comEncargos = e.juros + e.multa + e.desconto > 0;
  const quitacao = (cent(c.saldo) + cent(e.juros) + cent(e.multa) - cent(e.desconto)) / 100;
  // O valor dito é o dinheiro que entrou ou saiu. O que abate a conta é ele sem os juros e a multa, e com o desconto de volta
  const total = i.valor ?? quitacao;
  const abate = (cent(total) - cent(e.juros) - cent(e.multa) + cent(e.desconto)) / 100;
  const passa = (cent(abate) - cent(c.saldo)) / 100;
  const citada = { listas: [listaDeContas("Conta citada", [c])] };
  if (comEncargos && passa !== 0 && (passa > 0 || lado === "pagar" || e.desconto > 0 || abate <= 0)) {
    const ditos = [["juros", e.juros], ["multa", e.multa], ["desconto", e.desconto]].filter(([, v]) => v).map(([nome, v]) => `${formatarMoeda(Number(v))} de ${nome}`).join(" e ");
    return { erro: `${c.numero} tem ${formatarMoeda(c.saldo)} em aberto. Com ${ditos}, o total é ${formatarMoeda(quitacao)}, e o valor dito é ${formatarMoeda(total)}. Qual foi o valor?`, ...citada };
  }
  if (passa > 0) return { erro: `${c.numero} tem ${formatarMoeda(c.saldo)} em aberto, e o valor dito passa ${formatarMoeda(passa)}. Foi juros ou multa?`, ...citada };
  const invalido = lado === "pagar" ? motivoValorPagamento(abate, e, c.saldo) : motivoEncargosRecebimento(abate, { ...e, tarifa: 0 });
  if (invalido) return { erro: invalido, ...citada };
  const parcial = passa < 0;
  const comBoleto = parcial && lado === "receber" ? motivoParcialComBoleto(c.regra as Parameters<typeof motivoParcialComBoleto>[0], abate) : null;
  if (comBoleto) return { erro: comBoleto, ...citada };
  if (!parcial && lado === "receber" && await avisaCliente([c.id], data, ctx)) avisos.push("O cliente recebe o e-mail de confirmação do pagamento.");
  const forma = i.forma ?? c.formaPagamento;
  if (lado === "receber" && !comEncargos) avisos.push(...await combinadoNaConta(c, abate, data, forma, ctx));
  const bancoId = banco?.id ?? c.contaBancariaId!;
  const ditos = { ...(e.juros && { juros: e.juros }), ...(e.multa && { multa: e.multa }), ...(e.desconto && { desconto: e.desconto }) };
  const pago = corpoDoPagamento(abate, e);
  const corpo = lado === "pagar"
    ? { valor: pago.valor, dataPagamento: data, contaBancariaId: bancoId, ...(forma && { formaPagamento: forma }), ...(pago.jurosMulta && { jurosMulta: pago.jurosMulta }), ...(pago.multa && { multa: pago.multa }), ...(pago.desconto && { desconto: pago.desconto }) }
    : { valor: abate, data, contaBancariaId: bancoId, ...(forma && { formaPagamento: forma }), ...ditos };
  return selar(ctx, tipo, { contaId: c.id, numero: c.numero, corpo, valor: total, resta: parcial ? -passa : 0 }, titulo, [
    `Conta: ${c.numero}, ${t(c.quem || c.descricao, 80)}`,
    ...(c.quem && c.descricao ? [`Descrição: ${t(c.descricao, 120)}`] : []),
    // Daqui para baixo, a ordem dos campos é a da tela Informar pagamento e recebimento
    `Data: ${diaBR(data)}`, `Forma: ${forma ? ROTULO_FORMA[forma] : "a definir"}`, linhaBanco,
    `Valor: ${formatarMoeda(abate)}`,
    ...(e.juros ? [`Juros: ${formatarMoeda(e.juros)}`] : []), ...(e.multa ? [`Multa: ${formatarMoeda(e.multa)}`] : []), ...(e.desconto ? [`Desconto: ${formatarMoeda(e.desconto)}`] : []),
    ...(comEncargos ? [`Total ${lado === "pagar" ? "pago" : "recebido"}: ${formatarMoeda(total)}`] : []),
    parcial ? `Em aberto: ${formatarMoeda(-passa)} (antes: ${formatarMoeda(c.saldo)})` : `Situação: ${lado === "pagar" ? "Paga" : "Recebida"} (antes: Em aberto)`,
  ], avisos, registros([c]));
}

/** O que a tela sugere e a pessoa não disse: a multa e os juros da empresa, no atraso, e o desconto combinado até o vencimento. Só avisa */
async function combinadoNaConta(c: ContaAchada, valor: number, data: string, forma: string | null, ctx: ContextoIA): Promise<string[]> {
  if (!c.vencimento) return [];
  if (data <= c.vencimento) {
    const x = await prisma.contaReceber.findFirst({ where: { id: c.id, empresaId: ctx.empresaId }, select: { descontoAntecipado: true } });
    const desconto = Number(x?.descontoAntecipado ?? 0);
    return desconto > 0 ? [`Desconto combinado até o vencimento: ${formatarMoeda(desconto)}. Não entrou, porque não foi dito.`] : [];
  }
  const s = sugestaoEncargos({ valor, vencimento: c.vencimento, dataRecebimento: data, forma, padrao: await encargosPorMeio(ctx.empresaId), feriados: await feriadosDaEmpresa(prisma, ctx.empresaId) });
  return s ? [`Pelo atraso de ${s.dias} ${s.dias === 1 ? "dia" : "dias"}, a empresa cobra ${formatarMoeda(s.multa)} de multa e ${formatarMoeda(s.juros)} de juros. Não entraram, porque não foram ditos.`] : [];
}

/* ───────── Estornar ───────── */

const entradaEstorno = z.object({ lado: z.enum(LADOS), conta: textoCurto(30).optional(), quem: textoCurto(120).optional(), valor: valorZ.optional(), motivo: z.string().trim().max(500).optional() }).strict();

async function prepararEstorno(i: z.infer<typeof entradaEstorno>, ctx: ContextoIA): Promise<ResultadoAcao> {
  const { lado } = i;
  const palavra = lado === "pagar" ? "pagamento" : "recebimento";
  const a = await acharContas({ lado, quem: i.quem, valor: i.valor, ...(i.conta && { contas: [i.conta] }) }, ctx, "baixada");
  if (!("contas" in a)) return a;
  const c = a.contas[0];
  let baixas = c.baixas;
  if (baixas.length > 1 && i.valor) {
    const iguais = baixas.filter((b) => cent(b.valor) === cent(i.valor!));
    if (iguais.length) baixas = iguais;
  }
  if (baixas.length > 1) return { escolher: palavra, opcoes: baixas.slice(0, 6).map((b) => `${formatarMoeda(b.valor)} em ${diaBR(b.dia)}`), listas: [listaDeContas("Conta citada", [c])] };
  const b = baixas[0] as ContaAchada["baixas"][number] | undefined;
  const linhaRegra = b && { estornadoEm: null, origem: b.origem ?? "MANUAL" };
  const motivo = lado === "pagar" ? motivoNaoEstornarPagamento(c, linhaRegra) : motivoNaoEstornar(c.regra as Parameters<typeof motivoNaoEstornar>[0], linhaRegra as Parameters<typeof motivoNaoEstornar>[1]);
  if (motivo) return { erro: `${c.numero}: ${motivo}`, listas: [listaDeContas("Conta citada", [c])] };
  if (b && (await baixasConciliadas(prisma, ctx.empresaId, lado === "pagar" ? { pagamentos: [b.id] } : { recebimentos: [b.id] })).size) {
    return { erro: `O ${palavra} da ${c.numero} está conciliado com o extrato. Desfaça a conciliação antes, na tela da conta.`, listas: [listaDeContas("Conta citada", [c])] };
  }
  if ((i.motivo ?? "").trim().length < 3) return { faltando: `o motivo do estorno da ${c.numero}` };
  const valor = b?.valor ?? c.total;
  return selar(ctx, lado === "pagar" ? "estornar_pagar" : "estornar_receber", {
    contaId: c.id, numero: c.numero, valor, corpo: { ...(b && { [lado === "pagar" ? "pagamentoId" : "recebimentoId"]: b.id }), motivo: i.motivo!.trim() },
  }, `Estornar ${palavra}`, [
    `Conta: ${c.numero}, ${t(c.quem || c.descricao, 80)}`,
    `${lado === "pagar" ? "Pagamento" : "Recebimento"}: ${formatarMoeda(valor)}${b?.dia ? ` em ${diaBR(b.dia)}` : ""}`,
    `Motivo: ${t(i.motivo!.trim(), 160)}`,
    `Depois do estorno: ${formatarMoeda(valor)} ${lado === "pagar" ? "a pagar" : "a receber"} outra vez`,
  ], [], registros([c]));
}

/* ───────── Alterar vencimento ───────── */

const entradaVencimento = z.object({ ...busca, data: dia.optional(), dias: z.number().int().min(-730).max(730).optional() }).strict();

async function prepararVencimento(i: z.infer<typeof entradaVencimento>, ctx: ContextoIA): Promise<ResultadoAcao> {
  if (!i.data && !i.dias) return { faltando: "a nova data do vencimento" };
  const a = await acharContas(i, ctx, "aberta");
  if (!("contas" in a)) return a;
  const p = i.data ? { modo: "data" as const, data: i.data } : { modo: "dias" as const, dias: i.dias! };
  const novo = (c: ContaAchada) => (p.modo === "data" ? p.data : c.vencimento ? empurrarDiaCivil(c.vencimento, p.dias) : null);
  const s = separar(a.contas, (c) => motivoDaAcao(i.lado, "vencimento", c, p) ?? (novo(c) === c.vencimento ? "Já vence nesse dia." : null));
  if (!("entram" in s)) return s;
  const hoje = hojeDe(ctx);
  const avisos = [...s.avisos, ...(s.entram.some((c) => (novo(c) ?? hoje) < hoje) ? ["A nova data já passou: a conta fica vencida."] : [])];
  return selar(ctx, i.lado === "pagar" ? "vencimento_pagar" : "vencimento_receber", { lote: { acao: "vencimento", ids: s.entram.map((c) => c.id), vencimento: p } },
    `Alterar vencimento${s.entram.length > 1 ? ` de ${s.entram.length} contas` : ""}`, s.entram.length === 1 ? [
      `Conta: ${rotuloConta(s.entram[0]).replace(/, vence .*$/, "")}`,
      `Vencimento: ${diaBR(novo(s.entram[0]))} (antes: ${diaBR(s.entram[0].vencimento) ?? "sem data"})`,
    ] : dividir(s.entram, (c) => `${c.numero}, ${t(c.quem || c.descricao, 60)}: ${diaBR(novo(c))} (antes: ${diaBR(c.vencimento) ?? "sem data"})`), avisos, registros(s.entram));
}

/* ───────── Achar um lançamento ───────── */

const entradaProcurar = z.object({ valor: valorZ.optional(), texto: textoCurto(120).optional(), numero: textoCurto(30).optional() }).strict();

async function procurar(i: z.infer<typeof entradaProcurar>, ctx: ContextoIA) {
  if (!i.valor && !i.texto && !i.numero) return { faltando: "o valor, o nome ou o número do lançamento" };
  const lados = LADOS.filter((l) => podeCtx(ctx, "financeiro", "visualizar") && (l === "pagar" || podeCtx(ctx, "financeiro", "contasReceber")));
  const achadas = await Promise.all(lados.map(async (lado) => {
    let contas = await carregarContas(ctx, lado, "todas");
    if (i.numero) contas = contas.filter((c) => mesmoNumero(i.numero!, c.numero));
    if (i.valor) contas = contas.filter((c) => [c.total, c.saldo, ...c.baixas.map((b) => b.valor)].some((v) => cent(v) === cent(i.valor!)));
    if (i.texto) {
      const porNome = citados(i.texto, contas, (c) => c.nomes);
      contas = porNome.length ? porNome : citados(i.texto, contas, (c) => [c.descricao]);
    }
    return { lado, contas: contas.sort((a, b) => (b.vencimento ?? "").localeCompare(a.vencimento ?? "")) };
  }));
  const dito = [i.numero, i.valor && formatarMoeda(i.valor), i.texto && `"${t(i.texto, 60)}"`].filter(Boolean).join(", ");
  const listas = achadas.filter((x) => x.contas.length).map(({ lado, contas }) => lista(
    `Contas a ${lado} com ${dito}`,
    `${lado === "pagar" ? LISTA_PAGAR : LISTA_RECEBER}?periodo=todos${i.texto ? `&${lado === "pagar" ? "fornecedor" : "q"}=${encodeURIComponent(i.texto)}` : ""}`,
    contas.length, contas.map((c) => ({
      rotulo: t(c.quem || c.descricao, 80) || c.numero, valor: c.total, href: hrefConta(c),
      detalhe: [c.numero, SITUACAO[c.status] ?? null, c.vencimento ? `vence ${diaBR(c.vencimento)}` : null, t(c.descricao, 80)].filter(Boolean).join(" · "),
    })), 15, undefined, ["conta", "contas"],
  ));
  if (!listas.length) return { encontrado: false, mensagem: `Nenhum lançamento com ${dito}.` };
  return { listas };
}
const SITUACAO: Record<string, string> = {
  PENDENTE: "em aberto", VENCIDO: "vencida", PAGO_PARCIAL: "paga em parte", PAGO_TOTAL: "paga", CANCELADO: "cancelada",
  PREVISTO: "prevista", A_RECEBER: "em aberto", ATRASADO: "vencida", RECEBIDO: "recebida", PARCELADO: "parcelada", PERDA: "em perda", RENEGOCIADO: "renegociada",
};

/* ───────── o que a IA recebe ───────── */

export const PREPARA = "Só PREPARA: a pessoa confirma no cartão.";
export const LADO = { type: "string", enum: [...LADOS], description: "pagar = despesa, fornecedor; receber = cliente" };
export const BUSCA = {
  lado: LADO,
  contas: { type: "array", items: { type: "string" }, description: "Números das contas, só se a pessoa disse (ex.: CP-12)" },
  quem: { type: "string", description: "Fornecedor, cliente ou o que está escrito na conta, como a pessoa disse" },
};
export const DATA = (d: string) => ({ type: "string", description: `${d}, AAAA-MM-DD` });
export const objeto = (properties: Record<string, unknown>, required: string[]) => ({ type: "object", properties, required, additionalProperties: false });
export const UM_LADO: Requisito[] = [PERMISSAO.pagar, PERMISSAO.receber];

export const FERRAMENTAS_CONTAS: Ferramenta[] = [
  {
    nome: "preparar_despesa",
    descricao: `Prepara uma despesa (conta a pagar): em aberto, já paga, parcelada ou que se repete. ${PREPARA} Use quando a despesa ainda não está lançada ("paguei 180 no Pix para o posto, gasolina"); para dar baixa em conta que já existe, use preparar_baixa. Valor só o que o usuário disse.`,
    entrada: entradaDespesa,
    schema: objeto({
      fornecedor: { type: "string", description: "Quem recebe, como a pessoa disse" },
      descricao: { type: "string", description: "Do que é a despesa, só se a pessoa disse" },
      valor: { type: "number", description: "Valor total em reais. Na que se repete, o de cada conta" },
      vencimento: DATA("Vencimento; na parcelada ou repetida, o da primeira"),
      paga: { type: "boolean", description: "true quando a pessoa disse que já pagou" },
      dataPagamento: DATA("Quando pagou (padrão: hoje)"),
      forma: { type: "string", enum: [...FORMAS] },
      conta: { type: "string", description: "Conta bancária de onde sai, só se a pessoa disse" },
      categoria: { type: "string", description: "Categoria, só se a pessoa disse" },
      centroCusto: { type: "string", description: "Centro de custo, só se a pessoa disse" },
      competencia: DATA("Competência, só se a pessoa disse; se for o mês, AAAA-MM"),
      parcelas: { type: "integer", description: "Em quantas vezes" },
      valorDaParcela: { type: "boolean", description: "true quando o valor dito é o de cada parcela (\"10x de 150\")" },
      repetirVezes: { type: "integer", description: "Quantas contas, quando se repete (\"por 12 meses\" = 12)" },
      repetirCada: { type: "string", enum: ["SEMANA", "MES", "ANO"], description: "Padrão MES" },
    }, []),
    exige: [PERMISSAO.pagar],
    mostraValores: true,
    executar: async (i, ctx) => (await nivelBloqueia(ctx, "criar_despesa")) ?? prepararDespesa(i, ctx),
  },
  {
    nome: "preparar_baixa",
    descricao: `Prepara a baixa de contas que já existem: informar pagamento (pagar) ou recebimento (receber), de uma ou várias, no todo ou em parte. ${PREPARA} "Paguei a conta da Enel", "o Bom Preço pagou os 2750".`,
    entrada: entradaBaixa,
    schema: objeto({
      ...BUSCA,
      valor: { type: "number", description: "O dinheiro que entrou ou saiu, se a pessoa disse. Menor que o saldo, sem desconto = baixa parcial. Sem valor = a conta toda" },
      data: DATA("Quando pagou ou recebeu (padrão: hoje)"),
      forma: { type: "string", enum: [...FORMAS] },
      contaBancaria: { type: "string", description: "De onde saiu ou onde entrou, só se a pessoa disse" },
      juros: { type: "number", description: "Quanto foi de juros, se a pessoa disse" },
      multa: { type: "number", description: "Quanto foi de multa, se a pessoa disse" },
      desconto: { type: "number", description: "Quanto foi de desconto ou abatimento, se a pessoa disse" },
      descricao: { type: "string", description: "Do que é a conta, se a pessoa disse (\"aluguel\", \"mensalidade de novembro\")" },
    }, ["lado"]),
    exige: [], exigeUma: UM_LADO, mostraValores: true,
    executar: async ({ lado, ...i }, ctx) => !lado ? { faltando: "se é pagamento ou recebimento, e de quem" }
      : semPermissao(ctx, lado) ?? (await nivelBloqueia(ctx, lado === "pagar" ? "baixar_pagar" : "baixar_receber")) ?? prepararBaixa({ ...i, lado }, ctx),
  },
  {
    nome: "preparar_estorno",
    descricao: `Prepara o estorno de um pagamento ou recebimento lançado errado (a conta volta para em aberto). ${PREPARA} O motivo é obrigatório: use o que a pessoa disse ("lancei errado") ou pergunte.`,
    entrada: entradaEstorno,
    schema: objeto({
      lado: LADO, conta: { type: "string", description: "Número da conta, se a pessoa disse" }, quem: BUSCA.quem,
      valor: { type: "number", description: "Valor da baixa, se a pessoa disse" }, motivo: { type: "string", description: "O motivo, com as palavras da pessoa" },
    }, ["lado"]),
    exige: [], exigeUma: UM_LADO, mostraValores: true,
    executar: async (i, ctx) => semPermissao(ctx, i.lado) ?? (await nivelBloqueia(ctx, i.lado === "pagar" ? "estornar_pagar" : "estornar_receber")) ?? prepararEstorno(i, ctx),
  },
  {
    nome: "preparar_vencimento",
    descricao: `Prepara a troca do vencimento de uma ou várias contas em aberto. ${PREPARA} Use data ("para o dia 22/12") ou dias ("mais 5 dias" = 5).`,
    entrada: entradaVencimento,
    schema: objeto({ ...BUSCA, valor: { type: "number", description: "Valor da conta, se a pessoa disse" }, data: DATA("Novo vencimento"), dias: { type: "integer", description: "Quantos dias empurrar" } }, ["lado"]),
    exige: [], exigeUma: UM_LADO, mostraValores: true,
    executar: async (i, ctx) => semPermissao(ctx, i.lado) ?? (await nivelBloqueia(ctx, i.lado === "pagar" ? "vencimento_pagar" : "vencimento_receber")) ?? prepararVencimento(i, ctx),
  },
  {
    nome: "procurar_lancamento",
    descricao: "Acha lançamentos do financeiro (a pagar e a receber, em aberto ou não) pelo valor exato, pelo nome ou pelo número. \"Que conta é essa de 1250?\"",
    entrada: entradaProcurar,
    schema: objeto({ valor: { type: "number", description: "Valor exato em reais" }, texto: { type: "string", description: "Fornecedor, cliente ou descrição" }, numero: { type: "string", description: "Número da conta" } }, []),
    exige: [["financeiro", "visualizar"]],
    mostraValores: true,
    executar: procurar,
  },
];
