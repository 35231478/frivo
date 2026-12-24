/**
 * Excluir a conta financeira com lançamentos (lib/financeiro/encerrar-conta.ts): tudo numa transação, só da empresa de
 * quem chama. O saldo passa por uma transferência de hoje (a regra de sempre, transferencias-server); os em aberto, as
 * repetições, os contratos e os cartões que ela paga trocam de conta; baixas, transferências antigas e extrato não mudam.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { hojeBR } from "@/lib/periodo";
import { formatarMoeda } from "@/lib/utils";
import { saldosDaEmpresa, type Db } from "@/lib/financeiro/movimentos-server";
import { criarTransferencia } from "@/lib/financeiro/transferencias-server";
import { bloqueioBoletoDaConta, usosDaConta } from "@/lib/financeiro/contas-bancarias-server";
import { registrarTrilha } from "@/lib/auditoria/trilha-server";
import {
  contaEncerrada, MSG_ENCERRAR, nomeDaEncerrada, partesEmAberto, precisaDeDestino, temSaldoParaMover, type EmAbertoNaConta, type SituacaoExclusao,
} from "@/lib/financeiro/encerrar-conta";

const receitasAbertas = (empresaId: string, id: string): Prisma.ContaReceberWhereInput => ({
  empresaId, contaBancariaId: id, excluidaEm: null, status: { notIn: ["RECEBIDO", "CANCELADO", "PARCELADO", "PERDA", "RENEGOCIADO"] },
});
const despesasAbertas = (empresaId: string, id: string): Prisma.ContaPagarWhereInput => ({ empresaId, contaBancariaId: id, status: { in: ["PENDENTE", "PAGO_PARCIAL", "VENCIDO"] } });
const contratosVivos = (empresaId: string, id: string): Prisma.ContratoWhereInput => ({ empresaId, contaBancariaId: id, status: { notIn: ["ENCERRADO", "CANCELADO"] } });

async function emAbertoNaConta(empresaId: string, id: string, db: Db): Promise<EmAbertoNaConta> {
  const daConta = { empresaId, contaBancariaId: id };
  const [receitas, despesas, receitasRepetem, despesasRepetem, contratos, cartoes] = await Promise.all([
    db.contaReceber.count({ where: receitasAbertas(empresaId, id) }), db.contaPagar.count({ where: despesasAbertas(empresaId, id) }),
    db.contaReceberRecorrencia.count({ where: daConta }), db.contaPagarRecorrencia.count({ where: daConta }),
    db.contrato.count({ where: contratosVivos(empresaId, id) }), db.contaBancaria.count({ where: { empresaId, contaPagamentoId: id } }),
  ]);
  return { receitas, despesas, receitasRepetem, despesasRepetem, contratos, cartoes };
}

type ContaMinima = { id: string; nome: string; ativo: boolean; tipo: string | null; padrao: boolean };
async function situacao(empresaId: string, conta: ContaMinima, agora: Date, db: Db): Promise<SituacaoExclusao> {
  const [usos, emAberto, saldos, boleto] = await Promise.all([
    usosDaConta(empresaId, conta.id, db), emAbertoNaConta(empresaId, conta.id, db), saldosDaEmpresa(empresaId, agora, db), bloqueioBoletoDaConta(empresaId, conta.id, db),
  ]);
  const saldo = Math.round((saldos.porConta.get(conta.id) ?? 0) * 100) / 100;
  const semUso = usos.length === 0 && partesEmAberto(emAberto).length === 0;
  const bloqueio = boleto ?? (!semUso && conta.tipo === "CARTAO_CREDITO" && temSaldoParaMover(saldo) ? MSG_ENCERRAR.fatura(saldo) : null);
  return { semUso, saldo, tipo: conta.tipo, emAberto, bloqueio };
}
const buscar = (empresaId: string, id: string, db: Db) =>
  db.contaBancaria.findFirst({ where: { id, empresaId }, select: { id: true, nome: true, ativo: true, tipo: true, padrao: true } });

/** O que a janela mostra antes de excluir (null = a conta não é da empresa) */
export async function situacaoParaExcluir(empresaId: string, id: string, agora = new Date()): Promise<SituacaoExclusao | null> {
  const conta = await buscar(empresaId, id, prisma);
  return conta && situacao(empresaId, conta, agora, prisma);
}

