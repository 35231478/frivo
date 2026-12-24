/**
 * PROJETOS / OBRAS (O-4, PR B) — as medições da obra no banco. A medição mede os itens da planilha do contrato (ou o
 * valor das etapas, na obra sem planilha); a PROPOSTA do período vem do executado (lib/projetos/medicao). Só o rascunho
 * muda; nada passa de 100% do item (contando todas as medições que não foram canceladas). Tudo filtrado pela empresa,
 * numa transação com trava por obra; a trilha da medição e a da obra registram. O dinheiro da medição vira conta a
 * receber do sistema no PR C.
 */
import { round2 as r2 } from "@/lib/arredondar";
import { randomBytes } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { chaveDiaBR } from "@/lib/fuso";
import { dataISO, type ExecucaoEtapa } from "@/lib/projetos/regras";
import { documentosDaCobranca, planoMede, type Divisao, type Faturamento } from "@/lib/projetos/recebimento";
import { reais, textoNumero } from "@/lib/projetos/planilha";
import {
  acumuladoAtual, contaNoAcumulado, erroDaLinha, LABEL_PERIODICIDADE, LABEL_SITUACAO_MEDICAO, periodoSugerido, podeCancelarMedicao,
  fracaoDaEtapa, podeEditarMedicao, podeFaturarMedicao, podeExcluirMedicao, quantidadeProposta, resumoValores, saldoLinha, tituloMedicao, valorContratadoLinha, valoresDaMedicao,
  valorPeriodoLinha, type BaseMedicao, type ConfigMedicao, type NovaMedicao, type Periodicidade, type SalvarMedicao, type SituacaoMedicao,
} from "@/lib/projetos/medicao";
import { ErroProjeto, MSG_PROJETO_INATIVO, MSG_PROJETO_NAO_ENCONTRADO, registrar, type QuemFez } from "@/lib/projetos/servidor";
import { contasDasMedicoes, desfazerContasDaMedicao, financeiroDasObras } from "@/lib/projetos/medicao-financeiro-server";

type Tx = Prisma.TransactionClient;
const num = (d: { toString(): string } | number | null | undefined) => (d === null || d === undefined ? null : Number(d));
const r4 = (n: number) => Math.round((n + Number.EPSILON) * 10000) / 10000;
const paraData = (s: string) => new Date(`${s}T00:00:00.000Z`);
const hojeBR = (agora = new Date()) => chaveDiaBR(agora);

export const MSG_MEDICAO_NAO_ENCONTRADA = "Medição não encontrada. Atualize a página.";
export const MSG_OBRA_NAO_MEDE = "O plano de recebimento desta obra não tem medições.";
export const MSG_SEM_BASE = "Cadastre a planilha do contrato ou o valor das etapas para medir.";
export const MSG_RASCUNHO_ABERTO = "Já existe uma medição em rascunho. Conclua ou exclua antes de criar outra.";
export const MSG_SO_RASCUNHO = "Só a medição em rascunho pode ser alterada.";
export const MSG_SO_RASCUNHO_EXCLUI = "Só a medição em rascunho pode ser excluída. Cancele a medição.";
export const MSG_NAO_CANCELA = "Esta medição não pode ser cancelada.";
export const MSG_MEDICAO_MUDOU = "A medição foi alterada enquanto estava aberta. Recarregue para ver a versão atual.";

/** Recusa com várias linhas (cada uma no seu campo: `linha:<id>`) */
export class ErroLinhas extends ErroProjeto {
  constructor(public campos: Record<string, string>, mensagem: string) { super(null, mensagem, 400); }
}

/* ───────── a obra ───────── */

async function obraDaMedicao(db: Tx | typeof prisma, empresaId: string, projetoId: string) {
  const p = await db.projeto.findFirst({
    where: { id: projetoId, empresaId },
    select: {
      id: true, numero: true, titulo: true, ativo: true, planoRecebimento: true, valorFechado: true, faturamento: true, divisaoTipo: true, divisaoMateriais: true,
      dataInicio: true, dataInicioReal: true, medicaoPeriodicidade: true, medicaoDiasVencimento: true, retencaoPercentual: true, medicaoAssinatura: true, medicaoDiasAlerta: true,
      parcelas: { where: { tipo: "ENTRADA" }, select: { valor: true } },
      // O-6: os aditivos aprovados (o valor vigente é o valor fechado + eles)
      aditivos: { where: { situacao: "APROVADO" }, select: { valor: true } },
    },
  });
  if (!p) throw new ErroProjeto(null, MSG_PROJETO_NAO_ENCONTRADO, 404);
  const valorFechado = num(p.valorFechado);
  return {
    ...p,
    valorFechado, retencaoPercentual: num(p.retencaoPercentual), divisaoMateriais: num(p.divisaoMateriais),
    entrada: r2(p.parcelas.reduce((s, l) => s + Number(l.valor), 0)),
    /** O-6: o valor fechado + os aditivos aprovados — o desconto da entrada se espalha sobre ele */
    valorVigente: valorFechado === null ? null : r2(valorFechado + p.aditivos.reduce((s, a) => s + Number(a.valor), 0)),
  };
}
type Obra = Awaited<ReturnType<typeof obraDaMedicao>>;

