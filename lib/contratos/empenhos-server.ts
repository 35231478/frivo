import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { decodificarDataUrl, type ArquivoValidado } from "@/lib/anexos-server";
import { camposDoArquivo, criarComArquivo, guardar, type LinhaArquivo } from "@/lib/arquivos/servidor";
import { diferencas } from "@/lib/auditoria/trilha";
import { registrarTrilha } from "@/lib/auditoria/trilha-server";
import { contratoPublico } from "@/lib/contratos/publico-server";
import { TIPOS_EMPENHO, faturadoDoEmpenho, glosaDaFatura, saldoDoEmpenho, type EmpenhoEntrada, type EmpenhoParaVer, type TipoEmpenho } from "@/lib/contratos/empenhos";
import { totaisDoContrato } from "@/lib/contratos/itens";
import { ErroDocumento } from "@/lib/documentos-empresa/servidor";
import { numeroFatura } from "@/lib/faturamento/fatura";
import { diaCivilDeChave } from "@/lib/fuso";
import { registrarPedido } from "@/lib/pedido-cliente/server";
import { formatarMoeda } from "@/lib/utils";

const rotuloDoTipo = (t: string | null) => (t ? TIPOS_EMPENHO[t as keyof typeof TIPOS_EMPENHO] ?? t : null);
type Quem = { empresaId: string; usuarioId: string };
/** A nota que já saiu (ou está saindo): o número dela não muda mais */
const NOTA_EMITIDA = ["ENVIANDO", "PROCESSANDO", "CONCLUIDO"];

/** Os empenhos do contrato, do mais novo ao mais antigo, com o que cada um já pagou e o saldo */
export async function listarEmpenhos(empresaId: string, contratoId: string): Promise<EmpenhoParaVer[]> {
  const l = await prisma.contratoEmpenho.findMany({
    where: { empresaId, contratoId }, orderBy: [{ data: "desc" }, { criadoEm: "desc" }],
    select: {
      id: true, numero: true, tipo: true, data: true, valor: true, valorAnulado: true, observacao: true, arquivoNome: true,
      faturas: { where: { status: { not: "CANCELADA" } }, orderBy: [{ ano: "asc" }, { mes: "asc" }, { criadoEm: "asc" }], select: { id: true, numero: true, status: true, valorLiquido: true } },
    },
  });
  return l.map(({ faturas, ...e }) => {
    const base = { ...e, tipo: e.tipo as TipoEmpenho | null, data: e.data.toISOString().slice(0, 10), valor: Number(e.valor), valorAnulado: Number(e.valorAnulado) };
    const faturado = faturadoDoEmpenho(faturas.map((f) => ({ status: f.status, valorLiquido: Number(f.valorLiquido) })));
    return { ...base, faturado, saldo: saldoDoEmpenho(base, faturado), faturas: faturas.map((f) => ({ id: f.id, numero: numeroFatura(f.numero) })) };
  });
}

/** Os empenhos para a ficha do contrato. null = contrato particular: nada aparece */
export async function empenhosParaVer(empresaId: string, c: { id: string; cliente: { orgaoPublico: boolean } }): Promise<EmpenhoParaVer[] | null> {
  return (await contratoPublico(empresaId, c.id, c.cliente)) ? listarEmpenhos(empresaId, c.id) : null;
}

async function contratoDoEmpenho(empresaId: string, contratoId: string) {
  const c = await prisma.contrato.findFirst({ where: { id: contratoId, empresaId }, select: { id: true, numero: true, cliente: { select: { orgaoPublico: true } } } });
  if (!c) throw new ErroDocumento("Contrato não encontrado. Atualize a página.", 404);
  return c;
}

async function camposArquivo(empresaId: string, arquivo: ArquivoValidado | null) {
  if (!arquivo) return { g: null, campos: {} };
  const g = await guardar(empresaId, "contrato-publico", decodificarDataUrl(arquivo.conteudo) ?? new Uint8Array(), arquivo.tipo);
  return { g: g.ok ? g : null, campos: { arquivoNome: arquivo.nome.slice(0, 200), arquivoTipo: arquivo.tipo, arquivoTamanho: arquivo.tamanho, ...camposDoArquivo(g, arquivo.conteudo) } };
}

const repetido = (e: unknown): never => {
  if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw new ErroDocumento("Este contrato já tem um empenho com esse número.", 409, { numero: "Este contrato já tem um empenho com esse número." });
  throw e;
};

