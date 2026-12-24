import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { exigirAtendimento } from "@/lib/whatsapp/rota-atendimento";
import { podeVer } from "@/lib/whatsapp/atendimento";
import { respostaDoArquivo } from "@/lib/arquivos/servidor";
import { extensaoDoTipo } from "@/lib/arquivos/chave";

/**
 * A mídia de uma mensagem (foto, áudio, vídeo, documento), só para quem vê a conversa. Do Blob privado da empresa (ou
 * do banco, no fallback), pelos mesmos cabeçalhos de segurança dos anexos da OS. Imagem, áudio e vídeo abrem na tela;
 * documento baixa.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await exigirAtendimento();
  if (g.erro) return g.resposta;
  const { id } = await params;
  const m = await prisma.whatsappMensagem.findFirst({
    where: { id, empresaId: g.empresaId, midiaSituacao: "OK" },
    select: { tipo: true, conteudo: true, chaveArquivo: true, midiaMime: true, midiaNome: true, midiaTamanho: true, conversa: { select: { atendenteId: true, situacao: true } } },
  });
  if (!m || !podeVer(g.papel, m.conversa)) return NextResponse.json({ erro: "Arquivo não encontrado. Atualize a página." }, { status: 404 });
  const nome = m.midiaNome || `whatsapp.${extensaoDoTipo(m.midiaMime ?? "")}`;
  const naTela = m.tipo !== "documento";
  return respostaDoArquivo(g.empresaId, { conteudo: m.conteudo, chaveArquivo: m.chaveArquivo, tipo: m.midiaMime, nome, tamanho: m.midiaTamanho }, naTela);
}
