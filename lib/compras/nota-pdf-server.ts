/**
 * Importar a nota pelo PDF. O PDF não vira lançamento sozinho: os itens dele não têm código, unidade nem imposto
 * confiáveis. A chave de acesso decide o caminho:
 *  - já importada: abre a que existe (a mesma recusa do XML repetido);
 *  - chegou da SEFAZ com o XML completo: importa por esse XML, como se a pessoa tivesse enviado o arquivo;
 *  - sem o XML: diz de quem é a nota e oferece digitar a compra, com o fornecedor, a data e o número já preenchidos.
 */
import { prisma } from "@/lib/prisma";
import { formatarCpfCnpj } from "@/lib/utils";
import { ErroNota, importarNota } from "@/lib/compras/notas";
import { chaveNoTexto, emissaoNoTexto, hrefDigitarNota } from "@/lib/compras/nota-pdf";
import { partesDaChave } from "@/lib/notas-recebidas/nfe";
import type { MarcarSemCampo } from "@/lib/clientes/escolha-server";

/** O texto do PDF; o arquivo que não abre é recusado */
async function textoDoPdf(bytes: Uint8Array): Promise<string> {
  const { extractText, getDocumentProxy } = await import("unpdf");
  try {
    return (await extractText(await getDocumentProxy(new Uint8Array(bytes)), { mergePages: true })).text;
  } catch {
    throw new ErroNota("O PDF não abre. Envie o XML da nota.", 422);
  }
}

export async function importarNotaPdf({ empresaId, usuarioId, bytes, marcar }: { empresaId: string; usuarioId: string; bytes: Uint8Array; marcar?: MarcarSemCampo | null }) {
  const texto = await textoDoPdf(bytes);
  const chave = chaveNoTexto(texto);
  if (!chave) throw new ErroNota("A chave de acesso não foi encontrada no PDF. Envie o XML da nota ou digite a compra.", 422, { digitar: "/compras/pedidos/novo?movimento=COMPRA" });
  const { numero, serie, cnpjEmitente } = partesDaChave(chave);
  const [ja, recebida, fornecedor] = await Promise.all([
    prisma.notaCompra.findUnique({ where: { empresaId_chaveAcesso: { empresaId, chaveAcesso: chave } }, select: { id: true } }),
    prisma.notaRecebida.findFirst({ where: { empresaId, chave, tipo: "NFE" }, select: { xml: true, xmlCompleto: true, emitenteNome: true, situacaoFiscal: true } }),
    prisma.fornecedor.findFirst({ where: { empresaId, documento: { in: [cnpjEmitente, formatarCpfCnpj(cnpjEmitente)] } }, orderBy: { ativo: "desc" }, select: { id: true, nome: true, ativo: true } }),
  ]);
  const nota = `NF ${numero}/${serie} de ${fornecedor?.nome ?? recebida?.emitenteNome ?? `CNPJ ${formatarCpfCnpj(cnpjEmitente)}`}`;
  if (ja) throw new ErroNota(`A ${nota} já foi importada.`, 409, { notaId: ja.id });
  if (recebida?.situacaoFiscal === "CANCELADA") throw new ErroNota(`A ${nota} foi cancelada pelo emitente.`, 409);
  if (recebida?.xmlCompleto && recebida.xml) return importarNota({ empresaId, usuarioId, xml: recebida.xml, marcar });
  const digitar = hrefDigitarNota({ fornecedorId: fornecedor?.ativo ? fornecedor.id : null, numero, serie, emissao: emissaoNoTexto(texto, chave) });
  throw new ErroNota(recebida
    ? `A ${nota} chegou da SEFAZ só com o resumo. Registre a ciência da operação em Notas de compra para receber o XML, ou digite a compra.`
    : `${nota}: o PDF não traz os itens para o lançamento. Envie o XML ou digite a compra.`, 422, { digitar });
}
