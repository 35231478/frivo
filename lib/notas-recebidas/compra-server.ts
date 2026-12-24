/**
 * NOTAS RECEBIDAS, PR4 — a NF-e recebida vira nota de compra (Gerar compra) pelo MESMO importador do XML manual de
 * Estoque › Notas fiscais de compra: fornecedor pelo CNPJ (criado se não existir), itens com o de-para aprendido, a categoria
 * do fornecedor ou a padrão "Nota de compra" e as duplicatas. A pessoa confere os itens e lança lá (entrada no estoque
 * e uma conta a pagar por duplicata), como sempre.
 *
 *  - Nunca duas compras: a chave de acesso é única por empresa em Notas fiscais de compra. Se a nota já foi importada à mão,
 *    o Gerar só liga as duas; e o XML importado à mão depois liga sozinho (ligarCompraPelaChave).
 *  - Reprocessar pela chave: pede ao PlugNotas para buscar de novo na SEFAZ as NF-e destas chaves; elas chegam na
 *    próxima atualização da lista.
 * Empresa SEMPRE a da sessão (quem chama passa).
 */
import type { MarcarSemCampo } from "@/lib/clientes/escolha-server";
import { prisma } from "@/lib/prisma";
import { formatarCpfCnpj } from "@/lib/utils";
import { validarRefEmpresa } from "@/lib/ref-empresa";
import { ErroNota, importarNota } from "@/lib/compras/notas";
import { categoriaPadraoId } from "@/lib/financeiro/plano-categorias-server";
import { sincronizarNfeDestinadas, ErroPlugNotas } from "@/lib/nfse/plugnotas";
import { lerChaves, MAX_CHAVES_REPROCESSAR, motivoNaoGerarCompra } from "@/lib/notas-recebidas/nfe";
import { ErroRecebidas, SEM_LIGACAO } from "@/lib/notas-recebidas/servidor";

/**
 * Liga a nota recebida desta chave à nota de compra (a que ainda não tem compra nem conta). Usado pelo importador
 * manual e pela busca: a mesma NF-e nunca aparece como "A informar" depois de já ter virado compra.
 */
export async function ligarCompraPelaChave(empresaId: string, chave: string, notaCompraId: string) {
  await prisma.notaRecebida.updateMany({
    where: { empresaId, chave, ...SEM_LIGACAO },
    data: { notaCompraId, contaPagarId: null, situacao: "IMPORTADA" },
  });
}

export interface ResultadoCompra {
  notaCompraId: string;
  /** false = a nota já tinha sido importada à mão: só ligou */
  nova: boolean;
  fornecedor: string | null;
  /** Todos os itens já têm produto (o de-para aprendido): dá para lançar sem abrir a nota */
  pronta: boolean;
}

/** O que a pessoa escolhe no caminho da nota (Financeiro › fluxo de caixa): a categoria e se gera as contas a pagar */
export interface EscolhaDaCompra { categoriaId?: string | null; gerarFinanceiro?: boolean }

/** A categoria que a compra desta nota já traria: a última do fornecedor ou a padrão "Nota de compra" */
export async function categoriaSugerida(empresaId: string, notaId: string): Promise<{ categoriaId: string | null }> {
  const n = await prisma.notaRecebida.findFirst({ where: { id: notaId, empresaId }, select: { emitenteCnpj: true } });
  if (!n) throw new ErroRecebidas("Nota não encontrada. Atualize a página.", 404);
  const f = await prisma.fornecedor.findFirst({
    where: { empresaId, documento: { in: [n.emitenteCnpj, formatarCpfCnpj(n.emitenteCnpj)] } }, select: { categoriaPadrao: { select: { id: true, ativo: true } } },
  });
  return { categoriaId: f?.categoriaPadrao?.ativo ? f.categoriaPadrao.id : await categoriaPadraoId(prisma, empresaId, "NOTA_COMPRA") };
}

