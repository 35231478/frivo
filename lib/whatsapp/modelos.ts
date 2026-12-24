/**
 * ATENDIMENTO WHATSAPP (PR 5) — os MODELOS de mensagem (templates). Regras puras (sem banco).
 *
 * Só CADASTRO e ENVIO nesta fase: a empresa cria e aprova o modelo na Meta (Gerenciador do WhatsApp) e cadastra aqui
 * o nome, o idioma e o corpo como foram aprovados. O Frivo não cria nem aprova modelo na Meta, e nenhum modelo vem
 * pronto (os modelos reais entram na Fase 2).
 *
 *  - Fora da janela de 24 h, só um modelo pode sair; dentro dela, também pode (ex.: um aviso padronizado).
 *  - As variáveis são as da Meta: {{1}}, {{2}}… em sequência. A tela pede um valor para cada uma e mostra o texto
 *    pronto; a conversa guarda o texto que saiu.
 */
import { z } from "zod";

export const CATEGORIAS = ["UTILITY", "MARKETING", "AUTHENTICATION"] as const;
export type CategoriaModelo = (typeof CATEGORIAS)[number];
export const ROTULO_CATEGORIA: Record<CategoriaModelo, string> = { UTILITY: "Utilidade", MARKETING: "Marketing", AUTHENTICATION: "Autenticação" };

/** Os limites da Meta: o corpo do modelo até 1024 caracteres; cada variável, um texto curto sem quebra de linha */
export const CORPO_MAX = 1024;
export const VARIAVEL_MAX = 200;

export const MSG_NOME_MODELO = "O nome do modelo é o da Meta: só letras minúsculas, números e _ (ex.: retorno_atendimento).";
export const MSG_VARIAVEIS = "As variáveis do corpo são {{1}}, {{2}}… em sequência, sem pular número.";

/** As variáveis do corpo, em ordem: "Olá {{1}}, sua OS {{2}}" → [1, 2] (repetidas contam uma vez) */
export function variaveisDoCorpo(corpo: string): number[] {
  const nums = [...corpo.matchAll(/\{\{\s*(\d{1,2})\s*\}\}/g)].map((m) => Number(m[1]));
  return [...new Set(nums)].sort((a, b) => a - b);
}

/** As variáveis estão em sequência (1, 2, 3… sem pular)? Como a Meta exige */
export const variaveisEmSequencia = (corpo: string) => variaveisDoCorpo(corpo).every((n, i) => n === i + 1);

/** O cadastro (a tela de Configurações) */
export const modeloSchema = z.object({
  nome: z.string().trim().regex(/^[a-z0-9_]{1,512}$/, MSG_NOME_MODELO),
  idioma: z.string().trim().regex(/^[a-z]{2,3}(_[A-Z]{2})?$/, "Idioma como a Meta escreve: pt_BR, en_US, es…").default("pt_BR"),
  categoria: z.enum(CATEGORIAS, { errorMap: () => ({ message: "Categoria inválida. Escolha outra." }) }).default("UTILITY"),
  corpo: z.string().trim().min(1, "Escreva o corpo como foi aprovado na Meta.").max(CORPO_MAX, `O corpo passa de ${CORPO_MAX} caracteres (limite da Meta).`)
    .refine(variaveisEmSequencia, MSG_VARIAVEIS),
  ativo: z.boolean().default(true),
});
export type ModeloEntrada = z.infer<typeof modeloSchema>;

/**
 * Depois de cadastrado, o texto aprovado pela Meta só pode ser visto (22/12/2026): mudar a cópia daqui não muda o que a
 * Meta aprovou, e o envio falharia. Só a situação muda; cópia errada se exclui e se cadastra de novo.
 */
export const situacaoModeloSchema = z.object({ ativo: z.boolean() }).strict();
export const MSG_TEXTO_APROVADO = "O texto aprovado pela Meta não muda por aqui. Para trocar, exclua o modelo e cadastre o novo.";

/** Os valores que a pessoa preencheu: um por variável, sem quebra de linha nem tabulação (a Meta recusa) */
export function conferirValores(corpo: string, valores: string[]): { ok: true; valores: string[] } | { ok: false; erro: string } {
  const qtd = variaveisDoCorpo(corpo).length;
  const limpos = valores.slice(0, qtd).map((v) => (v ?? "").replace(/\s+/g, " ").trim());
  if (limpos.length < qtd || limpos.some((v) => !v)) return { ok: false, erro: "Preencha todas as variáveis do modelo." };
  if (limpos.some((v) => v.length > VARIAVEL_MAX)) return { ok: false, erro: `Cada variável vai até ${VARIAVEL_MAX} caracteres.` };
  return { ok: true, valores: limpos };
}

/** O texto que sai: o corpo com as variáveis trocadas pelos valores ({{n}} sem valor fica como está) */
export function preencher(corpo: string, valores: string[]): string {
  return corpo.replace(/\{\{\s*(\d{1,2})\s*\}\}/g, (todo, n) => {
    const v = valores[Number(n) - 1];
    return v && v.trim() ? v : todo;
  });
}

/** O modelo como as telas recebem (o cadastro e o envio) */
export interface ModeloTela {
  id: string;
  nome: string;
  idioma: string;
  categoria: string;
  corpo: string;
  variaveis: number;
  ativo: boolean;
  atualizadoEm: string;
}

/** Pedido de envio pela tela de Atendimento */
export const envioModeloSchema = z.object({
  modeloId: z.string().min(1).max(40),
  variaveis: z.array(z.string().max(VARIAVEL_MAX * 2)).max(20).default([]),
});
