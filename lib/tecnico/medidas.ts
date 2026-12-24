/**
 * MEDIDAS DA VISTORIA — puro: aparelho (sem sinal), servidor e testes. O técnico mede os ambientes no app (área,
 * capacidade, metros de tubulação e quantos aparelhos) e o escritório recebe tudo pronto: o orçamento que nasce da OS
 * já abre com a instalação de cada ambiente nos metros medidos (lib/orcamentos/vistoria). Vão pela mesma gravação do
 * "Precisa de orçamento" (lib/tecnico/precisa-orcamento) e moram em atividades_os.medidas_orcamento.
 */
import { z } from "zod";

export const MAX_AMBIENTES = 40;
export const AMBIENTE_MAX = 80;

const positivo = (max: number, msg: string) => z.number({ invalid_type_error: msg }).positive(msg).max(max, msg).nullable();
export const medidaSchema = z.object({
  ambiente: z.string().trim().min(1, "Informe o ambiente.").max(AMBIENTE_MAX, `Ambiente de até ${AMBIENTE_MAX} caracteres.`),
  /** m² */
  area: positivo(100_000, "Área inválida. Confira o campo."),
  /** BTU/h de cada aparelho */
  btu: positivo(1_000_000, "Capacidade inválida. Confira o campo."),
  /** Metros de tubulação de cada aparelho */
  metros: positivo(1_000, "Metros de tubulação inválidos. Confira o campo."),
  aparelhos: z.number({ invalid_type_error: "Quantidade inválida. Confira o campo." }).int("Quantidade inválida. Confira o campo.").min(1, "Quantidade inválida. Confira o campo.").max(200, "Quantidade inválida. Confira o campo."),
}).strict();
export type MedidaAmbiente = z.infer<typeof medidaSchema>;
export const medidasSchema = z.array(medidaSchema).max(MAX_AMBIENTES, `Até ${MAX_AMBIENTES} ambientes por vistoria.`);

/** O que está gravado (JSON do banco ou do aparelho): o que não é medida fica de fora, sem derrubar a tela */
export function lerMedidas(v: unknown): MedidaAmbiente[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((m) => { const r = medidaSchema.safeParse(m); return r.success ? [r.data] : []; }).slice(0, MAX_AMBIENTES);
}

const numero = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 2 });

/** "40 m², 1 aparelho de 24.000 BTU/h, 8 m de tubulação" */
export function detalheDaMedida(m: MedidaAmbiente): string {
  return [
    m.area != null && `${numero(m.area)} m²`,
    `${m.aparelhos} ${m.aparelhos === 1 ? "aparelho" : "aparelhos"}${m.btu != null ? ` de ${numero(m.btu)} BTU/h` : ""}`,
    m.metros != null && `${numero(m.metros)} m de tubulação${m.aparelhos > 1 ? " cada" : ""}`,
  ].filter(Boolean).join(", ");
}
/** "Showroom: 40 m², 1 aparelho de 24.000 BTU/h, 8 m de tubulação" */
export const textoDaMedida = (m: MedidaAmbiente) => `${m.ambiente}: ${detalheDaMedida(m)}`;

/** "2 ambientes medidos" */
export const contarAmbientes = (n: number) => (n === 0 ? "Nenhum ambiente medido" : n === 1 ? "1 ambiente medido" : `${n} ambientes medidos`);

/** O pedido do técnico como o escritório lê: o que ele escreveu e, abaixo, um ambiente por linha */
export function textoDoPedido(observacao: string | null | undefined, medidas: unknown): string | null {
  return [observacao?.trim(), ...lerMedidas(medidas).map(textoDaMedida)].filter(Boolean).join("\n") || null;
}

/** O número digitado no celular ("8", "7,5", "1.200,50"); vazio = null; o que não é número = NaN */
export function lerNumero(v: string): number | null {
  const t = v.trim();
  if (!t) return null;
  if (!/^\d[\d.]*(,\d*)?$/.test(t)) return Number.NaN;
  // Com vírgula, o ponto é milhar; sem vírgula, "7.5" é decimal e "1.200" é milhar
  const n = t.includes(",") || /^[1-9]\d{0,2}(\.\d{3})+$/.test(t) ? Number(t.replace(/\./g, "").replace(",", ".")) : Number(t);
  return Number.isFinite(n) ? n : Number.NaN;
}
