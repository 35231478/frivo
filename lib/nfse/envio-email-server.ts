import { prisma } from "@/lib/prisma";
import { rotuloMedicao } from "@/lib/faturamento/fatura";
import { enviarEmail } from "@/lib/email";
import { arquivoNota, ErroEmissao } from "@/lib/nfse/emissao-server";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { normalizarEmails } from "@/lib/nfse/emails";
import { emailsSugeridos } from "@/lib/nfse/emails-server";
import { formatarMoeda } from "@/lib/utils";

/**
 * EDITOR DA NOTA (Frente F, item 3b): o "Enviar por e-mail" da NFS-e autorizada. Multiempresa: a nota é buscada pela
 * empresa da sessão (outra = 404). Nada aqui fala com a prefeitura: o PDF e o XML vêm da nota já autorizada.
 */

/** Para onde vai a nota: os escolhidos na emissão; nas notas de antes (sem lista), os sugeridos do cliente */
export async function destinosDaNota(empresaId: string, notaId: string) {
  const n = await prisma.notaFiscal.findFirst({
    where: { id: notaId, empresaId },
    select: { id: true, status: true, emailsEnvio: true, cliente: { select: { id: true, email: true, emailsFaturamento: true, emailsCopia: true } } },
  });
  if (!n) throw new ErroEmissao("Nota não encontrada. Atualize a página.", 404);
  const escolhidos = normalizarEmails(n.emailsEnvio);
  return { nota: n, emails: escolhidos.length ? escolhidos : await emailsSugeridos(n.cliente) };
}

/**
 * Manda a nota autorizada por e-mail, com o PDF e o XML em anexo. Os e-mails da tela (quando vêm) passam a ser os da
 * nota depois do envio. Só nota autorizada; sem e-mail válido = 400; sem e-mail configurado na empresa = 409 com o motivo.
 */
export async function enviarNotaPorEmail(empresaId: string, notaId: string, emails?: string[]) {
  const { nota, emails: atuais } = await destinosDaNota(empresaId, notaId);
  if (nota.status !== "CONCLUIDO") throw new ErroEmissao("Só a nota autorizada pode ser enviada por e-mail.", 409);
  const destinos = emails ? normalizarEmails(emails) : atuais;
  if (!destinos.length) throw new ErroEmissao("Informe ao menos um e-mail válido.", 400);

  const n = await prisma.notaFiscal.findFirstOrThrow({
    where: { id: nota.id, empresaId },
    select: { numero: true, valorServicos: true, valorDesconto: true, medicao: { select: { numero: true, avulsa: true } }, cliente: { select: { nome: true, nomeFantasia: true } } },
  });
  const [pdf, xml] = await Promise.all([arquivoNota(empresaId, nota.id, "pdf"), arquivoNota(empresaId, nota.id, "xml")]);
  const [para, ...cc] = destinos;
  const r = await enviarEmail(empresaId, {
    tipo: "NFSE_EMITIDA", para, cc, referenciaId: nota.id, referenciaTipo: "NotaFiscal",
    variaveis: {
      cliente_nome: nomeExibido(n.cliente),
      numero_nota: n.numero ?? "",
      // Sem artigo: o modelo (o do Frivo ou o que a empresa mudou) é que diz "de", "Referência:"…
      referencia: n.medicao?.numero ? rotuloMedicao(n.medicao).replace(/^\S/, (l) => l.toLowerCase()) : "serviço prestado",
      valor: formatarMoeda(Number(n.valorServicos) - Number(n.valorDesconto)),
    },
    anexos: [{ nome: pdf.nome, conteudo: pdf.bytes }, { nome: xml.nome, conteudo: xml.bytes }],
  });
  if (!r.ok) throw new ErroEmissao(r.erro ?? "Não foi possível enviar o e-mail. Tente de novo.", 409);
  // Os e-mails da tela passam a ser os da nota (só depois que o e-mail saiu)
  if (emails) await prisma.notaFiscal.update({ where: { id: nota.id }, data: { emailsEnvio: destinos } });
  return { emails: destinos };
}
