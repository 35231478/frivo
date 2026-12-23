/**
 * PROJETOS / OBRAS (O-4, PR A) — o plano de recebimento da obra no banco. Cada linha (entrada, parcela, na entrega) vira
 * conta a receber PREVISTA do sistema, ligada à obra (`contas_receber.projeto_id`) e à linha (`projeto_parcela_id`) — duas
 * contas com o faturamento separado (materiais e serviços). Enquanto a conta não foi recebida (nem tem boleto vivo, nota
 * fiscal ou recebimento parcial), a linha muda e a conta acompanha; a linha que sai cancela a conta. Tudo filtrado pela
 * empresa, numa transação com trava por obra; a trilha da obra registra.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { proximoNumeroContaReceber } from "@/lib/financeiro-server";
import { registrarEventoCR } from "@/lib/financeiro/conta-receber-server";
import { motivoNaoCancelar, temDocumentoFiscal } from "@/lib/financeiro/conta-receber-gestao";
import { reais } from "@/lib/projetos/planilha";
import {
  avisoDoPlano, aReceberPelasMedicoes, documentosDaCobranca, LABEL_DOCUMENTO, LABEL_FATURAMENTO, LABEL_PLANO, LABEL_TIPO_LINHA,
  type Divisao, type Documento, type Faturamento, type Plano, type PlanoEntrada, type TipoLinha,
} from "@/lib/projetos/recebimento";
import { ErroProjeto, MSG_PROJETO_INATIVO, MSG_PROJETO_NAO_ENCONTRADO, registrar, type QuemFez } from "@/lib/projetos/servidor";
import { atualizarRascunhos, travar } from "@/lib/projetos/medicao-server";
import { categoriaPadraoId } from "@/lib/financeiro/plano-categorias-server";
import { comMesAberto, recusaComo } from "@/lib/financeiro/mes-fechado-server";

type Tx = Prisma.TransactionClient;
const num = (d: { toString(): string } | number | null | undefined) => (d === null || d === undefined ? null : Number(d));
const dia = (d: Date) => d.toISOString().slice(0, 10);
const paraData = (s: string) => new Date(`${s}T00:00:00.000Z`);

export const SELECT_CONTA = {
  id: true, numero: true, status: true, valor: true, valorRecebido: true, dataVencimento: true, projetoDocumento: true, boletoStatus: true,
  excluidaEm: true, lancamentoId: true, _count: { select: { renegociadas: true } }, notasFiscais: { select: { status: true } },
} as const;
export type ContaBanco = Prisma.ContaReceberGetPayload<{ select: typeof SELECT_CONTA }>;
export const viva = (c: ContaBanco) => c.status !== "CANCELADO" && !c.excluidaEm;
/** A conta que já andou (recebida, com recebimento parcial, boleto vivo, nota fiscal, parcelada, em perda): não muda mais pelo plano */
export function motivoContaTravada(c: ContaBanco): string | null {
  if (!viva(c)) return null;
  const m = motivoNaoCancelar({ status: c.status, boletoStatus: c.boletoStatus, excluidaEm: c.excluidaEm, valorRecebido: c.valorRecebido, lancamentoId: c.lancamentoId, renegociacao: c._count.renegociadas > 0, notas: c.notasFiscais });
  if (m) return m;
  return temDocumentoFiscal(c.notasFiscais) ? "A conta já tem nota fiscal." : null;
}

/* ───────── ler ───────── */

