/**
 * Frivo IA, tarefas pelo chat (grupo 4): banco e extrato. Transferir entre contas, importar o extrato, conciliar (uma
 * linha ou tudo o que tem sugestão), lançar a despesa ou a receita que só está no extrato e desfazer a conciliação. Aqui
 * nada grava: a proposta vai selada para o cartão, e o Confirmar grava pela rota da tela (executar-banco).
 *
 * - A permissão é a da tela: Fluxo de caixa e, no extrato, também Conciliar extrato. O perfil técnico nunca recebe.
 * - Quem escolhe o par é a sugestão da tela Conciliações pendentes ou o que a pessoa disse; entre parecidos, ela escolhe.
 * - Conta em aberto ganha a baixa ao conciliar: o cartão diz isso antes.
 */
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { chaveDiaBR } from "@/lib/fuso";
import { formatarMoeda } from "@/lib/utils";
import { diaBR, t, textoCurto, type ContextoIA, type Ferramenta, type Requisito } from "@/lib/ia/base";
import { nivelBloqueia, selar, type ResultadoAcao as Proposta } from "@/lib/ia/ferramentas-acoes";
import { citados, mesmoNumero, type Pendencia } from "@/lib/ia/achar-conta-server";
import { acharBanco, acharCategoria, contasBancarias, DATA, dia, objeto, PREPARA, valorZ } from "@/lib/ia/ferramentas-contas";
import {
  escolherLinha, hrefExtrato, linhasConciliadas, linhasPendentes, listaDoExtrato, rotuloLinha, rotuloPar, ultimaImportacao, type LinhaAchada,
} from "@/lib/ia/achar-extrato-server";
import { buscarLancamentos } from "@/lib/financeiro/conciliacao-server";
import { avisoAoConciliar, ehAberto, MSG_BOLETO_AO_CONCILIAR, somarDias, temBoletoEmitido, type CandidatoFrivo } from "@/lib/financeiro/conciliacao";
import { poderesDeLancar, SEM_PERMISSAO_DESPESA_CONCILIACAO, SEM_PERMISSAO_RECEITA_CONCILIACAO } from "@/lib/financeiro/conciliacao-permissao";
import { opcoesDoDesfazer, podeReceberDe } from "@/lib/financeiro/conciliacao-desfazer";
import { previaDesfazer } from "@/lib/financeiro/conciliacao-desfazer-server";
import { saldosDaEmpresa } from "@/lib/financeiro/movimentos-server";
import { baixaFutura } from "@/lib/financeiro/baixa-futura";
import { semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";

type ResultadoAcao = Proposta | Pendencia;
const cent = (n: number) => Math.round(n * 100);
const hojeDe = (ctx: ContextoIA) => chaveDiaBR(ctx.agora ?? new Date());
const CONCILIAR: Requisito[] = [["financeiro", "fluxoCaixa"], ["financeiro", "conciliar"]];
/** O selo vai no corpo do Confirmar (até 8000 caracteres): o lote do chat é menor que o da tela */
const MAX_PARES = 60;
const MAX_NO_CARTAO = 6;

/* ───────── Transferência entre contas ───────── */

const entradaTransferencia = z.object({ valor: valorZ, de: textoCurto(120).optional(), para: textoCurto(120).optional(), data: dia.optional(), descricao: textoCurto(200).optional() }).strict();

async function prepararTransferencia(i: z.infer<typeof entradaTransferencia>, ctx: ContextoIA): Promise<ResultadoAcao> {
  const hoje = hojeDe(ctx), data = i.data ?? hoje;
  if (baixaFutura(data, hoje)) return { erro: "A data da transferência ainda não chegou." };
  const nomes = async () => (await contasBancarias(ctx)).map((c) => c.nome).slice(0, 6).join(", ");
  if (!i.de) return { faltando: `de qual conta sai o dinheiro (${await nomes()})` };
  if (!i.para) return { faltando: `em qual conta entra o dinheiro (${await nomes()})` };
  const de = await acharBanco(i.de, ctx);
  if (!("banco" in de)) return de;
  const para = await acharBanco(i.para, ctx);
  if (!("banco" in para)) return para;
  if (de.banco.id === para.banco.id) return { erro: "A transferência precisa de duas contas diferentes." };
  const { porConta } = await saldosDaEmpresa(ctx.empresaId);
  const sai = porConta.get(de.banco.id) ?? 0, entra = porConta.get(para.banco.id) ?? 0;
  const depois = (cent(sai) - cent(i.valor)) / 100;
  return selar(ctx, "transferir", { corpo: { contaOrigemId: de.banco.id, contaDestinoId: para.banco.id, descricao: i.descricao ?? `Transferência para ${para.banco.nome}`.slice(0, 200), data, valor: i.valor }, de: de.banco.nome, para: para.banco.nome },
    "Transferência entre contas", [
      `De: ${de.banco.nome}, saldo ${formatarMoeda(sai)}`,
      `Para: ${para.banco.nome}, saldo ${formatarMoeda(entra)}`,
      `Valor: ${formatarMoeda(i.valor)}`,
      `Data: ${diaBR(data)}`,
      "Registra no Frivo. O dinheiro sai pelo aplicativo do banco.",
    ], depois < 0 ? [`O saldo de ${de.banco.nome} fica negativo: ${formatarMoeda(depois)}.`] : [],
    [de.banco, para.banco].map((b) => ({ rotulo: b.nome, href: `/financeiro/contas-financeiras/${b.id}` })));
}

/* ───────── O extrato do banco ───────── */

const ACOES = ["importar", "conciliar", "conciliar_tudo", "lancar", "desfazer"] as const;
const entradaExtrato = z.object({
  acao: z.enum(ACOES),
  valor: valorZ.optional(),
  sentido: z.enum(["ENTRADA", "SAIDA"]).optional(),
  quem: textoCurto(120).optional(),
  numero: textoCurto(30).optional(),
  contaBancaria: textoCurto(120).optional(),
  descricao: textoCurto(200).optional(),
  categoria: textoCurto(120).optional(),
}).strict();
type EntradaExtrato = z.infer<typeof entradaExtrato>;
type Banco = { id: string; nome: string };

async function importar(banco: Banco | undefined, ctx: ContextoIA): Promise<ResultadoAcao> {
  if (!banco) {
    const todas = await contasBancarias(ctx);
    if (!todas.length) return { erro: "Nenhuma conta bancária cadastrada. Cadastre em Contas financeiras." };
    if (todas.length > 1) return { faltando: `de qual conta é o extrato (${todas.map((c) => c.nome).slice(0, 6).join(", ")})` };
    banco = todas[0];
  }
  const ultima = await ultimaImportacao(ctx, banco.id);
  const r = selar(ctx, "importar_extrato", { contaId: banco.id, conta: banco.nome }, "Importar extrato", [
    `Conta: ${banco.nome}`,
    `Última importação: ${ultima ?? "nenhuma"}`,
    "Arquivo: OFX, baixado no aplicativo do banco",
    "O que a conta já tem não entra de novo",
  ], [], [{ rotulo: banco.nome, href: hrefExtrato(banco.id) }]);
  return "proposta" in r ? { proposta: { ...r.proposta, comprovante: "obrigatorio", arquivo: "ofx" } } : r;
}

/** O texto do banco como a tela sugere: "TARIFA PACOTE" vira "Tarifa pacote" */
const descricaoSugerida = (s: string) => (s === s.toUpperCase() ? s.charAt(0) + s.slice(1).toLowerCase() : s);

/** Por que este par não entra pelo chat (a permissão da tela, ou o boleto que ainda vale no banco) */
function motivoDoPar(l: LinhaAchada, c: CandidatoFrivo, ctx: ContextoIA): string | null {
  const poderes = poderesDeLancar(ctx);
  if (ehAberto(c) && l.linha.valor > 0 && !poderes.podeReceber) return SEM_PERMISSAO_RECEITA_CONCILIACAO;
  if (ehAberto(c) && l.linha.valor < 0 && !poderes.podePagar) return SEM_PERMISSAO_DESPESA_CONCILIACAO;
  return null;
}

async function conciliarTudo(linhas: LinhaAchada[], ctx: ContextoIA): Promise<ResultadoAcao> {
  if (!linhas.length) return { erro: "Nenhum lançamento do banco pendente de conciliação." };
  const comPar = linhas.filter((l) => l.par);
  if (!comPar.length) return { erro: "Nenhuma pendência do extrato tem sugestão de conciliação.", listas: [listaDoExtrato("Pendentes de conciliação", linhas)] };
  const livres = comPar.filter((l) => !temBoletoEmitido(l.par!) && !motivoDoPar(l, l.par!, ctx));
  if (!livres.length) return { erro: "As sugestões precisam ser conferidas uma a uma na tela da conta.", listas: [listaDoExtrato("Com sugestão de conciliação", comPar)] };
  const vao = livres.slice(0, MAX_PARES);
  const avisos: string[] = [];
  const abertas = vao.filter((l) => ehAberto(l.par!));
  if (abertas.length) avisos.push(`${abertas.length === 1 ? "1 conta em aberto recebe" : `${abertas.length} contas em aberto recebem`} a baixa na data do banco.`);
  const fora = comPar.length - livres.length;
  if (fora) avisos.push(`${fora === 1 ? "1 sugestão fica" : `${fora} sugestões ficam`} de fora: boleto emitido ou sem permissão.`);
  if (livres.length > vao.length) avisos.push(`O chat concilia ${MAX_PARES} por vez: ${livres.length - vao.length} ficam para a próxima.`);
  const semSugestao = linhas.length - comPar.length;
  if (semSugestao) avisos.push(`${semSugestao === 1 ? "1 lançamento do banco continua pendente, sem sugestão" : `${semSugestao} lançamentos do banco continuam pendentes, sem sugestão`}.`);
  const mostra = vao.length > MAX_NO_CARTAO ? vao.slice(0, MAX_NO_CARTAO - 1) : vao;
  const contas = [...new Map(vao.map((l) => [l.conta.id, l.conta])).values()];
  return selar(ctx, "conciliar", { pares: vao.map((l) => ({ itemId: l.linha.id, chave: l.par!.chave })), contaId: contas.length === 1 ? contas[0].id : null },
    `Conciliar ${vao.length === 1 ? "1 lançamento" : `${vao.length} lançamentos`}`, [
      ...mostra.map((l) => `${l.linha.valor > 0 ? "Entrada" : "Saída"} de ${formatarMoeda(Math.abs(l.linha.valor))} em ${diaBR(l.linha.dia)}: ${rotuloPar(l.par!)}`),
      ...(mostra.length < vao.length ? [`E mais ${vao.length - mostra.length} lançamentos`] : []),
    ], avisos, contas.slice(0, 3).map((c) => ({ rotulo: c.nome, href: hrefExtrato(c.id) })));
}

async function conciliarUma(i: EntradaExtrato, l: LinhaAchada, ctx: ContextoIA): Promise<ResultadoAcao> {
  const dito = i.numero ?? i.quem;
  let par = l.par;
  if (dito) {
    const casa = (cs: CandidatoFrivo[]) => (i.numero ? cs.filter((c) => mesmoNumero(i.numero!, c.numero)) : citados(i.quem!, cs, (c) => [c.nome, c.descricao].filter(Boolean)));
    if (!par || !casa([par]).length) {
      const r = await buscarLancamentos(ctx.empresaId, l.linha.id, { de: somarDias(l.linha.dia, -60), ate: somarDias(l.linha.dia, 60) }, prisma, semFolhaPara(ctx));
      const dele = casa(r?.candidatos ?? []);
      const iguais = dele.filter((c) => cent(c.valor) === cent(Math.abs(l.linha.valor)));
      if (!iguais.length) {
        return dele.length
          ? { erro: `Nenhum lançamento de "${t(dito, 60)}" tem o valor do banco. Mais perto: ${dele.slice(0, 3).map(rotuloPar).join("; ")}.`, listas: [listaDoExtrato("Lançamento do banco", [l])] }
          : { erro: `Nenhum lançamento do Frivo com "${t(dito, 60)}" perto de ${diaBR(l.linha.dia)}.`, listas: [listaDoExtrato("Lançamento do banco", [l])] };
      }
      if (iguais.length > 1) return { escolher: "lançamento do Frivo", opcoes: iguais.slice(0, 6).map(rotuloPar), listas: [listaDoExtrato("Lançamento do banco", [l])] };
      par = iguais[0];
    }
  }
  if (!par) return { erro: `A ${rotuloLinha(l.linha)} não tem sugestão de conciliação. Informe a conta ou peça o lançamento dela.`, listas: [listaDoExtrato("Lançamento do banco", [l])] };
  const motivo = motivoDoPar(l, par, ctx);
  if (motivo) return { erro: motivo };
  const baixa = avisoAoConciliar(l.linha, par);
  return selar(ctx, "conciliar", { pares: [{ itemId: l.linha.id, chave: par.chave }], contaId: l.conta.id }, "Conciliar", [
    `Banco: ${rotuloLinha(l.linha)}`,
    `Conta financeira: ${l.conta.nome}`,
    `Frivo: ${rotuloPar(par)}`,
    ...(baixa ? [baixa] : []),
  ], temBoletoEmitido(par) ? [MSG_BOLETO_AO_CONCILIAR.aviso, MSG_BOLETO_AO_CONCILIAR.explicacao] : [],
  [{ rotulo: l.conta.nome, href: hrefExtrato(l.conta.id) }, ...(par.href ? [{ rotulo: par.numero || "lançamento", href: par.href }] : [])]);
}

/** A tarifa, o rendimento, o débito que só está no banco: vira lançamento já pago ou recebido, e conciliado */
async function lancar(i: EntradaExtrato, l: LinhaAchada, ctx: ContextoIA): Promise<ResultadoAcao> {
  const entrada = l.linha.valor > 0;
  if (entrada) return { erro: "A receita do extrato pede o cliente: lance pela tela da conta, no lançamento do banco.", listas: [listaDoExtrato("Lançamento do banco", [l])] };
  if (l.par) return { erro: `Já existe no Frivo: ${rotuloPar(l.par)}. Concilie em vez de lançar outra vez.`, listas: [listaDoExtrato("Lançamento do banco", [l])] };
  const descricao = i.descricao ?? l.sugestao?.descricao ?? descricaoSugerida(l.linha.descricao);
  let categoria: { id: string; nome: string } | null = null, origem = "";
  if (i.categoria) {
    const c = await acharCategoria(i.categoria, null, ctx);
    if (!("categoria" in c)) return c;
    categoria = c.categoria;
  } else {
    const c = await prisma.categoriaFinanceira.findFirst({ where: { empresaId: ctx.empresaId, ativo: true, id: l.sugestao?.categoriaId ?? "-" }, select: { id: true, nome: true } });
    if (c) { categoria = c; origem = l.sugestao!.origem === "AUTOMACAO" ? " (sugerida pela automação)" : " (a da última conciliação igual)"; }
    else {
      // "tarifa" acha "Tarifas bancárias": pelo que a pessoa disse ou pelo texto do banco, só quando dá uma
      const achada = await acharCategoria(i.descricao ?? "tarifa", null, ctx);
      if ("categoria" in achada && achada.categoria && /tarifa/i.test(`${i.descricao ?? ""} ${l.linha.descricao}`)) { categoria = achada.categoria; origem = " (pelo nome)"; }
    }
  }
  if (!categoria) return { faltando: `a categoria da ${rotuloLinha(l.linha)}` };
  const fornecedor = l.sugestao?.contraparteId ? await prisma.fornecedor.findFirst({ where: { empresaId: ctx.empresaId, id: l.sugestao.contraparteId, ativo: true }, select: { id: true, nome: true } }) : null;
  return selar(ctx, "lancar_extrato", {
    itemId: l.linha.id, contaId: l.conta.id, valor: Math.abs(l.linha.valor),
    corpo: { descricao: descricao.slice(0, 300), categoriaId: categoria.id, ...(fornecedor && { contraparteId: fornecedor.id }), ...(l.sugestao?.centroCustoId && { centroCustoId: l.sugestao.centroCustoId }) },
  }, "Nova despesa do extrato", [
    `Banco: ${rotuloLinha(l.linha)}`,
    `Descrição: ${t(descricao, 160)}`,
    `Categoria: ${categoria.nome}${origem}`,
    ...(fornecedor ? [`Fornecedor: ${fornecedor.nome}`] : []),
    `Conta de pagamento: ${l.conta.nome}`,
    `Já paga em ${diaBR(l.linha.dia)} e conciliada`,
  ], [], [{ rotulo: l.conta.nome, href: hrefExtrato(l.conta.id) }]);
}

async function desfazer(i: EntradaExtrato, banco: Banco | undefined, ctx: ContextoIA): Promise<ResultadoAcao> {
  if (!i.valor) return { faltando: "o valor do lançamento do banco" };
  const linhas = (await linhasConciliadas(ctx, i.valor, banco)).map((l) => ({ ...l, par: null, sugestao: null }));
  if (!linhas.length) return { erro: `Nenhum lançamento do banco de ${formatarMoeda(i.valor)} conciliado.` };
  const e = escolherLinha(linhas, i.valor, i.sentido);
  if (!("achada" in e)) return e;
  const l = e.achada;
  const p = await previaDesfazer({ empresaId: ctx.empresaId, itemId: l.linha.id, podeReceber: podeReceberDe(ctx) });
  if (!p.ok) return { erro: p.erro };
  const lancs = p.previa.lancamentos;
  return selar(ctx, "desfazer_conciliacao", { itemId: l.linha.id, contaId: l.conta.id, valor: i.valor }, "Desfazer conciliação", [
    `Banco: ${rotuloLinha(l.linha)}`,
    `Conta financeira: ${l.conta.nome}`,
    ...lancs.slice(0, 5).map((x) => `Frivo: ${[x.numero, t(x.descricao, 80), formatarMoeda(x.valor)].filter(Boolean).join(", ")}`),
    `${opcoesDoDesfazer(lancs).MANTER.texto} O lançamento do banco volta para as pendentes.`,
  ], [], [{ rotulo: l.conta.nome, href: hrefExtrato(l.conta.id) }]);
}

async function prepararExtrato(i: EntradaExtrato, ctx: ContextoIA): Promise<ResultadoAcao> {
  let banco: Banco | undefined;
  if (i.contaBancaria) {
    const b = await acharBanco(i.contaBancaria, ctx);
    if (!("banco" in b)) return b;
    banco = b.banco;
  }
  if (i.acao === "importar") return importar(banco, ctx);
  if (i.acao === "desfazer") return desfazer(i, banco, ctx);
  const linhas = await linhasPendentes(ctx, banco);
  if (i.acao === "conciliar_tudo") return conciliarTudo(linhas, ctx);
  if (!i.valor) return { faltando: "o valor do lançamento do banco" };
  const e = escolherLinha(linhas, i.valor, i.sentido);
  if (!("achada" in e)) return e;
  return i.acao === "lancar" ? lancar(i, e.achada, ctx) : conciliarUma(i, e.achada, ctx);
}

const TIPO = { importar: "importar_extrato", conciliar: "conciliar", conciliar_tudo: "conciliar", lancar: "lancar_extrato", desfazer: "desfazer_conciliacao" } as const;

export const FERRAMENTAS_BANCO: Ferramenta[] = [
  {
    nome: "preparar_transferencia",
    descricao: `Prepara a transferência entre duas contas da empresa ("passa 2000 do Itaú pro Caixa"). ${PREPARA}`,
    entrada: entradaTransferencia,
    schema: objeto({
      valor: { type: "number", description: "Valor em reais" }, de: { type: "string", description: "Conta de onde sai" }, para: { type: "string", description: "Conta onde entra" },
      data: DATA("Padrão: hoje"), descricao: { type: "string", description: "Só se a pessoa disse" },
    }, ["valor"]),
    exige: [["financeiro", "fluxoCaixa"]],
    mostraValores: true,
    executar: async (i, ctx) => (await nivelBloqueia(ctx, "transferir")) ?? prepararTransferencia(i, ctx),
  },
  {
    nome: "preparar_extrato",
    descricao: `Extrato do banco: importar o arquivo, conciliar uma linha pelo valor, conciliar_tudo o que tem sugestão, lancar a despesa que só está no extrato, desfazer a conciliação. ${PREPARA}`,
    entrada: entradaExtrato,
    schema: objeto({
      acao: { type: "string", enum: [...ACOES] },
      valor: { type: "number", description: "Valor da linha do banco" },
      sentido: { type: "string", enum: ["ENTRADA", "SAIDA"], description: "Só se a pessoa disse" },
      quem: { type: "string", description: "Cliente ou fornecedor com quem conciliar" },
      numero: { type: "string", description: "Número da conta (CR-5, CP-1)" },
      contaBancaria: { type: "string", description: "Conta do extrato" },
      descricao: { type: "string", description: "Em lancar: do que é" },
      categoria: { type: "string", description: "Em lancar: só se a pessoa disse" },
    }, ["acao"]),
    exige: CONCILIAR,
    mostraValores: true,
    executar: async (i, ctx) => (await nivelBloqueia(ctx, TIPO[i.acao as keyof typeof TIPO])) ?? prepararExtrato(i, ctx),
  },
];
