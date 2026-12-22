import { z } from "zod";

/**
 * Os tipos que o preenchimento de hoje sabe mostrar. O enum do banco já tem os tipos do modelo único (22/12),
 * mas eles só entram aqui junto com o editor e o preenchimento novos.
 */
export const TIPOS_CAMPO_ATUAIS = ["TEXTO_CURTO", "TEXTO_LONGO", "NUMERO", "SIM_NAO", "MULTIPLA_ESCOLHA", "DATA", "FOTO", "ASSINATURA"] as const;

/** Formulários (templates de atividade). A empresa vem SEMPRE da sessão, nunca do corpo. */

export const campoFormularioSchema = z.object({
  /** Campo já existente (edição): atualiza no lugar. Sem id = campo novo. */
  id: z.string().min(1).nullable().optional(),
  label: z.string().min(1),
  /** Modelo único (22/12): texto de ajuda da pergunta (vazio = sem) */
  descricao: z.preprocess((v) => (typeof v === "string" && !v.trim() ? null : v), z.string().trim().max(500).nullable().optional()),
  tipo: z.enum(TIPOS_CAMPO_ATUAIS),
  obrigatorio: z.boolean().default(false),
  ordem: z.number().default(0),
  opcoes: z.any().optional(),
  /** OS igual ao Field (parte 3): os pontos de cada opção da escolha ({ "Opção": n }); null = sem pontos */
  pontos: z.record(z.number().int().min(-1000).max(1000)).nullable().optional(),
});

const tipoOsId = z.preprocess((v) => (v === "" ? null : v), z.string().nullable().optional());

/** Modelo único (22/12): Público sai no relatório do cliente; Interno fica só na gestão */
const visibilidade = z.enum(["PUBLICO", "INTERNO"]);

export const formularioCriarSchema = z.object({
  nome: z.string().trim().min(1),
  descricao: z.string().optional(),
  visibilidade: visibilidade.optional(),
  avaliado: z.boolean().optional(),
  tipoOsId,
  campos: z.array(campoFormularioSchema).optional(),
});

/**
 * Edição PARCIAL: só os campos do formulário (qualquer outro — empresaId, id, criadoEm… — é
 * descartado) e só muda o que veio no corpo. `tipoOsId` ausente = mantém; null/"" = sem tipo.
 */
export const formularioEditarSchema = z.object({
  nome: z.string().trim().min(1),
  descricao: z.string().nullable(),
  visibilidade,
  avaliado: z.boolean(),
  tipoOsId,
  ativo: z.boolean(),
  campos: z.array(campoFormularioSchema),
}).partial();