export async function carregarPlano(empresaId: string, projetoId: string) {
  const p = await prisma.projeto.findFirst({
    where: { id: projetoId, empresaId },
    select: {
      planoRecebimento: true, faturamento: true, divisaoTipo: true, divisaoMateriais: true, valorFechado: true, recebimentoObs: true, formaRecebimento: true,
      aditivos: { where: { situacao: "APROVADO" }, select: { valor: true } },
      parcelas: { orderBy: [{ ordem: "asc" }, { vencimento: "asc" }], select: { id: true, tipo: true, vencimento: true, valor: true, contas: { where: { empresaId }, select: SELECT_CONTA, orderBy: { projetoDocumento: "asc" } } } },
    },
  });
  if (!p) throw new ErroProjeto(null, MSG_PROJETO_NAO_ENCONTRADO, 404);
  const valorFechado = num(p.valorFechado);
  const linhas = p.parcelas.map((l) => {
    const contas = l.contas.filter(viva).map((c) => ({
      id: c.id, numero: c.numero, status: c.status, valor: Number(c.valor), valorRecebido: Number(c.valorRecebido ?? 0), vencimento: c.dataVencimento ? dia(c.dataVencimento) : null,
      documento: (c.projetoDocumento as Documento | null) ?? null, travada: motivoContaTravada(c),
    }));
    return { id: l.id, tipo: l.tipo as TipoLinha, vencimento: dia(l.vencimento), valor: Number(l.valor), contas, travada: contas.find((c) => c.travada)?.travada ?? null };
  });
  const total = Math.round(linhas.reduce((s, l) => s + l.valor, 0) * 100) / 100;
  const plano = (p.planoRecebimento as Plano | null) ?? null;
  // O-6: com aditivo aprovado, o plano é conferido contra o valor vigente e o aviso mostra a diferença a planejar
  const aditivos = Math.round(p.aditivos.reduce((s, a) => s + Number(a.valor), 0) * 100) / 100;
  const vigente = valorFechado === null ? null : Math.round((valorFechado + aditivos) * 100) / 100;
  const rotulo = p.aditivos.length ? "valor vigente (contrato + aditivos)" : "valor fechado";
  return {
    plano, faturamento: p.faturamento as Faturamento, divisaoTipo: (p.divisaoTipo as Divisao | null) ?? null, divisaoMateriais: num(p.divisaoMateriais),
    recebimentoObs: p.recebimentoObs, formaRecebimentoAntiga: p.formaRecebimento, valorFechado, linhas, total,
    /** O-6: os aditivos aprovados e o valor vigente (null = sem aditivo aprovado) */
    aditivos: p.aditivos.length ? { valor: aditivos, vigente } : null,
    aviso: plano ? avisoDoPlano(plano, total, vigente, rotulo) : null,
    pelasMedicoes: plano === "MISTO" ? aReceberPelasMedicoes(vigente, total) : plano === "MEDICAO" ? vigente : null,
  };
}
export type PlanoTela = Awaited<ReturnType<typeof carregarPlano>>;

/* ───────── gravar ───────── */

const descricaoDaConta = (tipo: TipoLinha, n: number, de: number, doc: Documento | null, obra: { numero: string; titulo: string }) =>
  `${LABEL_TIPO_LINHA[tipo]}${tipo === "PARCELA" ? ` ${n}/${de}` : ""}${doc ? ` (${LABEL_DOCUMENTO[doc].toLowerCase()})` : ""} — ${obra.numero} ${obra.titulo}`.slice(0, 300);

export function cancelarConta(tx: Tx, empresaId: string, contaId: string, motivo: string, usuarioId: string) {
  return comMesAberto(tx, empresaId, { receber: { id: contaId } }, () => cancelarContaSemTrava(tx, empresaId, contaId, motivo, usuarioId));
}

async function cancelarContaSemTrava(tx: Tx, empresaId: string, contaId: string, motivo: string, usuarioId: string) {
  await tx.contaReceber.update({ where: { id: contaId }, data: { status: "CANCELADO", canceladaEm: new Date(), motivoCancelamento: motivo } });
  await registrarEventoCR({ empresaId, contaReceberId: contaId, tipo: "CANCELADA", detalhe: motivo, usuarioId }, tx);
}

/**
 * Grava o plano inteiro (o que a tela manda): o plano, a forma de faturamento, as linhas e as contas a receber de cada
 * linha. A linha com conta travada não muda (nem sai); trocar a forma de faturamento com linha travada é recusado.
 */
export function salvarPlano(empresaId: string, projetoId: string, d: PlanoEntrada, quem: QuemFez): Promise<PlanoTela> {
  return recusaComo((m) => new ErroProjeto(null, m, 409), () => salvarPlanoSemTrava(empresaId, projetoId, d, quem));
}

