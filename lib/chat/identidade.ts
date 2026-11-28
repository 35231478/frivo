/**
 * CHAT-1.3 — o NOME e a IMAGEM da conversa do técnico com o escritório, por empresa (Equipes › App do colaborador ›
 * Conversas). Regras PURAS (servidor, telas e testes usam as mesmas).
 *
 *  - Nome: padrão "Escritório"; até 30 caracteres.
 *  - Imagem: a enviada em Configurações (recortada quadrada e reduzida no navegador: ≤ 256 px, poucos KB); sem ela, a
 *    LOGO da empresa já cadastrada; sem as duas, o ícone de sempre (o prédio).
 *  - Empresa sem configuração: os textos ficam exatamente como antes ("Escritório", "· escritório", "Escreva para o
 *    escritório", "Mensagem nova · …" no push). O nome personalizado entra no lugar desses.
 *
 * CHAT-2 (conversas por setor): esta é a conversa PRINCIPAL (sem setor). Os setores terão a mesma forma (`id`, nome,
 * imagem) em linhas próprias; a principal tem `id` null.
 */
import { z } from "zod";

export const NOME_CONVERSA_PADRAO = "Escritório";
export const NOME_CONVERSA_MAX = 30;
/** O lado da imagem gravada (recorte quadrado) */
export const IMAGEM_CONVERSA_LADO = 256;
/** O texto da imagem (data URL) não passa disto: a imagem é pequena por definição */
export const IMAGEM_CONVERSA_MAX = 64_000;
/** O app guarda a imagem reduzida a este lado (cabeçalho e lista) */
export const IMAGEM_CONVERSA_LADO_APP = 128;

/** Como o app e o push recebem a conversa principal */
export interface IdentidadeConversa {
  /** CHAT-2: o setor (null = a conversa principal) */
  id: string | null;
  nome: string;
  /** O nome foi trocado em Configurações (o padrão "Escritório" não é) */
  personalizado: boolean;
  /** O endereço da imagem (a enviada ou a logo), com a versão; null = o ícone de sempre */
  imagem: string | null;
}

export const IDENTIDADE_PADRAO: IdentidadeConversa = { id: null, nome: NOME_CONVERSA_PADRAO, personalizado: false, imagem: null };

/** O nome gravado (ou nada) → o nome que aparece. Espaços sobrando não contam. */
export function nomeDaConversa(gravado: string | null | undefined): { nome: string; personalizado: boolean } {
  const n = (gravado ?? "").replace(/\s+/g, " ").trim();
  return n && n !== NOME_CONVERSA_PADRAO ? { nome: n, personalizado: true } : { nome: NOME_CONVERSA_PADRAO, personalizado: false };
}

/** "Escreva para o escritório" (padrão) / "Escreva para Central Clima Total" (personalizado) */
export const placeholderDaConversa = (c: Pick<IdentidadeConversa, "nome" | "personalizado">) =>
  c.personalizado ? `Escreva para ${c.nome}` : "Escreva para o escritório";

/** No balão, depois do nome de quem respondeu: "· escritório" (padrão) / "· Central Clima Total" */
export const rotuloEscritorio = (c: Pick<IdentidadeConversa, "nome" | "personalizado">) => (c.personalizado ? c.nome : "escritório");

/** O endereço da imagem da empresa: público (é a marca dela) e com a versão (cache longo sem ficar velho) */
export const urlImagemConversa = (empresaId: string, versao: string | number) => `/api/publico/conversa-imagem/${encodeURIComponent(empresaId)}?v=${versao}`;

const DATA_URL_IMAGEM = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/;

/** O que Configurações envia. `imagem` null = volta ao padrão (a logo); ausente = não mexe. `nome` vazio = o padrão. */
export const identidadeSchema = z.object({
  nome: z.string().max(200).transform((v) => v.replace(/\s+/g, " ").trim())
    .refine((v) => v.length <= NOME_CONVERSA_MAX, `O nome da conversa tem no máximo ${NOME_CONVERSA_MAX} caracteres.`),
  imagem: z.string().max(IMAGEM_CONVERSA_MAX, "A imagem passa do tamanho aceito. Escolha outra.")
    .regex(DATA_URL_IMAGEM, "Envie uma imagem JPG, PNG ou WEBP.").nullable().optional(),
}).strict();
export type DadosIdentidade = z.infer<typeof identidadeSchema>;
