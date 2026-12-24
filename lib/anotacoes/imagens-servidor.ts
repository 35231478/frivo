/**
 * ANOTAÇÕES INTERNAS — as IMAGENS ANEXADAS (Anotações 02/12), o lado do servidor. Uma porta só, como
 * `lib/anotacoes/servidor.ts`, e a mesma regra que não se negocia: toda consulta fica presa a (empresaId, usuarioId)
 * da SESSÃO. Imagem de anotação de outra empresa, ou de outro dono da mesma empresa, é "não encontrada".
 *
 * O arquivo segue `lib/arquivos` (um jeito só de guardar arquivo no Frivo):
 *   - o tipo é decidido pelos BYTES (PNG, JPEG ou WEBP) — um HTML/SVG com rótulo "image/png" é recusado;
 *   - `guardar(empresa, "anotacao", …)` manda ao armazenamento PRIVADO e confere (tamanho + sha256);
 *   - desligado (sem o token) ou falhou: o data URL reduzido fica no banco e a linha fica `arquivoPendente`;
 *   - a linha é criada por `criarComArquivo`: se o banco falhar (ou o limite estourar na corrida), o arquivo enviado,
 *     que nunca foi referenciado, é apagado;
 *   - REMOVER a imagem apaga a linha e NÃO apaga o arquivo do armazenamento (regra da Fase 1 de lib/arquivos:
 *     o que já foi referenciado não se apaga por aqui; liberar espaço é a Fase 3).
 */
import { prisma } from "@/lib/prisma";
import { decodificarDataUrl, validarArquivoUpload } from "@/lib/anexos-server";
import { camposDoArquivo, criarComArquivo, guardar } from "@/lib/arquivos/servidor";
import { extensaoDoTipo } from "@/lib/arquivos/chave";
import {
  IMAGEM_MAX_BYTES, IMAGENS_MAX, MSG_IMAGEM_GRANDE, MSG_IMAGEM_TIPO, MSG_IMAGENS_LIMITE, TIPOS_IMAGEM_ANOTACAO,
} from "@/lib/anotacoes/regras";
import type { Quem } from "@/lib/anotacoes/servidor";

export const MSG_ANOTACAO_NAO_ENCONTRADA = "Anotação não encontrada. Atualize a página.";
export const MSG_IMAGEM_NAO_ENCONTRADA = "Imagem não encontrada. Atualize a página.";

/** O que a tela recebe de cada imagem: nunca o conteúdo (a imagem vem pela rota própria). */
export const SELECT_IMAGEM = { id: true, nome: true, largura: true, altura: true } as const;

export type ImagemDaAnotacao = { id: string; nome: string; largura: number | null; altura: number | null };
export type ResultadoAnexar = { ok: true; imagem: ImagemDaAnotacao; noBanco: boolean } | { ok: false; status: 400 | 404 | 413; erro: string };

class LimiteDeImagens extends Error {}

/** Dimensão vinda do navegador: inteiro de 1 a 20.000, ou nada. */
const dimensao = (v: unknown): number | null => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= 20_000 ? n : null;
};

/** A anotação é DESTE dono, nesta empresa? (as duas chaves da sessão) */
async function anotacaoDoDono(quem: Quem, anotacaoId: string) {
  return prisma.anotacaoInterna.findFirst({
    where: { id: anotacaoId, empresaId: quem.empresaId, usuarioId: quem.usuarioId },
    select: { id: true },
  });
}

/**
 * Anexa UMA imagem à anotação. Ordem das recusas: anotação alheia (404) → tamanho (413, antes de ler o arquivo) →
 * tipo pelos bytes (400) → limite por anotação (400; conferido de novo dentro da transação, com a anotação travada,
 * para duas colagens ao mesmo tempo não passarem de 4).
 */
