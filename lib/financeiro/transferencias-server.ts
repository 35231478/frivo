/**
 * Transferência entre contas no servidor (docs/fluxo-extrato/proposta.md, Parte 3): criar, editar e excluir, sempre
 * só da empresa de quem chama. As regras são as de lib/financeiro/transferencias (as mesmas do formulário e dos testes).
 * Excluir não apaga: guarda quem e quando (`excluidaEm`), e a transferência sai de todas as somas.
 */
import type { Prisma } from "@prisma/client";
import { diferencas, type CampoTrilha } from "@/lib/auditoria/trilha";
import { registrarTrilha } from "@/lib/auditoria/trilha-server";
import { prisma } from "@/lib/prisma";
import { hojeBR } from "@/lib/periodo";
import { chaveDiaCivil } from "@/lib/fuso";
import type { Db } from "@/lib/financeiro/movimentos-server";
import { dataDepoisDeHoje, errosDasContas, MSG_DATA_FUTURA, type TransferenciaDados } from "@/lib/financeiro/transferencias";
import { formatarMoeda } from "@/lib/utils";
import { JANELA_DINHEIRO_MS, msgRepetida, REPETIDA } from "@/lib/ao-mesmo-tempo/repetida";
import { ligacoesDoAlvo, linhaDoAviso, mensagemConciliado, type AcaoBloqueada } from "@/lib/financeiro/conciliacao-guarda";

/** Transferência conciliada com o extrato do banco: só a descrição muda; excluir pede desfazer a conciliação antes */
async function bloqueioConciliada(empresaId: string, id: string, acao: AcaoBloqueada, db: Db): Promise<ResultadoTransferencia | null> {
  const ligs = await ligacoesDoAlvo(db, empresaId, { transferencias: [id] });
  if (!ligs.length) return null;
  const linhas = [...new Map(ligs.map((l) => [l.extratoItem.id, linhaDoAviso(l)])).values()];
  return { ok: false, status: 409, erro: mensagemConciliado(acao, linhas, false) };
}

export type ResultadoTransferencia =
  | { ok: true; id: string }
  | { ok: false; status: number; erro: string; campos?: Record<string, string>; repetida?: true };

const CAMPOS_DA_TRILHA: readonly CampoTrilha[] = [
  { key: "origem", label: "Conta de origem" }, { key: "destino", label: "Conta de destino" }, { key: "data", label: "Data", formato: "data" },
  { key: "valor", label: "Valor", formato: "moeda" }, { key: "descricao", label: "Descrição" },
];
const naoEncontrada: ResultadoTransferencia = { ok: false, status: 404, erro: "Transferência não encontrada. Atualize a página." };

/** O dia gravado: o dia civil à meia-noite UTC (como as outras datas de dia do financeiro) */
const diaGravado = (data: string) => new Date(`${data}T00:00:00Z`);

async function conferir(empresaId: string, d: TransferenciaDados, agora: Date, antes: { contaOrigemId: string; contaDestinoId: string } | null, db: Db) {
  const contas = await db.contaBancaria.findMany({
    where: { empresaId, id: { in: [d.contaOrigemId, d.contaDestinoId] } }, select: { id: true, ativo: true },
  });
  const campos = errosDasContas(d, contas, antes);
  if (dataDepoisDeHoje(d.data, hojeBR(agora))) campos.data = MSG_DATA_FUTURA;
  return Object.keys(campos).length ? campos : null;
}

/**
 * `opcoes.faturaMes`: C7, a fatura do cartão que esta transferência paga (só o "Pagar fatura" manda).
 * `opcoes.conferirRepetida`: a pessoa lançou na tela; a mesma transferência (contas, valor e data) já registrada hoje é
 * recusada com quem e a hora. As da mesma empresa entram em fila.
 */
