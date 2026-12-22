import { z } from "zod";
import { TIPOS_CAMPO_FORMULARIO, type TipoCampo } from "@/lib/formularios/perguntas";

/**
 * Os tipos que o formulário aceita: os 15 do Field e o Sim / Não. OK/Atenção/N.A. e Medição, que também estão no
 * enum do banco, são do checklist de equipamento e ficam de fora.
 */
export const TIPOS_CAMPO_ATUAIS = TIPOS_CAMPO_FORMULARIO as [TipoCampo, ...TipoCampo[]];

/** A condição da pergunta: `origem` é a `chave` de outra pergunta do mesmo envio */
const condicaoSchema = z.object({
  origem: z.string().min(1).max(100),
  operador: z.enum(["IGUAL", "DIFERENTE"]),
  valor: z.string().min(1).max(500),
}).strict();

/** Formulários (templates de atividade). A empresa vem SEMPRE da sessão, nunca do corpo. */

export const campoFormularioSchema = z.object({
  /** Campo já existente (edição): atualiza no lugar. Sem id = campo novo. */
  id: z.string().min(1).nullable().optional(),
  label: z.string().min(1),
  /** Modelo único (22/12): texto de ajuda da pergunta (vazio = sem) */
  descricao: z.preprocess((v) => (typeof v === "string" && !v.trim() ? null : v), z.string().trim().max(5000).nullable().optional()),
  tipo: z.enum(TIPOS_CAMPO_ATUAIS),
  /** Chave da pergunta neste envio (o id, ou uma provisória da pergunta nova): é o que a condição de outra aponta */
  chave: z.string().min(1).max(100).optional(),
  condicao: condicaoSchema.nullable().optional(),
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
  nome: z.string().trim().min(1).max(255),
  descricao: z.string().max(5000).optional(),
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
  nome: z.string().trim().min(1).max(255),
  descricao: z.string().max(5000).nullable(),
  visibilidade,
  avaliado: z.boolean(),
  tipoOsId,
  ativo: z.boolean(),
  campos: z.array(campoFormularioSchema),
}).partial();