export async function gerarCompra(empresaId: string, notaId: string, usuarioId: string | null, marcar?: MarcarSemCampo | null, escolha: EscolhaDaCompra = {}): Promise<ResultadoCompra> {
  const n = await prisma.notaRecebida.findFirst({
    where: { id: notaId, empresaId },
    select: { id: true, tipo: true, chave: true, xml: true, xmlCompleto: true, situacaoFiscal: true, notaCompraId: true, contaPagar: { select: { status: true } } },
  });
  if (!n) throw new ErroRecebidas("Nota não encontrada. Atualize a página.", 404);
  if (n.tipo !== "NFE") throw new ErroRecebidas("Só a NF-e vira nota de compra. A NFS-e gera a conta a pagar.", 409);
  const motivo = motivoNaoGerarCompra({
    cancelada: n.situacaoFiscal === "CANCELADA", temXml: n.xmlCompleto && !!n.xml, temCompra: !!n.notaCompraId, temConta: !!n.contaPagar && n.contaPagar.status !== "CANCELADO",
  });
  if (motivo) throw new ErroRecebidas(motivo, 409);

  // Conferida antes de importar: categoria de outra empresa ou inativa não deixa uma compra pela metade
  if (escolha.categoriaId) await validarRefEmpresa("categoriaFinanceira", escolha.categoriaId, empresaId, "Categoria financeira", { novoAtivo: true });

  let notaCompraId: string;
  let nova = true;
  let fornecedor: string | null = null;
  try {
    const r = await importarNota({ empresaId, usuarioId, xml: n.xml!, marcar });
    notaCompraId = r.nota.id;
    fornecedor = r.fornecedor.nome;
  } catch (e) {
    // Já importada à mão (ou outra chamada ao mesmo tempo): liga a esta
    if (e instanceof ErroNota && e.status === 409 && typeof e.extra.notaId === "string") {
      notaCompraId = e.extra.notaId;
      nova = false;
    } else if (e instanceof ErroNota) {
      throw new ErroRecebidas(e.message, e.status === 404 ? 404 : 422);
    } else throw e;
  }
  const pegou = await prisma.notaRecebida.updateMany({
    where: { id: n.id, empresaId, ...SEM_LIGACAO },
    data: { notaCompraId, contaPagarId: null, situacao: "IMPORTADA" },
  });
  // O importador já liga pela chave, e outra chamada pode ter ligado primeiro (à mesma compra, pela chave única)
  if (pegou.count !== 1) {
    const agora = await prisma.notaRecebida.findFirst({ where: { id: n.id, empresaId }, select: { notaCompraId: true } });
    if (agora?.notaCompraId !== notaCompraId) throw new ErroRecebidas("Esta nota já está ligada a uma conta a pagar.", 409);
  }
  // A nota que já existia fica como a pessoa a deixou: a escolha daqui vale só para a compra nova
  if (nova && (escolha.categoriaId !== undefined || escolha.gerarFinanceiro !== undefined)) {
    await prisma.notaCompra.updateMany({
      where: { id: notaCompraId, empresaId, status: { not: "LANCADA" } },
      data: { ...(escolha.categoriaId !== undefined && { categoriaId: escolha.categoriaId }), ...(escolha.gerarFinanceiro !== undefined && { gerarFinanceiro: escolha.gerarFinanceiro }) },
    });
  }
  const compra = await prisma.notaCompra.findFirst({ where: { id: notaCompraId, empresaId }, select: { status: true } });
  return { notaCompraId, nova, fornecedor, pronta: compra?.status === "CONCILIADA" };
}

/** Reprocessar pela chave: valida as chaves e pede ao PlugNotas a nova busca na SEFAZ */
export async function reprocessarPelaChave(empresaId: string, texto: string) {
  const { validas, invalidas } = lerChaves(texto);
  if (invalidas.length) {
    throw new ErroRecebidas(`${invalidas.length === 1 ? "Esta chave não é de uma NF-e válida" : "Estas chaves não são de NF-e válidas"}: ${invalidas.slice(0, 3).join(", ")}${invalidas.length > 3 ? "…" : ""}`, 400);
  }
  if (!validas.length) throw new ErroRecebidas("Cole pelo menos uma chave de acesso de 44 números.", 400);
  if (validas.length > MAX_CHAVES_REPROCESSAR) throw new ErroRecebidas(`Envie até ${MAX_CHAVES_REPROCESSAR} chaves por vez.`, 400);

  const f = await prisma.empresaFiscal.findUnique({
    where: { empresaId }, select: { recebidasAtiva: true, recebidasNfeEm: true, emitenteCnpj: true, emitenteAmbiente: true },
  });
  if (!f?.recebidasAtiva || !f.emitenteCnpj) throw new ErroRecebidas("Ligue a busca automática antes de reprocessar.", 409);
  if (!f.recebidasNfeEm) throw new ErroRecebidas("A busca das NF-e ainda não está ligada. Clique em Atualizar lista e tente de novo.", 409);

  const jaNaLista = await prisma.notaRecebida.findMany({ where: { empresaId, chave: { in: validas } }, select: { chave: true } });
  const ambiente = f.emitenteAmbiente === "PRODUCAO" ? "PRODUCAO" : "HOMOLOGACAO";
  try {
    const protocolo = await sincronizarNfeDestinadas(ambiente, f.emitenteCnpj, validas);
    return { enviadas: validas.length, jaNaLista: jaNaLista.length, protocolo };
  } catch (e) {
    if (e instanceof ErroPlugNotas) throw new ErroRecebidas(e.message, e.status && e.status < 500 ? 422 : 502);
    throw e;
  }
}
