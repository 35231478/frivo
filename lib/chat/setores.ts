/**
 * CHAT-2 (PR B) — os setores da conversa, regras PURAS (a tela de Configurações e o servidor): o formato que se salva.
 * Setor nunca se apaga: some da lista do app quando fica inativo (a conversa vira só leitura).
 */
import { z } from "zod";
import { IMAGEM_CONVERSA_MAX } from "@/lib/chat/identidade";

export const NOME_SETOR_MAX = 30;
export const SETORES_MAX = 20;
const DATA_URL_IMAGEM = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/;

/** Um setor como Configurações envia. `id` ausente = novo. `imagem`: null = sem imagem; ausente = não mexe. */
export const setorSchema = z.object({
  id: z.string().min(1).max(64).optional(),
  nome: z.string().max(200).transform((v) => v.replace(/\s+/g, " ").trim())
    .refine((v) => v.length >= 1, "Dê um nome ao setor.")
    .refine((v) => v.length <= NOME_SETOR_MAX, `O nome do setor tem no máximo ${NOME_SETOR_MAX} caracteres.`),
  ativo: z.boolean(),
  imagem: z.string().max(IMAGEM_CONVERSA_MAX, "A imagem passa do tamanho aceito. Escolha outra.")
    .regex(DATA_URL_IMAGEM, "Envie uma imagem JPG, PNG ou WEBP.").nullable().optional(),
  /** Quem atende (usuários do escritório) */
  atendentes: z.array(z.string().min(1).max(64)).max(200),
}).strict();

/** A lista inteira, na ordem da tela (a ordem do app é esta) */
export const setoresSchema = z.object({ setores: z.array(setorSchema).max(SETORES_MAX, `No máximo ${SETORES_MAX} setores.`) }).strict()
  .refine((d) => new Set(d.setores.map((s) => s.nome.toLowerCase())).size === d.setores.length, { message: "Dois setores com o mesmo nome.", path: ["setores"] });
export type DadosSetores = z.infer<typeof setoresSchema>;

/** Um setor como a tela de Configurações mostra */
export interface SetorConfig { id: string; nome: string; ativo: boolean; imagem: string | null; atendentes: string[] }
