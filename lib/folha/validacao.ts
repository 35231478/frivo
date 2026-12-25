import { z } from "zod";
import { ADICIONAIS, REGIMES } from "@/lib/folha/calculo";
import { PAGO_EM } from "@/lib/folha/financeiro";
import { MAX_ITENS_FIXOS } from "@/lib/folha/itens-fixos";

/** Valor em R$: vazio/null → null; aceita número ou texto ("1.234,56", "R$ 2.500"). */
export function lerValor(v: unknown): number | null | typeof NaN {
  if (v === null || v === undefined) return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : NaN;
  let s = String(v).trim().replace(/^R\$\s*/i, "").replace(/\s/g, "");
  if (!s) return null;
  // "1.234,56" (BR) → 1234.56; "1234.56" e "1234,56" também
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^[1-9]\d{0,2}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  const num = Number(s);
  return Number.isFinite(num) ? num : NaN;
}

const valor = (max: number, msg: string) =>
  z.preprocess(lerValor, z.number({ invalid_type_error: msg }).min(0, msg).max(max, msg).nullable()).optional();
const inteiro = (min: number, max: number, msg: string) =>
  z.preprocess((v) => { const x = lerValor(v); return x == null || Number.isNaN(x) ? x : Math.round(x); },
    z.number({ invalid_type_error: msg }).int().min(min, msg).max(max, msg).nullable()).optional();

const itemFixoSchema = z.object({
  id: z.string().max(40).optional().nullable(),
  nome: z.string().trim().min(1, "Informe o nome do item fixo.").max(60, "Nome do item fixo com até 60 caracteres."),
  valor: z.preprocess(lerValor, z.number({ invalid_type_error: "Informe o valor do item fixo.", required_error: "Informe o valor do item fixo." }).positive("Informe o valor do item fixo.").max(1_000_000, "Valor do item fixo inválido. Confira o campo.")),
  categoriaId: z.string().max(40).optional().nullable(),
  comEncargos: z.boolean().default(true),
}).strict();
const pagoEm = z.enum(PAGO_EM).optional();

/** Seção "Dados financeiros / Folha" do colaborador (PUT /api/folha/colaboradores/[id]). */
export const folhaColaboradorSchema = z.object({
  regime: z.enum(REGIMES),
  salario: valor(1_000_000, "Salário inválido. Confira o campo."),
  valorDiaria: valor(100_000, "Diária inválida. Confira o campo."),
  diasMes: inteiro(0, 31, "Dias no mês: de 0 a 31"),
  horasMes: inteiro(1, 744, "Horas no mês: de 1 a 744"),
  adicionalTipo: z.enum(ADICIONAIS).default("NENHUM"),
  adicionalPercent: valor(100, "Percentual do adicional: de 0 a 100"),
  adicionalValor: valor(1_000_000, "Valor do adicional inválido. Confira o campo."),
  horasExtrasValor: valor(1_000_000, "Horas extras inválidas. Confira o campo."),
  valeTransporte: valor(100_000, "Vale-transporte inválido. Confira o campo."),
  descontaVt: z.boolean().default(true),
  valeAlimentacao: valor(100_000, "VA/VR inválido. Confira o campo."),
  planoSaude: valor(100_000, "Plano de saúde inválido. Confira o campo."),
  outrosBeneficios: valor(100_000, "Outros benefícios inválidos. Confira o campo."),
  descontos: valor(1_000_000, "Descontos inválidos. Confira o campo."),
  descontosDescricao: z.string().trim().max(200).optional().nullable(),
  modeloEncargosId: z.string().max(40).optional().nullable(),
  observacoes: z.string().trim().max(1000).optional().nullable(),
  /** Sem a lista, os itens fixos ficam como estão */
  itensFixos: z.array(itemFixoSchema).max(MAX_ITENS_FIXOS, `Até ${MAX_ITENS_FIXOS} itens fixos.`).optional(),
  /** A exceção do colaborador, por benefício; vazio = o padrão da empresa */
  beneficiosPagoEm: z.object({ VT: pagoEm, VA: pagoEm, PLANO: pagoEm, OUTROS_BENEFICIOS: pagoEm }).strict().optional().nullable(),
}).strict();

export type FolhaColaboradorInput = z.infer<typeof folhaColaboradorSchema>;

/** Modelo de encargos (POST/PUT /api/folha/modelos). */
export const modeloEncargosSchema = z.object({
  nome: z.string().trim().min(1, "Informe o nome").max(80),
  regime: z.enum(REGIMES),
  padrao: z.boolean().default(false),
  itens: z.array(z.object({
    nome: z.string().trim().min(1, "Informe o nome do encargo.").max(80),
    percentual: z.preprocess(lerValor, z.number({ invalid_type_error: "Percentual inválido. Confira o campo." }).min(0, "Percentual: de 0 a 100").max(100, "Percentual: de 0 a 100")),
  }).strict()).max(20, "No máximo 20 itens"),
}).strict();

export const itensEncargoSchema = modeloEncargosSchema.shape.itens;

/** Lê `itens` (JSON do banco) com segurança: formato inesperado → lista vazia. */
export function itensDoModelo(json: unknown) {
  const r = itensEncargoSchema.safeParse(json);
  return r.success ? r.data : [];
}
