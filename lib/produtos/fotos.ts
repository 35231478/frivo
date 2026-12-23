import { TIPOS_IMAGEM } from "@/lib/anexos";

/** Fotos do produto: até 5, cada uma com descrição (como no Conta Azul) */
export const MAX_FOTOS_PRODUTO = 5;
export const MAX_DESCRICAO_FOTO = 200;
/** A foto precisa abrir em qualquer navegador (HEIC vira JPEG antes de sair do aparelho) */
export const TIPOS_FOTO_PRODUTO: readonly string[] = TIPOS_IMAGEM.filter((t) => t !== "image/heic");
export const MSG_TIPO_FOTO = "Foto em formato não aceito: usar JPG, PNG, WEBP ou GIF.";
export const MSG_LIMITE_FOTOS = `Até ${MAX_FOTOS_PRODUTO} fotos por produto. Remover uma para enviar outra.`;
export interface FotoProduto { id: string; nome: string; descricao: string | null }
export const urlFotoProduto = (produtoId: string, fotoId: string) => `/api/produtos/${produtoId}/fotos/${fotoId}?inline=1`;