export async function criarTransferencia(
  empresaId: string, usuarioId: string | null, d: TransferenciaDados, agora = new Date(), db: Db = prisma, opcoes: {
    faturaMes?: string; conferirRepetida?: boolean;
    /** O que se grava junto, na mesma transação (o "Pagar fatura" dá a baixa nas compras): se falhar, nada fica */
    junto?: (tx: Prisma.TransactionClient) => Promise<void>;
  } = {},
): Promise<ResultadoTransferencia> {
  const campos = await conferir(empresaId, d, agora, null, db);
  if (campos) return { ok: false, status: 400, erro: Object.values(campos)[0], campos };
  if (opcoes.conferirRepetida || opcoes.junto) {
    return prisma.$transaction(async (tx): Promise<ResultadoTransferencia> => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`transferencia:${empresaId}`}))`;
      const igual = opcoes.conferirRepetida && await tx.transferenciaConta.findFirst({
        where: {
          empresaId, contaOrigemId: d.contaOrigemId, contaDestinoId: d.contaDestinoId, data: diaGravado(d.data), valor: d.valor, excluidaEm: null,
          criadoEm: { gte: new Date(Date.now() - JANELA_DINHEIRO_MS) },
        },
        orderBy: { criadoEm: "desc" }, select: { criadoEm: true, criadoPor: { select: { nome: true } } },
      });
      if (igual) return { ok: false, status: 409, erro: msgRepetida(`Transferência de ${formatarMoeda(d.valor)}`, igual.criadoPor?.nome, igual.criadoEm), ...REPETIDA };
      const r = await criarTransferencia(empresaId, usuarioId, d, agora, tx, { faturaMes: opcoes.faturaMes });
      if (r.ok) await opcoes.junto?.(tx);
      return r;
    }, { timeout: 60_000, maxWait: 10_000 });
  }
  const t = await db.transferenciaConta.create({
    data: {
      empresaId, contaOrigemId: d.contaOrigemId, contaDestinoId: d.contaDestinoId, data: diaGravado(d.data),
      valor: d.valor, descricao: d.descricao, criadoPorId: usuarioId, ...(opcoes.faturaMes && { faturaMes: opcoes.faturaMes }),
    },
    select: { id: true },
  });
  return { ok: true, id: t.id };
}

/** O que mudou fica no Financeiro › Histórico, com quem editou (a transferência não tem tabela de eventos) */
export async function editarTransferencia(empresaId: string, id: string, d: TransferenciaDados, agora = new Date(), db: Db = prisma, usuarioId: string | null = null): Promise<ResultadoTransferencia> {
  const antes = await db.transferenciaConta.findFirst({
    where: { id, empresaId, excluidaEm: null },
    select: { contaOrigemId: true, contaDestinoId: true, data: true, valor: true, descricao: true, contaOrigem: { select: { nome: true } }, contaDestino: { select: { nome: true } } },
  });
  if (!antes) return naoEncontrada;
  const soDescricao = antes.contaOrigemId === d.contaOrigemId && antes.contaDestinoId === d.contaDestinoId
    && antes.data.toISOString().slice(0, 10) === d.data && Math.round(Number(antes.valor) * 100) === Math.round(Number(d.valor) * 100);
  if (!soDescricao) {
    const travada = await bloqueioConciliada(empresaId, id, "alterar", db);
    if (travada) return travada;
  }
  const campos = await conferir(empresaId, d, agora, antes, db);
  if (campos) return { ok: false, status: 400, erro: Object.values(campos)[0], campos };
  const depois = await db.transferenciaConta.update({
    where: { id },
    data: { contaOrigemId: d.contaOrigemId, contaDestinoId: d.contaDestinoId, data: diaGravado(d.data), valor: d.valor, descricao: d.descricao },
    select: { data: true, valor: true, descricao: true, contaOrigem: { select: { nome: true } }, contaDestino: { select: { nome: true } } },
  });
  const daTrilha = (t: typeof depois) => ({ origem: t.contaOrigem.nome, destino: t.contaDestino.nome, data: t.data, valor: t.valor, descricao: t.descricao });
  const mudancas = diferencas(CAMPOS_DA_TRILHA, daTrilha(antes), daTrilha(depois));
  if (mudancas.length) await registrarTrilha({ empresaId, usuarioId, grupo: "TRANSFERENCIA", acao: "Editou a transferência", nome: depois.descricao, mudancas });
  return { ok: true, id };
}

export async function excluirTransferencia(empresaId: string, id: string, usuarioId: string | null, agora = new Date(), db: Db = prisma): Promise<ResultadoTransferencia> {
  const travada = await bloqueioConciliada(empresaId, id, "excluir", db);
  if (travada) return travada;
  const r = await db.transferenciaConta.updateMany({ where: { id, empresaId, excluidaEm: null }, data: { excluidaEm: agora, excluidaPorId: usuarioId } });
  return r.count ? { ok: true, id } : naoEncontrada;
}

/** A transferência para a gaveta de editar (null = não é da empresa ou foi excluída) */
export async function transferenciaParaEditar(empresaId: string, id: string, db: Db = prisma) {
  const t = await db.transferenciaConta.findFirst({
    where: { id, empresaId, excluidaEm: null },
    select: { id: true, contaOrigemId: true, contaDestinoId: true, data: true, valor: true, descricao: true },
  });
  return t && { ...t, data: chaveDiaCivil(t.data), valor: Number(t.valor) };
}