export type ResultadoEncerrar = { ok: true; nome: string; destino: string | null } | { ok: false; status: number; erro: string };
class Recusa extends Error { constructor(readonly status: number, mensagem: string) { super(mensagem); } }

export async function encerrarConta(
  empresaId: string, id: string, destinoId: string | null, usuario: { id: string | null; podeTransferir: boolean }, agora = new Date(),
): Promise<ResultadoEncerrar> {
  try {
    return await prisma.$transaction(async (tx) => {
      // Dois cliques: o segundo espera e encontra a conta já encerrada
      await tx.$queryRaw`SELECT id FROM contas_bancarias WHERE id = ${id} AND empresa_id = ${empresaId} FOR UPDATE`;
      const conta = await buscar(empresaId, id, tx);
      if (!conta) throw new Recusa(404, "Conta não encontrada. Atualize a página.");
      if (contaEncerrada(conta)) throw new Recusa(409, MSG_ENCERRAR.jaEncerrada);
      const s = await situacao(empresaId, conta, agora, tx);
      if (s.bloqueio) throw new Recusa(409, s.bloqueio);
      const destino = destinoId && destinoId !== id ? await buscar(empresaId, destinoId, tx) : null;
      if (precisaDeDestino(s)) {
        if (!destino) throw new Recusa(400, MSG_ENCERRAR.destino);
        if (!destino.ativo) throw new Recusa(400, MSG_ENCERRAR.destinoInativa);
        if (s.emAberto.cartoes && destino.tipo === "CARTAO_CREDITO") throw new Recusa(400, MSG_ENCERRAR.destinoCartao);
        const troca = { contaBancariaId: destino.id }, daConta = { empresaId, contaBancariaId: id };
        // O nome da conta também fica em texto na receita (o `banco` das telas e das planilhas)
        await tx.contaReceber.updateMany({ where: receitasAbertas(empresaId, id), data: { ...troca, banco: destino.nome } });
        await tx.contaPagar.updateMany({ where: despesasAbertas(empresaId, id), data: troca });
        await tx.contaReceberRecorrencia.updateMany({ where: daConta, data: troca });
        await tx.contaPagarRecorrencia.updateMany({ where: daConta, data: troca });
        await tx.contrato.updateMany({ where: contratosVivos(empresaId, id), data: troca });
        await tx.contaBancaria.updateMany({ where: { empresaId, contaPagamentoId: id }, data: { contaPagamentoId: destino.id } });
        if (temSaldoParaMover(s.saldo)) {
          if (!usuario.podeTransferir) throw new Recusa(403, MSG_ENCERRAR.semTransferir);
          const positivo = s.saldo > 0;
          const t = await criarTransferencia(empresaId, usuario.id, {
            contaOrigemId: positivo ? id : destino.id, contaDestinoId: positivo ? destino.id : id, valor: Math.abs(s.saldo),
            data: hojeBR(agora), descricao: `Saldo da conta encerrada ${conta.nome}`.slice(0, 200),
          }, agora, tx);
          if (!t.ok) throw new Recusa(t.status, t.erro);
        }
        if (conta.padrao) await tx.contaBancaria.update({ where: { id: destino.id }, data: { padrao: true } });
      }
      const usados = await tx.contaBancaria.findMany({ where: { empresaId, id: { not: id } }, select: { nome: true } });
      const nome = nomeDaEncerrada(conta.nome, usados.map((c) => c.nome));
      await tx.contaBancaria.update({ where: { id }, data: { ativo: false, padrao: false, nome } });
      const partes = [...(temSaldoParaMover(s.saldo) ? [`Saldo de ${formatarMoeda(s.saldo)}`] : []), ...partesEmAberto(s.emAberto)];
      await registrarTrilha({
        empresaId, usuarioId: usuario.id, grupo: "CADASTRO_FINANCEIRO", acao: "Encerrou a conta financeira", nome: conta.nome,
        ...(destino && partes.length ? { mudancas: [`${partes.join(", ")} para ${destino.nome}`] } : {}),
      }, tx);
      return { ok: true as const, nome, destino: destino && precisaDeDestino(s) ? destino.nome : null };
    }, { timeout: 30_000, maxWait: 10_000 });
  } catch (e) {
    if (e instanceof Recusa) return { ok: false, status: e.status, erro: e.message };
    throw e;
  }
}
