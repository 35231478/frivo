/**
 * IMPORTAÇÕES › entrada pelo WhatsApp (21/12): a foto ou o PDF que chegou numa conversa do Atendimento vai para a fila
 * de Importações com um clique ("Mandar para Importações"), com a origem WhatsApp e o contato como remetente. O
 * arquivo é o mesmo que a conversa já baixou (lib/whatsapp/receber-server.ts); nada é pedido de novo à Meta.
 *
 * Só a mensagem RECEBIDA (direção ENTRADA), já baixada, da empresa, de foto ou documento que a fila aceita (PDF, foto,
 * XML da NF-e). Quem vê a conversa é conferido pela rota (o papel no Atendimento); quem lança, pela permissão do
 * Financeiro. Mandar de novo o mesmo arquivo não cria outro documento: volta o que já está na fila.
 */
import { prisma } from "@/lib/prisma";
import { lerBytes } from "@/lib/arquivos/servidor";
import { mimeBase } from "@/lib/whatsapp/midia";
import { mensagemVaiParaFila } from "./fila";
import { formatarTelefone } from "@/lib/whatsapp/telefone";
import { podeVer, type PapelAtendimento } from "@/lib/whatsapp/atendimento";
import { extensaoDoTipo } from "@/lib/arquivos/chave";
import { ErroFila, lerDocumento, receberArquivos } from "./servidor";

export interface ResultadoWhatsapp {
  /** O documento da fila (o novo ou o que já estava) */
  id: string;
  /** Já estava na fila (o mesmo arquivo) */
  repetido: boolean;
  /** A leitura deu certo (só para o documento novo) */
  lido: boolean;
}

export async function mandarMensagemParaFila(
  empresaId: string, usuarioId: string, papel: PapelAtendimento, mensagemId: string, o: { comIa: boolean },
): Promise<ResultadoWhatsapp> {
  const m = await prisma.whatsappMensagem.findFirst({
    where: { id: mensagemId, empresaId },
    select: {
      direcao: true, tipo: true, conteudo: true, chaveArquivo: true, midiaMime: true, midiaNome: true, midiaSituacao: true,
      conversa: { select: { atendenteId: true, situacao: true, telefone: true, nomePerfil: true } },
    },
  });
  if (!m || !podeVer(papel, m.conversa)) throw new ErroFila("Mensagem não encontrada. Atualize a página.", 404);
  if (!mensagemVaiParaFila({ direcao: m.direcao, tipo: m.tipo, midia: { situacao: m.midiaSituacao, mime: m.midiaMime } })) {
    throw new ErroFila("Só a foto, o PDF ou o XML recebido pode ir para Importações.");
  }
  const bytes = await lerBytes({ conteudo: m.conteudo ?? "", chaveArquivo: m.chaveArquivo });
  if (!bytes) throw new ErroFila("O arquivo desta mensagem não está disponível. Peça para enviar de novo.", 409);
  const nome = m.midiaNome || `whatsapp-${mensagemId.slice(-6)}.${extensaoDoTipo(mimeBase(m.midiaMime))}`;
  const quem = [m.conversa.nomePerfil?.trim(), formatarTelefone(m.conversa.telefone)].filter(Boolean).join(" · ");
  const r = await receberArquivos(empresaId, usuarioId, [{ nome, bytes }], { origem: "WHATSAPP", remetente: quem || null });
  if (r.recusados.length) throw new ErroFila(r.recusados[0].erro);
  if (r.repetidos.length) return { id: r.repetidos[0].id, repetido: true, lido: false };
  const id = r.recebidos[0].id;
  const leitura = await lerDocumento(empresaId, usuarioId, id, o).catch(() => ({ lido: false }));
  return { id, repetido: false, lido: leitura.lido };
}
