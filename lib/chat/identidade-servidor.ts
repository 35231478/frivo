/**
 * CHAT-1.3 — o nome e a imagem da conversa do técnico com o escritório, no SERVIDOR.
 *
 * LER: uma consulta, sem trazer a imagem nem a logo (podem ter KB a MB): só o nome, se há imagem/logo e a hora da última
 * mudança da empresa (a versão do endereço da imagem). A imagem sai por uma rota própria, com cache longo.
 * GRAVAR: só quem gerencia Configurações; o nome é aparado; a imagem é conferida pelos BYTES (JPG, PNG ou WEBP).
 */
import { prisma } from "@/lib/prisma";
import { validarFoto } from "@/lib/anexos-server";
import { TIPOS_IMAGEM } from "@/lib/anexos";
import { IMAGEM_CONVERSA_MAX, nomeDaConversa, urlImagemConversa, type DadosIdentidade, type IdentidadeConversa } from "@/lib/chat/identidade";

export async function identidadeDaConversa(empresaId: string): Promise<IdentidadeConversa> {
  const [e] = await prisma.$queryRaw<{ nome: string | null; temImagem: boolean; temLogo: boolean; versao: Date }[]>`
    SELECT chat_nome AS "nome", (chat_imagem IS NOT NULL) AS "temImagem", (logo IS NOT NULL AND logo <> '') AS "temLogo", atualizado_em AS "versao"
      FROM empresas WHERE id = ${empresaId}`;
  if (!e) return { id: null, ...nomeDaConversa(null), imagem: null };
  return { id: null, ...nomeDaConversa(e.nome), imagem: e.temImagem || e.temLogo ? urlImagemConversa(empresaId, e.versao.getTime()) : null };
}

/** A imagem da conversa para a rota: a enviada; senão a logo; senão nada */
export async function imagemDaConversa(empresaId: string): Promise<string | null> {
  const e = await prisma.empresa.findUnique({ where: { id: empresaId }, select: { chatImagem: true, logo: true } });
  return e?.chatImagem || e?.logo || null;
}

/** O que Configurações mostra: o nome gravado (vazio = padrão) e a imagem enviada (null = a padrão) */
export async function configuracaoDaConversa(empresaId: string) {
  const [e, identidade] = await Promise.all([
    prisma.empresa.findUnique({ where: { id: empresaId }, select: { chatNome: true, chatImagem: true } }),
    identidadeDaConversa(empresaId),
  ]);
  return { nome: e?.chatNome ?? "", imagem: e?.chatImagem ?? null, padrao: identidade.imagem && !e?.chatImagem ? identidade.imagem : null };
}

/** Grava o nome e (se veio) a imagem. Devolve o erro, ou null. */
export async function salvarIdentidade(empresaId: string, d: DadosIdentidade): Promise<string | null> {
  let imagem: string | null | undefined = d.imagem;
  if (imagem) {
    const r = validarFoto(imagem, { tipos: TIPOS_IMAGEM, tamanhoMax: IMAGEM_CONVERSA_MAX, mensagemTipo: "Envie uma imagem JPG, PNG ou WEBP." });
    if (!r.ok) return r.erro;
    imagem = r.arquivo.conteudo;
  }
  const nome = nomeDaConversa(d.nome);
  await prisma.empresa.update({
    where: { id: empresaId },
    data: { chatNome: nome.personalizado ? nome.nome : null, ...(imagem !== undefined && { chatImagem: imagem }) },
  });
  return null;
}
