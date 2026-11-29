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

// ── A tela de Configurações: o que ela edita e o que manda salvar ──

/** Um setor na tela: `imagem` o que se mostra (o endereço salvo ou a nova); `imagemNova` só quando mudou (null = tirar) */
export interface SetorEdicao { chave: string; id?: string; nome: string; ativo: boolean; imagem: string | null; imagemNova?: string | null; atendentes: string[] }
export interface SetoresConfig { setores: SetorEdicao[]; pessoas: { id: string; nome: string }[] }

/** O que a tela recebe do servidor → o que ela edita */
export const paraEdicao = (r: { setores: { id: string; nome: string; ativo: boolean; imagem: string | null; atendentes: string[] }[]; pessoas: { id: string; nome: string }[] }): SetoresConfig =>
  ({ setores: r.setores.map((s) => ({ chave: s.id, id: s.id, nome: s.nome, ativo: s.ativo, imagem: s.imagem, atendentes: s.atendentes })), pessoas: r.pessoas });

/** O que vai para o servidor (a imagem só quando mudou) */
export const paraSalvar = (v: SetoresConfig) => ({
  setores: v.setores.map((s) => ({ ...(s.id && { id: s.id }), nome: s.nome, ativo: s.ativo, atendentes: s.atendentes, ...(s.imagemNova !== undefined && { imagem: s.imagemNova }) })),
});