/** A configuração de medição da obra para a tela */
export const configDaObra = (o: Pick<Obra, "medicaoPeriodicidade" | "medicaoDiasVencimento" | "retencaoPercentual" | "medicaoAssinatura" | "medicaoDiasAlerta">) => ({
  periodicidade: (o.medicaoPeriodicidade as Periodicidade | null) ?? "MENSAL",
  diasVencimento: o.medicaoDiasVencimento,
  retencaoPercentual: o.retencaoPercentual,
  assinatura: o.medicaoAssinatura,
  diasAlerta: o.medicaoDiasAlerta,
});

/* ───────── as linhas que a obra mede ───────── */

interface LinhaFonte {
  itemId: string | null; etapaId: string | null; capitulo: string | null; codigo: string | null; descricao: string; unidade: string | null;
  quantidadeContratada: number; valorUnitario: number;
  /** A etapa que mede a execução da linha (item ligado a etapa, ou a própria etapa) */
  etapaExecucao: string | null;
}

/** As linhas da obra: os itens da planilha do contrato, ou (sem planilha) as etapas com valor — 1 "vb" de cada */
async function linhasDaObra(db: Tx | typeof prisma, projetoId: string, base?: BaseMedicao): Promise<{ base: BaseMedicao; linhas: LinhaFonte[] } | null> {
  if (base !== "ETAPAS") {
    const itens = await db.projetoItem.findMany({
      where: { projetoId, planilha: "CONTRATO" },
      orderBy: [{ capitulo: { ordem: "asc" } }, { ordem: "asc" }],
      select: { id: true, codigo: true, descricao: true, unidade: true, quantidade: true, valorUnitario: true, etapaId: true, capitulo: { select: { nome: true, codigo: true } } },
    });
    if (itens.length || base === "PLANILHA") {
      return {
        base: "PLANILHA",
        linhas: itens.map((i) => ({
          itemId: i.id, etapaId: null, capitulo: [i.capitulo.codigo, i.capitulo.nome].filter(Boolean).join(" "), codigo: i.codigo, descricao: i.descricao, unidade: i.unidade,
          quantidadeContratada: Number(i.quantidade), valorUnitario: Number(i.valorUnitario), etapaExecucao: i.etapaId,
        })),
      };
    }
  }
  const etapas = await db.projetoEtapa.findMany({ where: { projetoId, valor: { gt: 0 } }, orderBy: [{ ordem: "asc" }, { criadoEm: "asc" }, { id: "asc" }], select: { id: true, nome: true, valor: true } });
  if (!etapas.length && base !== "ETAPAS") return null;
  return {
    base: "ETAPAS",
    linhas: etapas.map((e) => ({
      itemId: null, etapaId: e.id, capitulo: null, codigo: null, descricao: e.nome, unidade: "vb", quantidadeContratada: 1, valorUnitario: Number(e.valor), etapaExecucao: e.id,
    })),
  };
}

/** A fração executada de cada etapa ATÉ o fim do período (a regra do avanço, só com as OS concluídas até lá) */
export async function fracaoExecutadaAte(db: Tx | typeof prisma, projetoId: string, fim: string): Promise<Map<string, number>> {
  const etapas = await db.projetoEtapa.findMany({ where: { projetoId }, select: { id: true, avancoManual: true, quantidadePrevista: true } });
  const ordens = await db.projetoOs.findMany({
    where: { projetoId, etapaId: { not: null }, ordemServico: { status: { not: "CANCELADA" } } },
    select: { etapaId: true, quantidadeExecutada: true, ordemServico: { select: { status: true, dataConclusao: true } } },
  });
  const exec = new Map<string, ExecucaoEtapa>();
  for (const o of ordens) {
    const x = exec.get(o.etapaId!) ?? { osTotal: 0, osConcluidas: 0, quantidadeExecutada: 0 };
    x.osTotal++;
    const concluidaAte = o.ordemServico?.status === "CONCLUIDA" && o.ordemServico.dataConclusao && chaveDiaBR(o.ordemServico.dataConclusao) <= fim;
    if (concluidaAte) {
      x.osConcluidas++;
      x.quantidadeExecutada = r2(x.quantidadeExecutada + Number(o.quantidadeExecutada ?? 0));
    }
    exec.set(o.etapaId!, x);
  }
  return new Map(etapas.map((e) => [e.id, fracaoDaEtapa({ avancoManual: num(e.avancoManual), quantidadePrevista: num(e.quantidadePrevista) }, exec.get(e.id))]));
}

const chaveLinha = (l: { itemId: string | null; etapaId: string | null }) => (l.itemId ? `i:${l.itemId}` : `e:${l.etapaId}`);

/** O que as OUTRAS medições que contam já mediram de cada linha: as anteriores (número menor) e todas */
async function medidoPelasOutras(db: Tx | typeof prisma, projetoId: string, excetoId: string | null, numero: number | null) {
  const linhas = await db.projetoMedicaoItem.findMany({
    where: { medicao: { projetoId, situacao: { not: "CANCELADA" }, ...(excetoId ? { id: { not: excetoId } } : {}) } },
    select: { itemId: true, etapaId: true, quantidadePeriodo: true, medicao: { select: { numero: true } } },
  });
  const anterior = new Map<string, number>(), todas = new Map<string, number>();
  for (const l of linhas) {
    const k = chaveLinha(l), q = Number(l.quantidadePeriodo);
    todas.set(k, r4((todas.get(k) ?? 0) + q));
    if (numero === null || l.medicao.numero < numero) anterior.set(k, r4((anterior.get(k) ?? 0) + q));
  }
  return { anterior, todas };
}

