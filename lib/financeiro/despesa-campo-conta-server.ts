/**
 * DESPESA DE CAMPO PAGA PELA EMPRESA → conta a pagar JÁ PAGA (decisão do dono do produto, 12/12). Lado do banco; as
 * regras puras ficam em lib/financeiro/despesa-campo-conta.ts.
 *
 * Na aprovação (dentro da mesma transação, com a despesa já travada como APROVADA): cria a conta a pagar com a
 * categoria da despesa (o mapa de categorias), o centro de custo (o escolhido na aprovação ou o da política de
 * reembolso), competência e vencimento no dia da despesa, o comprovante anexado (o mesmo arquivo do cupom: nada é
 * copiado no armazenamento) e um pagamento integral na conta ou no cartão que pagou. A despesa fica ligada à conta
 * (despesas_campo.conta_pagar_id, 1-1): o custo da OS e a conta são o mesmo registro, e o DRE vê só a conta.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { identificarTipo } from "@/lib/anexos";
import { lerBytes } from "@/lib/arquivos/servidor";
import { proximoNumeroContaPagar } from "@/lib/financeiro-server";
import { chaveDiaCivil } from "@/lib/fuso";
import { registrarPagamentoPagar } from "@/lib/financeiro/pagamento-pagar-server";
import { categoriaDaDespesa, configDaEmpresa } from "@/lib/reembolso/servidor";
import type { CategoriaDespesa } from "@/lib/tecnico/despesas";
import {
  contaSugerida, descricaoDespesaEmpresa, favorecidoDespesaEmpresa, meioDaConta, MSG_CONTA_INVALIDA, observacaoDespesaEmpresa,
  type ContaDaEmpresa,
} from "@/lib/financeiro/despesa-campo-conta";
import { exigirMesAberto } from "@/lib/financeiro/mes-fechado-server";

type Db = Prisma.TransactionClient | typeof prisma;

/** As contas financeiras ativas da empresa (caixa, contas bancárias e cartões), para o seletor e a sugestão */
export async function contasParaDespesa(empresaId: string, db: Db = prisma): Promise<ContaDaEmpresa[]> {
  return db.contaBancaria.findMany({ where: { empresaId, ativo: true }, orderBy: { nome: "asc" }, select: { id: true, nome: true, tipo: true } });
}

/** A conta sugerida para UMA despesa (a gravada, a única do meio ou a única da empresa) */
export async function contaSugeridaDaDespesa(empresaId: string, d: { contaBancariaId: string | null; pagamentoMeio: string | null }, db: Db = prisma) {
  const contas = await contasParaDespesa(empresaId, db);
  return { contas, sugerida: contaSugerida(contas, { contaBancariaId: d.contaBancariaId, meio: d.pagamentoMeio }) };
}

/** O comprovante pronto para virar anexo da conta (lido FORA da transação: pode ir ao armazenamento) */
export interface ComprovantePronto { nome: string; tipo: string; tamanho: number; conteudo: string; chaveArquivo: string | null; sha256: string | null; arquivoPendente: boolean }

export async function comprovanteDaDespesa(despesaId: string): Promise<ComprovantePronto | null> {
  const f = await prisma.despesaCampoFoto.findUnique({ where: { despesaId }, select: { conteudo: true, chaveArquivo: true, sha256: true, arquivoPendente: true } });
  if (!f || (!f.chaveArquivo && !f.conteudo)) return null;
  const bytes = await lerBytes(f).catch(() => null);
  const doDataUrl = /^data:([^;,]+)/.exec(f.conteudo)?.[1] ?? null;
  const tipo = (bytes && identificarTipo(bytes)) || doDataUrl || "image/jpeg";
  const ext = tipo === "image/png" ? "png" : tipo === "image/webp" ? "webp" : tipo === "image/heic" ? "heic" : tipo === "application/pdf" ? "pdf" : "jpg";
  return {
    nome: `comprovante-despesa-de-campo.${ext}`, tipo, tamanho: bytes?.length ?? 0,
    // Com chave, a conta aponta para o MESMO arquivo do cupom (o armazenamento nunca apaga arquivo referenciado)
    conteudo: f.chaveArquivo ? "" : f.conteudo, chaveArquivo: f.chaveArquivo, sha256: f.sha256, arquivoPendente: f.arquivoPendente,
  };
}