export async function anexarImagem(
  quem: Quem, anotacaoId: string, arquivo: File, dims: { largura?: unknown; altura?: unknown } = {},
): Promise<ResultadoAnexar> {
  if (!(await anotacaoDoDono(quem, anotacaoId))) return { ok: false, status: 404, erro: MSG_ANOTACAO_NAO_ENCONTRADA };
  if (arquivo.size > IMAGEM_MAX_BYTES) return { ok: false, status: 413, erro: MSG_IMAGEM_GRANDE };
  const v = await validarArquivoUpload(arquivo, { tipos: TIPOS_IMAGEM_ANOTACAO, tamanhoMax: IMAGEM_MAX_BYTES, mensagemTipo: MSG_IMAGEM_TIPO });
  if (!v.ok) return { ok: false, status: 400, erro: v.erro };
  if ((await prisma.anotacaoImagem.count({ where: { anotacaoId, empresaId: quem.empresaId } })) >= IMAGENS_MAX) {
    return { ok: false, status: 400, erro: MSG_IMAGENS_LIMITE };
  }
  const { tipo, tamanho, conteudo } = v.arquivo;
  // A extensão do nome acompanha o tipo REAL (o navegador reduz para JPEG; se mandou outro, o nome não mente)
  const nome = `${v.arquivo.nome.replace(/\.[A-Za-z0-9]{1,5}$/, "") || "imagem"}.${extensaoDoTipo(tipo)}`;

  const g = await guardar(quem.empresaId, "anotacao", decodificarDataUrl(conteudo) ?? new Uint8Array(), tipo);
  try {
    const imagem = await criarComArquivo([g.ok ? g : null], () => prisma.$transaction(async (tx) => {
      // Trava a anotação até o fim da transação: a contagem abaixo não muda por baixo
      await tx.$queryRaw`SELECT 1 FROM "anotacoes_internas" WHERE "id" = ${anotacaoId} FOR UPDATE`;
      if ((await tx.anotacaoImagem.count({ where: { anotacaoId } })) >= IMAGENS_MAX) throw new LimiteDeImagens();
      return tx.anotacaoImagem.create({
        data: {
          anotacaoId, empresaId: quem.empresaId, nome, tipo, tamanho,
          largura: dimensao(dims.largura), altura: dimensao(dims.altura),
          ...camposDoArquivo(g, conteudo),
        },
        select: SELECT_IMAGEM,
      });
      // Folga para esperar a vez na trava (duas colagens juntas) sem estourar o padrão de 2 s do Prisma
    }, { maxWait: 10_000, timeout: 15_000 }));
    return { ok: true, imagem, noBanco: !g.ok };
  } catch (e) {
    if (e instanceof LimiteDeImagens) return { ok: false, status: 400, erro: MSG_IMAGENS_LIMITE };
    throw e;
  }
}

/** O filtro de UMA imagem com as duas chaves da sessão (pela anotação) e a empresa na própria linha. */
const ondeImagem = (quem: Quem, anotacaoId: string, imagemId: string) => ({
  id: imagemId, anotacaoId, empresaId: quem.empresaId,
  anotacao: { empresaId: quem.empresaId, usuarioId: quem.usuarioId },
});

/** A imagem para a rota que a serve (o conteúdo só sai daqui). */
export async function imagemParaServir(quem: Quem, anotacaoId: string, imagemId: string) {
  return prisma.anotacaoImagem.findFirst({
    where: ondeImagem(quem, anotacaoId, imagemId),
    select: { nome: true, tipo: true, tamanho: true, conteudo: true, chaveArquivo: true },
  });
}

/** Remove a imagem (só a linha: o arquivo no armazenamento fica, regra da Fase 1 de lib/arquivos). */
export async function removerImagem(quem: Quem, anotacaoId: string, imagemId: string): Promise<boolean> {
  const r = await prisma.anotacaoImagem.deleteMany({ where: ondeImagem(quem, anotacaoId, imagemId) });
  return r.count > 0;
}