/** O bruto e o desconto da entrada já medidos nas medições anteriores que contam (para o desconto proporcional) */
async function valoresAnteriores(db: Tx | typeof prisma, projetoId: string, numero: number) {
  const a = await db.projetoMedicao.aggregate({
    where: { projetoId, situacao: { not: "CANCELADA" }, numero: { lt: numero } },
    _sum: { valorBruto: true, descontoEntrada: true },
  });
  return { brutoAnterior: Number(a._sum.valorBruto ?? 0), descontoAnterior: Number(a._sum.descontoEntrada ?? 0) };
}

async function calcularValores(db: Tx | typeof prisma, obra: Obra, numero: number, brutoLinhas: number[]) {
  const ant = await valoresAnteriores(db, obra.id, numero);
  return valoresDaMedicao({ brutoLinhas, plano: obra.planoRecebimento, entrada: obra.entrada, valorFechado: obra.valorVigente, ...ant, retencaoPercentual: obra.retencaoPercentual });
}

async function evento(db: Tx, empresaId: string, medicaoId: string, quem: QuemFez, acao: string, detalhes?: string | null) {
  await db.projetoMedicaoEvento.create({ data: { empresaId, medicaoId, usuarioId: quem.usuarioId, usuarioNome: quem.usuarioNome, acao, detalhes: detalhes || null } });
}
/** A trava das medições da obra: aprovar, recusar, cancelar e salvar entram um de cada vez */
export const travar = (tx: Tx, projetoId: string) => tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`projeto-medicao:${projetoId}`}))`;
const novoToken = () => randomBytes(24).toString("base64url");

/* ───────── ler ───────── */

const SELECT_LISTA = {
  id: true, numero: true, periodoInicio: true, periodoFim: true, situacao: true, base: true, valorBruto: true, descontoEntrada: true, retencaoValor: true, valorLiquido: true,
  criadoEm: true,
} as const;

/** A aba Medições: a configuração, o resumo (contratado, medido, saldo, retido), a lista e o período sugerido */
export async function carregarMedicoes(empresaId: string, projetoId: string, agora = new Date()) {
  const obra = await obraDaMedicao(prisma, empresaId, projetoId);
  const [medicoes, fonte] = await Promise.all([
    prisma.projetoMedicao.findMany({ where: { projetoId, empresaId }, orderBy: { numero: "desc" }, select: SELECT_LISTA }),
    linhasDaObra(prisma, projetoId, undefined),
  ]);
  const contam = medicoes.filter((m) => contaNoAcumulado(m.situacao));
  const base = (contam[contam.length - 1]?.base as BaseMedicao | undefined) ?? fonte?.base ?? null;
  const fonteDaBase = base && fonte && fonte.base !== base ? await linhasDaObra(prisma, projetoId, base) : fonte;
  const contratado = fonteDaBase ? r2(fonteDaBase.linhas.reduce((s, l) => s + valorContratadoLinha(l), 0)) : 0;
  const medido = r2(contam.reduce((s, m) => s + Number(m.valorBruto), 0));
  const ultimoFim = contam.length ? dataISO(contam.reduce((a, m) => (m.periodoFim > a ? m.periodoFim : a), contam[0].periodoFim)) : null;
  const rascunho = medicoes.find((m) => m.situacao === "RASCUNHO");
  // PR C: o dinheiro (faturado, recebido, retenção liberada) e as contas de cada medição
  const [fin, contas] = await Promise.all([financeiroDasObras(empresaId, [projetoId]), contasDasMedicoes(empresaId, medicoes.map((m) => m.id))]);
  const f = fin.get(projetoId)!;
  return {
    mede: planoMede(obra.planoRecebimento),
    plano: obra.planoRecebimento,
    config: configDaObra(obra),
    base,
    resumo: {
      contratado, medido, saldo: r2(contratado - medido),
      retido: f.retido,
      descontoEntrada: r2(contam.reduce((s, m) => s + Number(m.descontoEntrada), 0)),
      entrada: obra.planoRecebimento === "MISTO" ? obra.entrada : 0,
      faturado: f.faturado, recebido: f.recebido, retencaoLiberada: f.retencaoLiberada, retencaoALiberar: f.retencaoALiberar,
    },
    medicoes: medicoes.map((m) => ({
      id: m.id, numero: m.numero, titulo: tituloMedicao(m.numero), periodoInicio: dataISO(m.periodoInicio)!, periodoFim: dataISO(m.periodoFim)!,
      situacao: m.situacao as SituacaoMedicao, valorBruto: Number(m.valorBruto), descontoEntrada: Number(m.descontoEntrada), retencaoValor: Number(m.retencaoValor), valorLiquido: Number(m.valorLiquido),
      recebido: r2((contas.get(m.id) ?? []).filter((c) => c.status !== "CANCELADO").reduce((s, c) => s + c.recebido, 0)),
    })),
    /** Por que não dá para criar uma medição agora (null = dá) */
    bloqueioNova: !obra.ativo ? MSG_PROJETO_INATIVO : !planoMede(obra.planoRecebimento) ? MSG_OBRA_NAO_MEDE : !fonte ? MSG_SEM_BASE : rascunho ? MSG_RASCUNHO_ABERTO : null,
    periodoSugerido: periodoSugerido({ ultimoFim, inicioObra: dataISO(obra.dataInicioReal ?? obra.dataInicio), periodicidade: obra.medicaoPeriodicidade, hoje: hojeBR(agora) }),
  };
}
export type MedicoesTela = Awaited<ReturnType<typeof carregarMedicoes>>;

/** Uma medição inteira para a tela: as linhas (no rascunho, o anterior e o limite de cada uma ao vivo), os valores e a trilha */
export async function carregarMedicao(empresaId: string, projetoId: string, medicaoId: string) {
  const obra = await obraDaMedicao(prisma, empresaId, projetoId);
  const m = await prisma.projetoMedicao.findFirst({
    where: { id: medicaoId, projetoId, empresaId },
    select: {
      ...SELECT_LISTA, observacao: true, retencaoPercentual: true, enviadaEm: true, aprovadaEm: true, aprovacaoOrigem: true, aprovadoPorNome: true, recusadaEm: true, recusaMotivo: true,
      canceladaEm: true, cancelamentoMotivo: true, atualizadoEm: true,
      itens: { orderBy: { ordem: "asc" }, select: { id: true, ordem: true, itemId: true, etapaId: true, capitulo: true, codigo: true, descricao: true, unidade: true, quantidadeContratada: true, valorUnitario: true, quantidadeAnterior: true, quantidadePeriodo: true, valorPeriodo: true } },
      eventos: { orderBy: [{ criadoEm: "desc" }, { id: "desc" }], select: { id: true, acao: true, usuarioNome: true, detalhes: true, criadoEm: true } },
    },
  });
  if (!m) throw new ErroProjeto(null, MSG_MEDICAO_NAO_ENCONTRADA, 404);
  const rascunho = podeEditarMedicao(m.situacao);
  // No rascunho, o anterior é o de agora (uma medição anterior pode ter sido cancelada) e o limite conta todas as outras
  const outras = rascunho ? await medidoPelasOutras(prisma, projetoId, m.id, m.numero) : null;
  const linhas = m.itens.map((l) => {
    const k = chaveLinha(l);
    const contratada = Number(l.quantidadeContratada), anterior = outras ? outras.anterior.get(k) ?? 0 : Number(l.quantidadeAnterior);
    const outrasTodas = outras ? outras.todas.get(k) ?? 0 : anterior;
    return {
      id: l.id, itemId: l.itemId, etapaId: l.etapaId, capitulo: l.capitulo, codigo: l.codigo, descricao: l.descricao, unidade: l.unidade,
      quantidadeContratada: contratada, valorUnitario: Number(l.valorUnitario), quantidadeAnterior: anterior, quantidadePeriodo: Number(l.quantidadePeriodo),
      /** O máximo que este período aceita (o saldo depois de TODAS as outras medições) */
      limite: Math.max(0, r4(contratada - outrasTodas)),
      valorPeriodo: Number(l.valorPeriodo),
    };
  });
  const ant = rascunho ? await valoresAnteriores(prisma, obra.id, m.numero) : null;
  /** No rascunho, o que a tela precisa para refazer os valores enquanto a pessoa digita (o servidor confere ao salvar) */
  const calculo = ant ? { plano: obra.planoRecebimento, entrada: obra.entrada, valorFechado: obra.valorVigente, ...ant, retencaoPercentual: obra.retencaoPercentual } : null;
  const valores = calculo ? valoresDaMedicao({ brutoLinhas: linhas.map((l) => valorPeriodoLinha(l)), ...calculo }) : {
    valorBruto: Number(m.valorBruto), descontoEntrada: Number(m.descontoEntrada), retencaoPercentual: num(m.retencaoPercentual), retencaoValor: Number(m.retencaoValor), valorLiquido: Number(m.valorLiquido),
  };
  const forma = { faturamento: obra.faturamento as Faturamento, divisaoTipo: obra.divisaoTipo as Divisao | null, divisaoMateriais: obra.divisaoMateriais };
  return {
    id: m.id, numero: m.numero, titulo: tituloMedicao(m.numero), situacao: m.situacao as SituacaoMedicao, base: m.base as BaseMedicao,
    periodoInicio: dataISO(m.periodoInicio)!, periodoFim: dataISO(m.periodoFim)!, observacao: m.observacao,
    linhas, valores, calculo,
    /** A prévia dos documentos (materiais e serviços) quando a obra fatura separado */
    documentos: forma.faturamento === "SEPARADO" ? documentosDaCobranca(valores.valorLiquido, forma, obra.valorFechado) : null,
    plano: obra.planoRecebimento,
    enviadaEm: m.enviadaEm?.toISOString() ?? null, aprovadaEm: m.aprovadaEm?.toISOString() ?? null, aprovacaoOrigem: m.aprovacaoOrigem, aprovadoPorNome: m.aprovadoPorNome,
    recusadaEm: m.recusadaEm?.toISOString() ?? null, recusaMotivo: m.recusaMotivo, canceladaEm: m.canceladaEm?.toISOString() ?? null, cancelamentoMotivo: m.cancelamentoMotivo,
    podeEditar: rascunho && obra.ativo, podeExcluir: podeExcluirMedicao(m.situacao) && obra.ativo, podeCancelar: podeCancelarMedicao(m.situacao) && obra.ativo,
    /** PR C: a aprovada antes das contas ainda pode ser faturada; as contas a receber da medição */
    podeFaturar: podeFaturarMedicao(m.situacao) && obra.ativo,
    contas: (await contasDasMedicoes(empresaId, [m.id])).get(m.id) ?? [],
    versao: m.atualizadoEm.toISOString(),
    eventos: m.eventos.map((e) => ({ ...e, criadoEm: e.criadoEm.toISOString() })),
  };
}
export type MedicaoTela = Awaited<ReturnType<typeof carregarMedicao>>;

/* ───────── criar ───────── */

/**
 * A medição nova (rascunho): as linhas da obra com o acumulado anterior e a PROPOSTA do período (o executado até o fim
 * do período menos o já medido). Uma obra tem uma medição em rascunho por vez; a base (planilha ou etapas) é a das
 * medições que já existem.
 */
export async function criarMedicao(empresaId: string, projetoId: string, d: NovaMedicao, quem: QuemFez) {
  return prisma.$transaction(async (tx) => {
    await travar(tx, projetoId);
    const obra = await obraDaMedicao(tx, empresaId, projetoId);
    if (!obra.ativo) throw new ErroProjeto(null, MSG_PROJETO_INATIVO);
    if (!planoMede(obra.planoRecebimento)) throw new ErroProjeto(null, MSG_OBRA_NAO_MEDE);
    const existentes = await tx.projetoMedicao.findMany({ where: { projetoId }, select: { numero: true, situacao: true, base: true }, orderBy: { numero: "asc" } });
    if (existentes.some((m) => m.situacao === "RASCUNHO")) throw new ErroProjeto(null, MSG_RASCUNHO_ABERTO);
    const baseAtual = existentes.filter((m) => contaNoAcumulado(m.situacao)).at(-1)?.base as BaseMedicao | undefined;
    const fonte = await linhasDaObra(tx, projetoId, baseAtual);
    if (!fonte || !fonte.linhas.length) throw new ErroProjeto(null, MSG_SEM_BASE);
    const numero = (existentes.at(-1)?.numero ?? 0) + 1;
    const { anterior } = await medidoPelasOutras(tx, projetoId, null, numero);
    const fracao = await fracaoExecutadaAte(tx, projetoId, d.periodoFim);
    const linhas = fonte.linhas.map((l, ordem) => {
      const quantidadeAnterior = anterior.get(chaveLinha(l)) ?? 0;
      const quantidadePeriodo = quantidadeProposta({ quantidadeContratada: l.quantidadeContratada, quantidadeAnterior }, l.etapaExecucao ? fracao.get(l.etapaExecucao) ?? null : null);
      const linha = { ...l, quantidadeAnterior, quantidadePeriodo };
      return { ...linha, ordem, valorPeriodo: valorPeriodoLinha(linha) };
    });
    const valores = await calcularValores(tx, obra, numero, linhas.map((l) => l.valorPeriodo));
    const m = await tx.projetoMedicao.create({
      data: {
        empresaId, projetoId, numero, periodoInicio: paraData(d.periodoInicio), periodoFim: paraData(d.periodoFim), base: fonte.base,
        ...valores, tokenPublico: novoToken(), criadoPorId: quem.usuarioId,
        itens: {
          create: linhas.map((l) => ({
            empresaId, ordem: l.ordem, itemId: l.itemId, etapaId: l.etapaId, capitulo: l.capitulo, codigo: l.codigo, descricao: l.descricao, unidade: l.unidade,
            quantidadeContratada: l.quantidadeContratada, valorUnitario: l.valorUnitario, quantidadeAnterior: l.quantidadeAnterior, quantidadePeriodo: l.quantidadePeriodo, valorPeriodo: l.valorPeriodo,
          })),
        },
      },
      select: { id: true },
    });
    const periodo = `${d.periodoInicio.split("-").reverse().join("/")} a ${d.periodoFim.split("-").reverse().join("/")}`;
    const propostas = linhas.filter((l) => l.quantidadePeriodo > 0).length;
    await evento(tx, empresaId, m.id, quem, "Criou", `Período ${periodo}. Proposta pela execução: ${propostas} de ${linhas.length} ${fonte.base === "PLANILHA" ? "itens" : "etapas"}. ${resumoValores(valores)}.`);
    await registrar(tx, empresaId, projetoId, quem, "MEDICAO", `${tituloMedicao(numero)} criada (${periodo}): ${reais(valores.valorBruto)}.`);
    return { id: m.id, numero };
  }, { timeout: 60_000 });
}

/* ───────── salvar o rascunho ───────── */

/** Grava o período, a observação e as quantidades do período. Nada passa de 100% do item (contando as outras medições). */
export async function salvarMedicao(empresaId: string, projetoId: string, medicaoId: string, d: SalvarMedicao, quem: QuemFez, versao?: string | null, acao = "Alterou") {
  return prisma.$transaction(async (tx) => {
    await travar(tx, projetoId);
    const obra = await obraDaMedicao(tx, empresaId, projetoId);
    if (!obra.ativo) throw new ErroProjeto(null, MSG_PROJETO_INATIVO);
    const m = await tx.projetoMedicao.findFirst({
      where: { id: medicaoId, projetoId, empresaId },
      select: { id: true, numero: true, situacao: true, atualizadoEm: true, periodoInicio: true, periodoFim: true, observacao: true, itens: { select: { id: true, itemId: true, etapaId: true, descricao: true, unidade: true, quantidadeContratada: true, valorUnitario: true, quantidadePeriodo: true } } },
    });
    if (!m) throw new ErroProjeto(null, MSG_MEDICAO_NAO_ENCONTRADA, 404);
    if (!podeEditarMedicao(m.situacao)) throw new ErroProjeto(null, MSG_SO_RASCUNHO, 409);
    if (versao && m.atualizadoEm.toISOString() !== versao) throw new ErroProjeto(null, MSG_MEDICAO_MUDOU, 409);
    const { anterior, todas } = await medidoPelasOutras(tx, projetoId, m.id, m.numero);
    const pedido = new Map(d.linhas.map((l) => [l.id, l.quantidadePeriodo]));
    const erros: Record<string, string> = {};
    let mudaram = 0;
    const linhas = m.itens.map((l) => {
      const k = chaveLinha(l);
      const contratada = Number(l.quantidadeContratada), outras = todas.get(k) ?? 0;
      const quantidadePeriodo = pedido.has(l.id) ? pedido.get(l.id)! : Number(l.quantidadePeriodo);
      if (quantidadePeriodo !== Number(l.quantidadePeriodo)) mudaram++;
      // O limite conta TODAS as outras medições que contam (a anterior e a que veio depois, se houver)
      const erro = erroDaLinha({ quantidadeContratada: contratada, valorUnitario: 0, quantidadeAnterior: outras, quantidadePeriodo, unidade: l.unidade });
      if (erro) erros[`linha:${l.id}`] = erro;
      const linha = { quantidadeContratada: contratada, valorUnitario: Number(l.valorUnitario), quantidadeAnterior: anterior.get(k) ?? 0, quantidadePeriodo };
      return { id: l.id, ...linha, valorPeriodo: valorPeriodoLinha(linha) };
    });
    const nErros = Object.keys(erros).length;
    if (nErros) throw new ErroLinhas(erros, nErros === 1 ? Object.values(erros)[0] : `${nErros} itens passam de 100%. Ajuste as quantidades.`);
    const valores = await calcularValores(tx, obra, m.numero, linhas.map((l) => l.valorPeriodo));
    for (const l of linhas) {
      await tx.projetoMedicaoItem.update({ where: { id: l.id }, data: { quantidadeAnterior: l.quantidadeAnterior, quantidadePeriodo: l.quantidadePeriodo, valorPeriodo: l.valorPeriodo } });
    }
    await tx.projetoMedicao.update({
      where: { id: m.id },
      data: { periodoInicio: paraData(d.periodoInicio), periodoFim: paraData(d.periodoFim), observacao: d.observacao, ...valores },
    });
    const partes: string[] = [];
    if (dataISO(m.periodoInicio) !== d.periodoInicio || dataISO(m.periodoFim) !== d.periodoFim) partes.push(`Período ${d.periodoInicio.split("-").reverse().join("/")} a ${d.periodoFim.split("-").reverse().join("/")}`);
    if (mudaram) partes.push(`${mudaram} ${mudaram === 1 ? "quantidade alterada" : "quantidades alteradas"}`);
    if ((m.observacao ?? null) !== d.observacao) partes.push("Observação alterada");
    partes.push(resumoValores(valores));
    await evento(tx, empresaId, m.id, quem, acao, `${partes.join(". ")}.`);
    return { ok: true };
  }, { timeout: 60_000 });
}

/** Refaz a proposta do rascunho pela execução até o fim do período (substitui as quantidades) */
export async function refazerProposta(empresaId: string, projetoId: string, medicaoId: string, quem: QuemFez) {
  const m = await prisma.projetoMedicao.findFirst({
    where: { id: medicaoId, projetoId, empresaId },
    select: { numero: true, situacao: true, periodoInicio: true, periodoFim: true, observacao: true, itens: { select: { id: true, itemId: true, etapaId: true, quantidadeContratada: true, item: { select: { etapaId: true } } } } },
  });
  if (!m) throw new ErroProjeto(null, MSG_MEDICAO_NAO_ENCONTRADA, 404);
  if (!podeEditarMedicao(m.situacao)) throw new ErroProjeto(null, MSG_SO_RASCUNHO, 409);
  const fim = dataISO(m.periodoFim)!;
  // Caçada 28ª volta: desconta TODAS as outras medições. A recusada que voltou a rascunho com outra já feita depois
  // propunha de novo o que aquela mediu (passava de 100%, ou media mais do que foi executado)
  const [fracao, { todas }] = await Promise.all([fracaoExecutadaAte(prisma, projetoId, fim), medidoPelasOutras(prisma, projetoId, medicaoId, m.numero)]);
  const linhas = m.itens.map((l) => {
    const etapa = l.itemId ? l.item?.etapaId ?? null : l.etapaId;
    return { id: l.id, quantidadePeriodo: quantidadeProposta({ quantidadeContratada: Number(l.quantidadeContratada), quantidadeAnterior: todas.get(chaveLinha(l)) ?? 0 }, etapa ? fracao.get(etapa) ?? null : null) };
  });
  return salvarMedicao(empresaId, projetoId, medicaoId, { periodoInicio: dataISO(m.periodoInicio)!, periodoFim: fim, observacao: m.observacao, linhas }, quem, null, "Refez a proposta pela execução");
}

/* ───────── excluir e cancelar ───────── */

export async function excluirMedicao(empresaId: string, projetoId: string, medicaoId: string, quem: QuemFez) {
  return prisma.$transaction(async (tx) => {
    await travar(tx, projetoId);
    const obra = await obraDaMedicao(tx, empresaId, projetoId);
    if (!obra.ativo) throw new ErroProjeto(null, MSG_PROJETO_INATIVO);
    const m = await tx.projetoMedicao.findFirst({ where: { id: medicaoId, projetoId, empresaId }, select: { id: true, numero: true, situacao: true, valorBruto: true } });
    if (!m) throw new ErroProjeto(null, MSG_MEDICAO_NAO_ENCONTRADA, 404);
    if (!podeExcluirMedicao(m.situacao)) throw new ErroProjeto(null, MSG_SO_RASCUNHO_EXCLUI, 409);
    await tx.projetoMedicao.delete({ where: { id: m.id } });
    await registrar(tx, empresaId, projetoId, quem, "MEDICAO", `${tituloMedicao(m.numero)} excluída (rascunho de ${reais(Number(m.valorBruto))}).`);
    return { ok: true };
  });
}

/**
 * Cancela a medição com o motivo. Ela deixa de contar no acumulado (o saldo dos itens volta). A conta a receber da
 * medição que ainda não foi recebida é desfeita no PR C; a medição recebida não é cancelada.
 */
export async function cancelarMedicao(empresaId: string, projetoId: string, medicaoId: string, motivo: string, quem: QuemFez, agora = new Date()) {
  return prisma.$transaction(async (tx) => {
    await travar(tx, projetoId);
    const obra = await obraDaMedicao(tx, empresaId, projetoId);
    if (!obra.ativo) throw new ErroProjeto(null, MSG_PROJETO_INATIVO);
    const m = await tx.projetoMedicao.findFirst({ where: { id: medicaoId, projetoId, empresaId }, select: { id: true, numero: true, situacao: true, valorLiquido: true } });
    if (!m) throw new ErroProjeto(null, MSG_MEDICAO_NAO_ENCONTRADA, 404);
    if (!podeCancelarMedicao(m.situacao)) throw new ErroProjeto(null, MSG_NAO_CANCELA, 409);
    // PR C: as contas a receber da medição que ainda não andaram são desfeitas (a que andou recusa)
    const desfeitas = await desfazerContasDaMedicao(tx, empresaId, m.id, motivo, quem);
    const contas = desfeitas.length ? ` Conta a receber cancelada: ${desfeitas.join(", ")}.` : "";
    await tx.projetoMedicao.update({ where: { id: m.id }, data: { situacao: "CANCELADA", canceladaEm: agora, cancelamentoMotivo: motivo } });
    await atualizarRascunhos(tx, empresaId, projetoId);
    await evento(tx, empresaId, m.id, quem, "Cancelou", `De ${LABEL_SITUACAO_MEDICAO[m.situacao as SituacaoMedicao] ?? m.situacao}. Motivo: ${motivo}${contas}`);
    await registrar(tx, empresaId, projetoId, quem, "MEDICAO", `${tituloMedicao(m.numero)} cancelada. Motivo: ${motivo}${contas}`);
    return { ok: true };
  });
}

/* ───────── a configuração da obra ───────── */

export async function salvarConfigMedicao(empresaId: string, projetoId: string, d: ConfigMedicao, quem: QuemFez) {
  const obra = await obraDaMedicao(prisma, empresaId, projetoId);
  if (!obra.ativo) throw new ErroProjeto(null, MSG_PROJETO_INATIVO);
  const novo = { medicaoPeriodicidade: d.periodicidade, medicaoDiasVencimento: d.diasVencimento, retencaoPercentual: d.retencao ? d.retencaoPercentual : null, medicaoAssinatura: d.assinatura, ...(d.diasAlerta !== null ? { medicaoDiasAlerta: d.diasAlerta } : {}) };
  const antes = configDaObra(obra);
  const partes: string[] = [];
  if (antes.periodicidade !== d.periodicidade) partes.push(`Periodicidade: ${LABEL_PERIODICIDADE[antes.periodicidade]} → ${LABEL_PERIODICIDADE[d.periodicidade]}`);
  if (antes.diasVencimento !== d.diasVencimento) partes.push(`Vencimento: ${antes.diasVencimento ?? "—"} → ${d.diasVencimento ?? "—"} dias após a aprovação`);
  if (antes.retencaoPercentual !== novo.retencaoPercentual) partes.push(`Retenção: ${antes.retencaoPercentual === null ? "sem" : `${textoNumero(antes.retencaoPercentual, 2)}%`} → ${novo.retencaoPercentual === null ? "sem" : `${textoNumero(novo.retencaoPercentual!, 2)}%`}`);
  if (antes.assinatura !== d.assinatura) partes.push(`Assinatura na aprovação pelo link: ${d.assinatura ? "pedida" : "não pedida"}`);
  if (d.diasAlerta !== null && antes.diasAlerta !== d.diasAlerta) partes.push(`Aviso de aprovação pendente: ${antes.diasAlerta} → ${d.diasAlerta} dias`);
  if (!partes.length) return { ok: true, mudou: false };
  await prisma.$transaction(async (tx) => {
    await travar(tx, projetoId);
    await tx.projeto.update({ where: { id: projetoId }, data: novo });
    await atualizarRascunhos(tx, empresaId, projetoId);
    await registrar(tx, empresaId, projetoId, quem, "MEDICAO", `Configuração das medições: ${partes.join("; ")}.`);
  });
  return { ok: true, mudou: true };
}

/**
 * Os valores gravados do rascunho acompanham a obra: o acumulado anterior (outra medição cancelada), a retenção, a entrada
 * do plano e os aditivos. A tela já mostrava a conta de agora; sem isto, o boletim e a conta a receber saíam pela antiga.
 * Só grava o que mudou (a versão que a pessoa tem aberta continua valendo).
 */
export async function atualizarRascunhos(tx: Tx, empresaId: string, projetoId: string) {
  const rascunhos = await tx.projetoMedicao.findMany({
    where: { projetoId, empresaId, situacao: "RASCUNHO" }, orderBy: { numero: "asc" },
    select: {
      id: true, numero: true, valorBruto: true, descontoEntrada: true, retencaoPercentual: true, retencaoValor: true, valorLiquido: true,
      itens: { select: { id: true, itemId: true, etapaId: true, quantidadeContratada: true, valorUnitario: true, quantidadeAnterior: true, quantidadePeriodo: true, valorPeriodo: true } },
    },
  });
  if (!rascunhos.length) return;
  const obra = await obraDaMedicao(tx, empresaId, projetoId);
  for (const m of rascunhos) {
    if (!m.itens.length) continue; // sem linhas não há o que refazer
    const { anterior } = await medidoPelasOutras(tx, projetoId, m.id, m.numero);
    const brutos: number[] = [];
    for (const l of m.itens) {
      const quantidadeAnterior = anterior.get(chaveLinha(l)) ?? 0;
      const valorPeriodo = valorPeriodoLinha({ quantidadeContratada: Number(l.quantidadeContratada), valorUnitario: Number(l.valorUnitario), quantidadeAnterior, quantidadePeriodo: Number(l.quantidadePeriodo) });
      brutos.push(valorPeriodo);
      if (quantidadeAnterior !== Number(l.quantidadeAnterior) || valorPeriodo !== Number(l.valorPeriodo)) {
        await tx.projetoMedicaoItem.update({ where: { id: l.id }, data: { quantidadeAnterior, valorPeriodo } });
      }
    }
    const valores = await calcularValores(tx, obra, m.numero, brutos);
    if ((Object.keys(valores) as (keyof typeof valores)[]).some((k) => valores[k] !== num(m[k]))) await tx.projetoMedicao.update({ where: { id: m.id }, data: valores });
  }
}

/** Na vez da obra (a trava das medições): para quem chama de fora de uma transação */
export const atualizarRascunhosDaObra = (empresaId: string, projetoId: string) =>
  prisma.$transaction(async (tx) => { await travar(tx, projetoId); await atualizarRascunhos(tx, empresaId, projetoId); }, { timeout: 60_000 });

/**
 * O-6: a medição em RASCUNHO (base planilha) acompanha a planilha do contrato quando um aditivo é aprovado ou cancelado:
 * o contratado de cada linha passa a ser a quantidade de agora do item, o item novo ganha a sua linha (zerada, com o
 * anterior das outras medições) e os valores são refeitos (o desconto da entrada usa o valor vigente). As medições já
 * enviadas ou aprovadas ficam como foram emitidas. Vale para todos os rascunhos (a recusada volta a ser um deles).
 */
export async function sincronizarRascunhoComPlanilha(tx: Tx, empresaId: string, projetoId: string) {
  const rascunhos = await tx.projetoMedicao.findMany({
    where: { projetoId, empresaId, situacao: "RASCUNHO", base: "PLANILHA" }, orderBy: { numero: "asc" },
    select: { id: true, numero: true, itens: { select: { id: true, itemId: true, ordem: true, quantidadeContratada: true } } },
  });
  if (!rascunhos.length) return;
  const fonte = await linhasDaObra(tx, projetoId, "PLANILHA");
  if (!fonte) return;
  for (const m of rascunhos) {
    const { anterior } = await medidoPelasOutras(tx, projetoId, m.id, m.numero);
    const porItem = new Map(m.itens.filter((l) => l.itemId).map((l) => [l.itemId!, l]));
    let ordem = m.itens.reduce((x, l) => Math.max(x, l.ordem), -1);
    for (const l of fonte.linhas) {
      const ex = porItem.get(l.itemId!);
      if (ex) {
        if (Number(ex.quantidadeContratada) !== l.quantidadeContratada) await tx.projetoMedicaoItem.update({ where: { id: ex.id }, data: { quantidadeContratada: l.quantidadeContratada } });
        continue;
      }
      await tx.projetoMedicaoItem.create({
        data: {
          empresaId, medicaoId: m.id, ordem: ++ordem, itemId: l.itemId, etapaId: null, capitulo: l.capitulo, codigo: l.codigo, descricao: l.descricao, unidade: l.unidade,
          quantidadeContratada: l.quantidadeContratada, valorUnitario: l.valorUnitario, quantidadeAnterior: anterior.get(chaveLinha(l)) ?? 0, quantidadePeriodo: 0, valorPeriodo: 0,
        },
      });
    }
  }
  await atualizarRascunhos(tx, empresaId, projetoId);
}

/** O que a linha mostra (para a tela e o boletim): acumulado atual e saldo */
export const totaisDaLinha = (l: { quantidadeContratada: number; quantidadeAnterior: number; quantidadePeriodo: number }) => ({ acumulado: acumuladoAtual(l), saldo: saldoLinha(l) });
