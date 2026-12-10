/**
 * Transferência entre contas no servidor (docs/fluxo-extrato/proposta.md, Parte 3): criar, editar e excluir, sempre
 * só da empresa de quem chama. As regras são as de lib/financeiro/transferencias (as mesmas do formulário e dos testes).
 * Excluir não apaga: guarda quem e quando (`excluidaEm`), e a transferência sai de todas as somas.
 */
import { prisma } from "@/lib/prisma";
import { hojeBR } from "@/lib/periodo";
import { chaveDiaCivil } from "@/lib/fuso";
import type { Db } from "@/lib/financeiro/movimentos-server";
import { dataDepoisDeHoje, errosDasContas, MSG_DATA_FUTURA, type TransferenciaDados } from "@/lib/financeiro/transferencias";

export type ResultadoTransferencia =
  | { ok: true; id: string }
  | { ok: false; status: number; erro: string; campos?: Record<string, string> };

const naoEncontrada: ResultadoTransferencia = { ok: false, status: 404, erro: "Transferência não encontrada." };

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

export async function criarTransferencia(empresaId: string, usuarioId: string | null, d: TransferenciaDados, agora = new Date(), db: Db = prisma): Promise<ResultadoTransferencia> {
  const campos = await conferir(empresaId, d, agora, null, db);
  if (campos) return { ok: false, status: 400, erro: Object.values(campos)[0], campos };
  const t = await db.transferenciaConta.create({
    data: {
      empresaId, contaOrigemId: d.contaOrigemId, contaDestinoId: d.contaDestinoId, data: diaGravado(d.data),
      valor: d.valor, descricao: d.descricao, criadoPorId: usuarioId,
    },
    select: { id: true },
  });
  return { ok: true, id: t.id };
}

export async function editarTransferencia(empresaId: string, id: string, d: TransferenciaDados, agora = new Date(), db: Db = prisma): Promise<ResultadoTransferencia> {
  const antes = await db.transferenciaConta.findFirst({ where: { id, empresaId, excluidaEm: null }, select: { contaOrigemId: true, contaDestinoId: true } });
  if (!antes) return naoEncontrada;
  const campos = await conferir(empresaId, d, agora, antes, db);
  if (campos) return { ok: false, status: 400, erro: Object.values(campos)[0], campos };
  await db.transferenciaConta.update({
    where: { id },
    data: { contaOrigemId: d.contaOrigemId, contaDestinoId: d.contaDestinoId, data: diaGravado(d.data), valor: d.valor, descricao: d.descricao },
  });
  return { ok: true, id };
}

export async function excluirTransferencia(empresaId: string, id: string, usuarioId: string | null, agora = new Date(), db: Db = prisma): Promise<ResultadoTransferencia> {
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
