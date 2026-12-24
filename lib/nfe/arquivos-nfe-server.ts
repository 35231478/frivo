/**
 * NF-e de produto (PR5): os arquivos da nota (DANFE, XML, cancelamento e carta de correção), baixados do PlugNotas
 * (só o sandbox) pelo nosso servidor, e o envio por e-mail ao cliente pelo PlugNotas, com o DANFE e o XML.
 * Empresa SEMPRE a da sessão (quem chama passa). O endereço e o token do PlugNotas nunca vão para o navegador.
 */
import { prisma } from "@/lib/prisma";
import { ErroNfe } from "@/lib/nfe/erro-nfe";
import { ErroPlugNotas, mensagemLimpa } from "@/lib/nfse/plugnotas";
import { getEmailsCobranca } from "@/lib/email";
import { baixarArquivoNfe, enviarEmailNfe } from "@/lib/nfe/plugnotas-nfe";
import { arquivoDisponivel, MAXIMO_DESTINATARIOS_NFE, lerDestinatarios, nomeArquivoNfe, type TipoArquivoNfe } from "@/lib/nfe/arquivos-nfe";

const SELECT = {
  id: true, status: true, serie: true, numero: true, plugnotasId: true, cancelamentoStatus: true, destEmail: true,
  correcoes: { select: { status: true } },
  cliente: { select: { id: true, email: true, emailsFaturamento: true } },
} as const;

async function carregar(empresaId: string, notaId: string) {
  const n = await prisma.notaFiscalProduto.findFirst({ where: { id: notaId, empresaId }, select: SELECT });
  if (!n) throw new ErroNfe("Nota não encontrada. Atualize a página.", 404);
  return n;
}

/** O arquivo em bytes, para a rota repassar ao navegador */
export async function arquivoNfe(empresaId: string, notaId: string, tipo: TipoArquivoNfe) {
  const n = await carregar(empresaId, notaId);
  const pode = arquivoDisponivel(n, tipo);
  if (!pode.ok) throw new ErroNfe(pode.motivo, 409);
  try {
    const a = await baixarArquivoNfe(n.plugnotasId!, tipo);
    return { ...a, nome: nomeArquivoNfe(tipo, n.serie, n.numero) };
  } catch (e) {
    if (e instanceof ErroPlugNotas) throw new ErroNfe(mensagemLimpa(e.message), e.status === 404 ? 404 : 502);
    throw e;
  }
}

/** Para quem a nota vai por padrão: os e-mails de cobrança do cliente (o contato de faturamento), senão o da nota */
export async function destinatariosNfe(empresaId: string, notaId: string) {
  const n = await carregar(empresaId, notaId);
  // Sem cliente (nota avulsa de quem só é fornecedor), vale o e-mail que está na nota
  const cobranca = n.cliente ? await getEmailsCobranca(n.cliente) : [];
  const sugeridos = [...new Set([...cobranca, ...(n.destEmail ? [n.destEmail] : [])].map((e) => e.trim().toLowerCase()).filter(Boolean))];
  const enviados = await prisma.notaFiscalProdutoEvento.findMany({
    where: { notaId: n.id, tipo: "EMAIL", status: "ENVIADO" }, orderBy: { criadoEm: "desc" }, take: 5, select: { mensagem: true, criadoEm: true },
  });
  return {
    sugeridos: sugeridos.slice(0, MAXIMO_DESTINATARIOS_NFE),
    envios: enviados.map((e) => ({ para: e.mensagem ?? "", em: e.criadoEm.toISOString() })),
    pode: arquivoDisponivel(n, "pdf"),
  };
}

/** Envia o DANFE e o XML aos e-mails (até 10) pelo PlugNotas e registra no histórico da nota */
export async function enviarNfePorEmail(empresaId: string, notaId: string, usuarioId: string | null, texto: string) {
  const { validos, invalidos } = lerDestinatarios(texto);
  if (invalidos.length) throw new ErroNfe(`E-mail inválido: ${invalidos.slice(0, 3).join(", ")}.`, 400);
  if (!validos.length) throw new ErroNfe("Informe ao menos um e-mail.", 400);
  if (validos.length > MAXIMO_DESTINATARIOS_NFE) throw new ErroNfe(`Até ${MAXIMO_DESTINATARIOS_NFE} e-mails por envio.`, 400);
  const n = await carregar(empresaId, notaId);
  const pode = arquivoDisponivel(n, "pdf");
  if (!pode.ok) throw new ErroNfe(pode.motivo, 409);
  try {
    await enviarEmailNfe(n.plugnotasId!, validos);
  } catch (e) {
    if (!(e instanceof ErroPlugNotas)) throw e;
    const motivo = mensagemLimpa(e.message);
    await prisma.notaFiscalProdutoEvento.create({ data: { notaId: n.id, usuarioId, tipo: "EMAIL", status: "ERRO", mensagem: motivo } });
    throw new ErroNfe(motivo, e.status >= 500 ? 502 : 422);
  }
  await prisma.notaFiscalProdutoEvento.create({ data: { notaId: n.id, usuarioId, tipo: "EMAIL", status: "ENVIADO", mensagem: validos.join(", ") } });
  return { para: validos };
}
