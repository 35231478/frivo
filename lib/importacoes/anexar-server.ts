/**
 * IMPORTAÇÕES: anexar o documento a uma conta a pagar que JÁ EXISTE (o "Buscar lançamento" do Conta Azul). O boleto ou a
 * nota chega depois de a despesa estar lançada: em vez de criar outra, o arquivo vira anexo da conta e o documento sai
 * da fila como Lançado, ligado a ela. O valor, o vencimento e o resto da conta não mudam.
 *
 * As contas parecidas (mesmo valor e mesmo fornecedor ou vencimento) vêm primeiro. Empresa sempre a da sessão; conta de
 * folha só para quem vê a folha, também na hora de gravar.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { formatarCpfCnpj } from "@/lib/utils";
import { condicoesDaFolha } from "@/lib/financeiro/sigilo-folha-server";
import { ErroFila, anexoDoDocumento, detalheDoDocumento } from "@/lib/importacoes/servidor";

export interface ContaDoDocumento {
  id: string; numero: string; descricao: string; fornecedor: string; valor: number;
  /** "AAAA-MM-DD" */
  vencimento: string | null;
  paga: boolean;
  /** Mesmo valor e mesmo fornecedor ou vencimento do documento */
  parecida: boolean;
}

const SELECT = { id: true, numero: true, descricao: true, fornecedor: true, valorTotal: true, dataVencimento: true, status: true } as const;
const MAX_CONTAS = 20;
const soFora = async (empresaId: string, semFolha: boolean): Promise<Prisma.ContaPagarWhereInput[]> => (semFolha ? [(await condicoesDaFolha(empresaId)).semFolha] : []);

export async function contasParaDocumento(empresaId: string, docId: string, q: string, semFolha: boolean): Promise<ContaDoDocumento[]> {
  const d = await detalheDoDocumento(empresaId, docId);
  if (!d) throw new ErroFila("Documento não encontrado. Atualize a página.", 404);
  const texto = q.trim().slice(0, 100);
  const cnpj = d.leitura?.fornecedorDocumento?.replace(/\D/g, "") || null;
  const doFornecedor: Prisma.ContaPagarWhereInput[] = [
    ...(d.fornecedor ? [{ fornecedorId: d.fornecedor.id }] : []),
    ...(cnpj ? [{ fornecedorCnpj: { in: [cnpj, formatarCpfCnpj(cnpj)] } }] : []),
  ];
  const vencimento = d.dados.vencimento ? new Date(`${d.dados.vencimento}T00:00:00.000Z`) : null;
  const noVencimento: Prisma.ContaPagarWhereInput[] = vencimento ? [{ dataVencimento: { gte: vencimento, lt: new Date(vencimento.getTime() + 86_400_000) } }] : [];
  const base: Prisma.ContaPagarWhereInput = { empresaId, status: { not: "CANCELADO" } };
  const fora = await soFora(empresaId, semFolha);
  const comTexto: Prisma.ContaPagarWhereInput[] = texto
    ? [{ OR: (["numero", "descricao", "fornecedor"] as const).map((c) => ({ [c]: { contains: texto, mode: "insensitive" as const } })) }] : [];
  const perto = [...doFornecedor, ...noVencimento];
  const [parecidas, outras] = await Promise.all([
    d.dados.valor != null && perto.length
      ? prisma.contaPagar.findMany({ where: { ...base, valorTotal: d.dados.valor, AND: [...fora, ...comTexto, { OR: perto }] }, select: SELECT, orderBy: [{ dataVencimento: "desc" }, { id: "desc" }], take: 5 })
      : [],
    texto || doFornecedor.length
      ? prisma.contaPagar.findMany({ where: { ...base, AND: [...fora, ...(texto ? comTexto : [{ OR: doFornecedor }])] }, select: SELECT, orderBy: [{ dataVencimento: "desc" }, { id: "desc" }], take: MAX_CONTAS })
      : [],
  ]);
  const ids = new Set(parecidas.map((c) => c.id));
  const tela = (c: (typeof outras)[number], parecida: boolean): ContaDoDocumento => ({
    id: c.id, numero: c.numero, descricao: c.descricao, fornecedor: c.fornecedor, valor: Number(c.valorTotal),
    vencimento: c.dataVencimento?.toISOString().slice(0, 10) ?? null, paga: c.status === "PAGO_TOTAL", parecida,
  });
  return [...parecidas.map((c) => tela(c, true)), ...outras.filter((c) => !ids.has(c.id)).map((c) => tela(c, false))].slice(0, MAX_CONTAS);
}

export async function anexarNaConta(empresaId: string, usuarioId: string | null, docId: string, contaId: string, semFolha: boolean) {
  const fora = await soFora(empresaId, semFolha);
  return prisma.$transaction(async (tx) => {
    const conta = await tx.contaPagar.findFirst({ where: { id: contaId, empresaId, AND: fora }, select: { id: true, numero: true, status: true } });
    if (!conta) throw new ErroFila("Conta a pagar não encontrada. Atualize a página.", 404);
    if (conta.status === "CANCELADO") throw new ErroFila("Esta conta foi cancelada. Escolha outra.", 409);
    // Pega a linha: dois pedidos ao mesmo tempo (ou um Criar despesa junto) nunca usam o mesmo documento duas vezes
    const pegou = await tx.documentoImportado.updateMany({
      where: { id: docId, empresaId, situacao: "PENDENTE" }, data: { situacao: "LANCADO", contaPagarId: conta.id, resolvidoEm: new Date(), resolvidoPorId: usuarioId },
    });
    if (pegou.count !== 1) {
      const existe = await tx.documentoImportado.count({ where: { id: docId, empresaId } });
      throw existe ? new ErroFila("Este documento já saiu da fila.", 409) : new ErroFila("Documento não encontrado. Atualize a página.", 404);
    }
    const a = await tx.documentoImportado.findUniqueOrThrow({
      where: { id: docId }, select: { nome: true, tipo: true, tamanho: true, conteudo: true, chaveArquivo: true, sha256: true, arquivoPendente: true },
    });
    await tx.contaPagarAnexo.create({ data: anexoDoDocumento(empresaId, conta.id, usuarioId, a) });
    return { contaId: conta.id, numero: conta.numero };
  }, { timeout: 20_000, maxWait: 10_000 });
}