export async function criarEmpenho(q: Quem, contratoId: string, d: EmpenhoEntrada, arquivo: ArquivoValidado | null): Promise<{ id: string }> {
  const c = await contratoDoEmpenho(q.empresaId, contratoId);
  if (!(await contratoPublico(q.empresaId, c.id, c.cliente))) throw new ErroDocumento("O empenho é só do contrato com órgão público ou Sistema S.", 409);
  const { g, campos } = await camposArquivo(q.empresaId, arquivo);
  const novo = await criarComArquivo([g], () => prisma.contratoEmpenho.create({
    data: { empresaId: q.empresaId, contratoId, criadoPorId: q.usuarioId, ...d, data: diaCivilDeChave(d.data)!, ...campos }, select: { id: true },
  })).catch(repetido);
  await registrarTrilha({ ...q, grupo: "CONTRATO", acao: "Cadastrou o empenho", nome: `${d.numero}, contrato ${c.numero}`, mudancas: [formatarMoeda(d.valor)] });
  return novo;
}

export async function editarEmpenho(q: Quem, contratoId: string, id: string, d: EmpenhoEntrada, arquivo: ArquivoValidado | null): Promise<void> {
  const c = await contratoDoEmpenho(q.empresaId, contratoId);
  const antes = await prisma.contratoEmpenho.findFirst({ where: { id, contratoId, empresaId: q.empresaId }, select: { numero: true, tipo: true, data: true, valor: true, valorAnulado: true } });
  if (!antes) throw new ErroDocumento("Empenho não encontrado. Atualize a página.", 404);
  const { g, campos } = await camposArquivo(q.empresaId, arquivo);
  await criarComArquivo([g], () => prisma.$transaction(async (tx) => {
    await tx.contratoEmpenho.update({ where: { id }, data: { ...d, data: diaCivilDeChave(d.data)!, ...campos } });
    // O número certo vai para as faturas dele que ainda não tiveram nota (é ele que sai na NFS-e); a que já teve fica como saiu
    if (d.numero !== antes.numero) await tx.medicao.updateMany({
      where: { empresaId: q.empresaId, empenhoId: id, pcNumero: antes.numero, status: { not: "CANCELADA" }, notasFiscais: { none: { status: { in: NOTA_EMITIDA } } } },
      data: { pcNumero: d.numero },
    });
  })).catch(repetido);
  const mudancas = diferencas([
    { key: "numero", label: "Número" }, { key: "tipo", label: "Tipo" }, { key: "data", label: "Data", formato: "data" }, { key: "valor", label: "Valor", formato: "moeda" }, { key: "valorAnulado", label: "Valor anulado", formato: "moeda" },
  ], { ...antes, tipo: rotuloDoTipo(antes.tipo) }, { ...d, tipo: rotuloDoTipo(d.tipo), data: diaCivilDeChave(d.data) });
  if (mudancas.length || arquivo) await registrarTrilha({ ...q, grupo: "CONTRATO", acao: "Editou o empenho", nome: `${d.numero}, contrato ${c.numero}`, mudancas: mudancas.length ? mudancas : ["Arquivo trocado"] });
}

/** Só o empenho que nenhuma fatura usou (engano de cadastro; a cancelada não conta, como no saldo). O que já pagou fica: o que mudou no órgão é anulação */
export async function excluirEmpenho(q: Quem, contratoId: string, id: string): Promise<void> {
  const c = await contratoDoEmpenho(q.empresaId, contratoId);
  const e = await prisma.contratoEmpenho.findFirst({ where: { id, contratoId, empresaId: q.empresaId }, select: { numero: true } });
  if (!e) throw new ErroDocumento("Empenho não encontrado. Atualize a página.", 404);
  const r = await prisma.contratoEmpenho.deleteMany({ where: { id, empresaId: q.empresaId, faturas: { none: { status: { not: "CANCELADA" } } } } });
  if (!r.count) throw new ErroDocumento("Há faturas neste empenho. Informe o valor anulado em vez de excluir.", 409);
  await registrarTrilha({ ...q, grupo: "CONTRATO", acao: "Excluiu o empenho", nome: `${e.numero}, contrato ${c.numero}` });
}