export interface ContaDaDespesaEmpresa { contaPagarId: string; numero: string; conta: { id: string; nome: string; cartao: boolean } }

export class ErroContaDespesa extends Error {
  constructor(public status: number, mensagem: string) { super(mensagem); }
}

/**
 * Cria a conta a pagar JÁ PAGA da despesa aprovada (dentro da transação da aprovação). `contaBancariaId` é a conta
 * escolhida (ou a sugerida); precisa ser ativa e da empresa.
 */
export async function lancarContaPagaDaDespesa(tx: Prisma.TransactionClient, p: {
  empresaId: string; despesaId: string; contaBancariaId: string; usuarioId: string;
  categoriaId?: string | null; centroCustoId?: string | null; comprovante: ComprovantePronto | null;
}): Promise<ContaDaDespesaEmpresa> {
  const conta = await tx.contaBancaria.findFirst({ where: { id: p.contaBancariaId, empresaId: p.empresaId, ativo: true }, select: { id: true, nome: true, tipo: true } });
  if (!conta) throw new ErroContaDespesa(422, MSG_CONTA_INVALIDA);
  const d = await tx.despesaCampo.findUniqueOrThrow({
    where: { id: p.despesaId },
    select: {
      categoria: true, valor: true, data: true, descricao: true, pagamentoMeio: true, contaPagarId: true,
      tecnico: { select: { nome: true } }, ordemServico: { select: { numero: true, chamadoNumero: true } },
    },
  });
  if (d.contaPagarId) throw new ErroContaDespesa(409, "Esta despesa já tem conta a pagar.");
  await exigirMesAberto(tx, p.empresaId, [d.data]);
  const categoria = d.categoria as CategoriaDespesa;
  const osNumero = d.ordemServico ? d.ordemServico.chamadoNumero ?? d.ordemServico.numero : null;
  const dia = chaveDiaCivil(d.data);
  const cfg = await configDaEmpresa(p.empresaId, tx);
  const centroPedido = p.centroCustoId === undefined ? cfg.centroCustoId : p.centroCustoId;
  const centro = centroPedido && (await tx.centroCusto.count({ where: { id: centroPedido, empresaId: p.empresaId } })) ? centroPedido : null;
  const valor = Number(d.valor);
  const cartao = meioDaConta(conta.tipo) === "CARTAO";
  // Cartão → cartão; caixa → dinheiro; conta bancária: a forma fica em aberto (pode ter sido PIX, débito, transferência)
  const forma = cartao ? ("CARTAO" as const) : conta.tipo === "CAIXINHA" ? ("DINHEIRO" as const) : null;
  const criada = await tx.contaPagar.create({
    data: {
      empresaId: p.empresaId, numero: await proximoNumeroContaPagar(p.empresaId, tx),
      fornecedor: favorecidoDespesaEmpresa(d.tecnico.nome),
      descricao: descricaoDespesaEmpresa({ categoria, osNumero, descricao: d.descricao }),
      valorTotal: valor, valorPago: 0, saldoRestante: valor, status: "PENDENTE",
      dataVencimento: new Date(dia), dataCompetencia: new Date(dia),
      categoriaId: await categoriaDaDespesa(tx, p.empresaId, categoria, p.categoriaId),
      centroCustoId: centro, contaBancariaId: conta.id, banco: conta.nome,
      formaPagamento: forma,
      observacao: observacaoDespesaEmpresa({ colaborador: d.tecnico.nome, data: dia, osNumero, meio: d.pagamentoMeio }),
      criadoPorId: p.usuarioId,
      ...(p.comprovante && { anexos: { create: { empresaId: p.empresaId, ...p.comprovante, criadoPorId: p.usuarioId } } }),
    },
    select: { id: true, numero: true },
  });
  await registrarPagamentoPagar(tx, {
    empresaId: p.empresaId, contaId: criada.id,
    pagamento: {
      valor, dataPagamento: new Date(dia), contaBancariaId: conta.id, banco: conta.nome,
      formaPagamento: forma,
      observacao: "Pago em campo (despesa de campo aprovada).", usuarioId: p.usuarioId, aprovadaNoCampo: true,
    },
  });
  await tx.despesaCampo.update({ where: { id: p.despesaId }, data: { contaPagarId: criada.id, contaBancariaId: conta.id } });
  return { contaPagarId: criada.id, numero: criada.numero, conta: { id: conta.id, nome: conta.nome, cartao } };
}