async function salvarPlanoSemTrava(empresaId: string, projetoId: string, d: PlanoEntrada, quem: QuemFez): Promise<PlanoTela> {
  await prisma.$transaction((tx) => comMesAberto(tx, empresaId, { receber: { projetoId } }, async () => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`projeto-recebimento:${projetoId}`}))`;
    await travar(tx, projetoId); // a entrada do plano entra nos rascunhos de medição
    const obra = await tx.projeto.findFirst({
      where: { id: projetoId, empresaId },
      select: {
        ativo: true, numero: true, titulo: true, clienteId: true, valorFechado: true, planoRecebimento: true, faturamento: true, divisaoTipo: true, divisaoMateriais: true, recebimentoObs: true,
        cliente: { select: { cpfCnpj: true } },
        parcelas: { select: { id: true, tipo: true, vencimento: true, valor: true, contas: { where: { empresaId }, select: SELECT_CONTA } } },
      },
    });
    if (!obra) throw new ErroProjeto(null, MSG_PROJETO_NAO_ENCONTRADO, 404);
    if (!obra.ativo) throw new ErroProjeto(null, MSG_PROJETO_INATIVO, 409);
    const valorFechado = num(obra.valorFechado);
    if (d.faturamento === "SEPARADO" && d.divisaoTipo === "VALOR") {
      if (valorFechado === null) throw new ErroProjeto("divisaoMateriais", "Informe o valor fechado da obra para dividir por valor.", 400);
      if (d.divisaoMateriais! >= valorFechado) throw new ErroProjeto("divisaoMateriais", `O valor de materiais precisa ficar abaixo do valor fechado (${reais(valorFechado)}).`, 400);
    }
    const forma = { faturamento: d.faturamento, divisaoTipo: d.faturamento === "SEPARADO" ? d.divisaoTipo : null, divisaoMateriais: d.faturamento === "SEPARADO" ? d.divisaoMateriais : null };
    const formaMudou = obra.faturamento !== forma.faturamento || obra.divisaoTipo !== forma.divisaoTipo || num(obra.divisaoMateriais) !== forma.divisaoMateriais;
    const antes = new Map(obra.parcelas.map((l) => [l.id, l]));
    const travadaDe = (l: (typeof obra.parcelas)[number]) => l.contas.map(motivoContaTravada).find(Boolean) ?? null;
    if (formaMudou && obra.parcelas.some(travadaDe)) throw new ErroProjeto("faturamento", "Há linhas do plano já recebidas ou com boleto: a forma de faturamento não pode mudar.", 409);

    // As linhas que ficam (pelo id) e as novas
    const ficam = new Set<string>();
    d.linhas.forEach((l, i) => {
      if (!l.id) return;
      const a = antes.get(l.id);
      if (!a) throw new ErroProjeto(`linhas.${i}.valor`, "Linha não encontrada. Recarregue a tela.", 404);
      ficam.add(l.id);
      const t = travadaDe(a);
      if (t && (a.tipo !== l.tipo || dia(a.vencimento) !== l.vencimento || Number(a.valor) !== l.valor)) throw new ErroProjeto(`linhas.${i}.valor`, `Esta linha não pode mudar: ${t}`, 409);
    });
    const saem = obra.parcelas.filter((l) => !ficam.has(l.id));
    const travadaQueSai = saem.find(travadaDe);
    if (travadaQueSai) throw new ErroProjeto(null, `A ${LABEL_TIPO_LINHA[travadaQueSai.tipo as TipoLinha].toLowerCase()} de ${reais(Number(travadaQueSai.valor))} não pode sair do plano: ${travadaDe(travadaQueSai)}`, 409);

    const trilha: string[] = [];
    if (obra.planoRecebimento !== d.plano) trilha.push(`Plano: ${obra.planoRecebimento ? LABEL_PLANO[obra.planoRecebimento as Plano] : "—"} → ${LABEL_PLANO[d.plano]}`);
    if (formaMudou) trilha.push(`Faturamento: ${forma.faturamento === "SEPARADO" ? `${LABEL_FATURAMENTO.SEPARADO} (${forma.divisaoTipo === "PERCENTUAL" ? `${String(forma.divisaoMateriais).replace(".", ",")}% de materiais` : `${reais(forma.divisaoMateriais!)} de materiais`})` : LABEL_FATURAMENTO.SERVICO}`);
    if ((obra.recebimentoObs ?? null) !== d.recebimentoObs) trilha.push("Observação do recebimento alterada");
    const motivoSaida = `Saiu do plano de recebimento da obra ${obra.numero}`;
    for (const l of saem) {
      for (const c of l.contas.filter(viva)) await cancelarConta(tx, empresaId, c.id, motivoSaida, quem.usuarioId);
      await tx.projetoParcela.delete({ where: { id: l.id } });
      trilha.push(`Saiu: ${LABEL_TIPO_LINHA[l.tipo as TipoLinha].toLowerCase()} de ${reais(Number(l.valor))} (${dia(l.vencimento).split("-").reverse().join("/")})`);
    }

    const parcelas = d.linhas.filter((l) => l.tipo === "PARCELA").length;
    let nParcela = 0;
    for (const [i, l] of d.linhas.entries()) {
      if (l.tipo === "PARCELA") nParcela++;
      const a = l.id ? antes.get(l.id)! : null;
      const linhaId = a
        ? (await tx.projetoParcela.update({ where: { id: a.id }, data: { tipo: l.tipo, ordem: i + 1, vencimento: paraData(l.vencimento), valor: l.valor }, select: { id: true } })).id
        : (await tx.projetoParcela.create({ data: { empresaId, projetoId, tipo: l.tipo, ordem: i + 1, vencimento: paraData(l.vencimento), valor: l.valor }, select: { id: true } })).id;
      if (!a) trilha.push(`Nova: ${LABEL_TIPO_LINHA[l.tipo].toLowerCase()} de ${reais(l.valor)} (${l.vencimento.split("-").reverse().join("/")})`);
      else if (dia(a.vencimento) !== l.vencimento || Number(a.valor) !== l.valor) trilha.push(`${LABEL_TIPO_LINHA[l.tipo]}: ${reais(Number(a.valor))} em ${dia(a.vencimento).split("-").reverse().join("/")} → ${reais(l.valor)} em ${l.vencimento.split("-").reverse().join("/")}`);
      if (a && travadaDe(a)) continue; // a conta andou: fica como está
      // As contas da linha: uma por documento (único, ou materiais e serviços)
      const vivas = (a?.contas ?? []).filter(viva);
      const desejadas = documentosDaCobranca(l.valor, forma, valorFechado);
      for (const doc of desejadas) {
        const existente = vivas.find((c) => (c.projetoDocumento ?? null) === doc.documento);
        const dados = { valor: doc.valor, dataVencimento: paraData(l.vencimento), descricao: descricaoDaConta(l.tipo, nParcela, parcelas, doc.documento, obra) };
        if (existente) {
          if (Number(existente.valor) !== doc.valor || !existente.dataVencimento || dia(existente.dataVencimento) !== l.vencimento) {
            await tx.contaReceber.update({ where: { id: existente.id }, data: dados });
            await registrarEventoCR({ empresaId, contaReceberId: existente.id, tipo: "EDITADA", detalhe: `Plano de recebimento da obra ${obra.numero}: ${reais(doc.valor)} em ${l.vencimento.split("-").reverse().join("/")}`, usuarioId: quem.usuarioId }, tx);
          } else await tx.contaReceber.update({ where: { id: existente.id }, data: { descricao: dados.descricao } });
          continue;
        }
        const numero = await proximoNumeroContaReceber(empresaId, tx);
        const conta = await tx.contaReceber.create({
          data: { empresaId, clienteId: obra.clienteId, clienteCnpj: obra.cliente.cpfCnpj ?? null, numero, status: "PREVISTO", projetoId, projetoParcelaId: linhaId, projetoDocumento: doc.documento, categoriaId: await categoriaPadraoId(tx, empresaId, "OBRA"), ...dados },
          select: { id: true },
        });
        await registrarEventoCR({ empresaId, contaReceberId: conta.id, tipo: "CRIADA", detalhe: `Plano de recebimento da obra ${obra.numero}`, usuarioId: quem.usuarioId }, tx);
      }
      for (const c of vivas) if (!desejadas.some((x) => x.documento === (c.projetoDocumento ?? null))) await cancelarConta(tx, empresaId, c.id, `Forma de faturamento da obra ${obra.numero} alterada`, quem.usuarioId);
    }
    await tx.projeto.update({ where: { id: projetoId }, data: { planoRecebimento: d.plano, ...forma, recebimentoObs: d.recebimentoObs } });
    await atualizarRascunhos(tx, empresaId, projetoId);
    if (trilha.length) await registrar(tx, empresaId, projetoId, quem, "RECEBIMENTO", trilha.join("; ").slice(0, 4000));
  }), { timeout: 60_000, maxWait: 20_000 });
  return carregarPlano(empresaId, projetoId);
}