export const arquivoDoEmpenho = async (empresaId: string, contratoId: string, id: string): Promise<(LinhaArquivo & { nome: string; tamanho: number | null }) | null> => {
  const e = await prisma.contratoEmpenho.findFirst({ where: { id, contratoId, empresaId, arquivoNome: { not: null } }, select: { arquivoNome: true, arquivoTipo: true, arquivoTamanho: true, conteudo: true, chaveArquivo: true } });
  return e && { nome: e.arquivoNome!, tipo: e.arquivoTipo, tamanho: e.arquivoTamanho, conteudo: e.conteudo, chaveArquivo: e.chaveArquivo };
};

export interface EmpenhoNaFatura {
  /** O empenho escolhido; null = nenhum */
  atual: string | null;
  opcoes: Pick<EmpenhoParaVer, "id" | "numero" | "saldo">[];
  contratoId: string; glosa: number; glosaMotivo: string | null;
}

/** O empenho e a glosa na ficha da fatura. null = não é fatura de contrato público, ou não há o que mostrar */
export async function empenhoNaFatura(empresaId: string, m: { contratoId: string | null; empenhoId: string | null; glosaMotivo: string | null; valorTotal: unknown; valorLiquido: unknown }): Promise<EmpenhoNaFatura | null> {
  if (!m.contratoId) return null;
  const c = await prisma.contrato.findFirst({
    where: { id: m.contratoId, empresaId }, select: { id: true, descontoTipo: true, desconto: true, itens: { select: { quantidade: true, valorUnitario: true } }, cliente: { select: { orgaoPublico: true } } },
  });
  const empenhos = c && await empenhosParaVer(empresaId, c);
  if (!c || !empenhos) return null;
  const doContrato = totaisDoContrato(c.itens.map((i) => ({ quantidade: Number(i.quantidade), valorUnitario: Number(i.valorUnitario) })), { tipo: c.descontoTipo, valor: c.desconto == null ? null : Number(c.desconto) }).desconto;
  const glosa = glosaDaFatura(Number(m.valorTotal) - Number(m.valorLiquido), doContrato);
  if (!empenhos.length && !glosa) return null;
  return { atual: m.empenhoId, opcoes: empenhos.map(({ id, numero, saldo }) => ({ id, numero, saldo })), contratoId: c.id, glosa, glosaMotivo: m.glosaMotivo };
}

/**
 * Liga a fatura ao empenho (ou desliga) e grava o motivo da glosa. O número do empenho é o pedido do cliente: a fatura que
 * espera o pedido segue pelo mesmo caminho do Informar pedido, e a que ainda não o tem recebe o número, que vai para a nota.
 */
export async function gravarEmpenhoDaFatura(q: Quem, medicaoId: string, d: { empenhoId?: string | null; glosaMotivo?: string | null }): Promise<void> {
  const m = await prisma.medicao.findFirst({
    where: { id: medicaoId, empresaId: q.empresaId },
    select: { status: true, contratoId: true, pcNumero: true, empenho: { select: { numero: true } }, notasFiscais: { where: { status: { in: NOTA_EMITIDA } }, select: { id: true }, take: 1 } },
  });
  if (!m) throw new ErroDocumento("Fatura não encontrada. Atualize a página.", 404);
  if (m.status === "CANCELADA") throw new ErroDocumento("A fatura está cancelada.", 409);
  const dados: Prisma.MedicaoUncheckedUpdateInput = {};
  if (d.glosaMotivo !== undefined) dados.glosaMotivo = d.glosaMotivo;
  if (d.empenhoId !== undefined) {
    const e = d.empenhoId ? await prisma.contratoEmpenho.findFirst({ where: { id: d.empenhoId, empresaId: q.empresaId, contratoId: m.contratoId ?? "" }, select: { id: true, numero: true } }) : null;
    if (d.empenhoId && !e) throw new ErroDocumento("Empenho não encontrado neste contrato. Atualize a página.", 404);
    if (e && m.status === "AGUARDANDO_PC") {
      const r = await registrarPedido(q, { numero: e.numero }, { medicaoId });
      if (!r.ok) throw new ErroDocumento(r.erro, r.status);
    } else if (!m.notasFiscais.length && (e ? !m.pcNumero || m.pcNumero === m.empenho?.numero : m.pcNumero && m.pcNumero === m.empenho?.numero)) {
      dados.pcNumero = e?.numero ?? null; // o número que a pessoa digitou à mão não é trocado
      dados.pcRecebidoEm = e ? new Date() : null;
    }
    dados.empenhoId = e?.id ?? null;
  }
  await prisma.medicao.update({ where: { id: medicaoId }, data: dados });
}
