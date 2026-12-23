/**
 * CONTAGEM DE ESTOQUE — regras PURAS (sem banco): situações, os formulários e a conta da conferência.
 *
 * O caminho: quem tem Estoque › Aprovar contagem ABRE (local, categoria opcional, quem conta) → quem conta (Estoque ›
 * Contar) registra produto a produto pelo celular, SEM ver o saldo (às cegas), e CONCLUI → a CONFERÊNCIA mostra só as
 * diferenças (contado × sistema, com valor) → o gestor APROVA (tudo ou item a item) ou pede RECONTAGEM de itens (a
 * contagem volta para quem conta, só com esses) → aprovado vira AJUSTE de origem Inventário no razão. Cancelar: antes
 * de aprovar tudo.
 */
import { z } from "zod";
import { arred, CASAS, numeroBr, temAteTresCasas } from "@/lib/estoque/regras";
import { totalDaConta } from "@/lib/arredondar";

export type SituacaoContagem = "ABERTA" | "CONFERENCIA" | "APROVADA" | "CANCELADA";
export const SITUACOES_CONTAGEM: readonly SituacaoContagem[] = ["ABERTA", "CONFERENCIA", "APROVADA", "CANCELADA"];
export const ROTULO_SITUACAO_CONTAGEM: Record<SituacaoContagem, string> = {
  ABERTA: "Contando", CONFERENCIA: "Para conferir", APROVADA: "Aprovada", CANCELADA: "Cancelada",
};
export type SituacaoItem = "PENDENTE" | "RECONTAR" | "APROVADO";

export type LocalContagem = "ALMOXARIFADO" | "VEICULO";
export const ROTULO_LOCAL: Record<LocalContagem, string> = { ALMOXARIFADO: "Almoxarifado", VEICULO: "Veículo" };

/** "CNT-12" */
export const numeroContagem = (n: number) => `CNT-${n}`;

/** O local por extenso: "Almoxarifado" ou "Veículo ABC1D23" */
export const rotuloLocal = (tipo: string, placa?: string | null) => (tipo === "VEICULO" ? `Veículo${placa ? ` ${placa}` : ""}` : ROTULO_LOCAL.ALMOXARIFADO);

/* ───────── Formulários ───────── */
const id = (msg: string) => z.string({ required_error: msg, invalid_type_error: msg }).trim().min(1, msg).max(64, msg);

export const abrirContagemSchema = z.object({
  localTipo: z.enum(["ALMOXARIFADO", "VEICULO"], { errorMap: () => ({ message: "Escolha o local." }) }),
  veiculoId: z.string().trim().max(64).optional().nullable(),
  categoriaProdutoId: z.string().trim().max(64).optional().nullable(),
  responsavelId: id("Escolha quem vai contar."),
  observacao: z.string().trim().max(500, "Observação: no máximo 500 caracteres.").optional().nullable(),
}).strict().superRefine((d, ctx) => {
  if (d.localTipo === "VEICULO" && !d.veiculoId) ctx.addIssue({ code: "custom", path: ["veiculoId"], message: "Escolha o veículo." });
});
export type AbrirContagem = z.infer<typeof abrirContagemSchema>;

/** ES-09 (varredura 16/12): trocar quem conta, enquanto a contagem está aberta */
export const trocarQuemContaSchema = z.object({ responsavelId: id("Escolha quem vai contar.") }).strict();

const quantidade = numeroBr("Informe a quantidade.")
  .refine((n) => n >= 0, "A quantidade não pode ser negativa.")
  .refine((n) => n < 1_000_000_000, "Quantidade grande demais.")
  .refine(temAteTresCasas, `Use no máximo ${CASAS} casas decimais.`);

/** Um item contado (vem da fila do celular: pode chegar atrasado e repetido). `contadoEm` é a hora do aparelho. */
export const lancamentoContagemSchema = z.object({
  produtoId: id("Produto inválido."),
  quantidade,
  contadoEm: z.string().datetime({ offset: true }).optional(),
}).strict();
export const registrarContagemSchema = z.object({
  itens: z.array(lancamentoContagemSchema).min(1, "Nada para gravar.").max(200, "No máximo 200 itens por vez."),
}).strict();
export type LancamentoContagem = z.infer<typeof lancamentoContagemSchema>;

export const decidirContagemSchema = z.object({
  /** "todos" = todas as diferenças pendentes; ou os ids dos itens */
  aprovar: z.union([z.literal("todos"), z.array(z.string().max(64)).max(5000)]).optional(),
  recontar: z.array(z.string().max(64)).max(5000).optional(),
}).strict().refine((d) => d.aprovar === "todos" || (d.aprovar?.length ?? 0) > 0 || (d.recontar?.length ?? 0) > 0, "Escolha o que aprovar ou recontar.");
export type DecidirContagem = z.infer<typeof decidirContagemSchema>;

export const cancelarContagemSchema = z.object({
  motivo: z.string({ required_error: "Informe o motivo." }).trim().min(3, "Informe o motivo.").max(500, "Motivo: no máximo 500 caracteres."),
}).strict();

/* ───────── A conta da conferência ───────── */
export interface ItemConferencia {
  quantidade: number | null;
  saldoSistema: number | null;
  custoUnitario: number | null;
}

/** contado − sistema (null = não contado) */
export function diferencaDoItem(i: ItemConferencia): number | null {
  if (i.quantidade == null) return null;
  return arred(i.quantidade - (i.saldoSistema ?? 0));
}

/** O valor da diferença (diferença × custo médio do produto, gravado quando foi contado), em reais; sem custo = null */
export function valorDaDiferenca(i: ItemConferencia): number | null {
  const d = diferencaDoItem(i);
  if (d == null || i.custoUnitario == null) return null;
  return totalDaConta(d, i.custoUnitario);
}

/** O resumo da conferência: contados, não contados, sem diferença, sobras, faltas e o valor líquido. */
export function resumoConferencia(itens: ItemConferencia[]) {
  let contados = 0, naoContados = 0, iguais = 0, sobras = 0, faltas = 0, valorSobra = 0, valorFalta = 0, semCusto = 0;
  for (const i of itens) {
    const d = diferencaDoItem(i);
    if (d == null) { naoContados++; continue; }
    contados++;
    if (d === 0) { iguais++; continue; }
    const v = valorDaDiferenca(i);
    if (v == null) semCusto++;
    if (d > 0) { sobras++; valorSobra += v ?? 0; } else { faltas++; valorFalta += v ?? 0; }
  }
  const r2 = (n: number) => Math.round(n * 100) / 100;
  return { contados, naoContados, iguais, sobras, faltas, semCusto, valorSobra: r2(valorSobra), valorFalta: r2(valorFalta), valorLiquido: r2(valorSobra + valorFalta) };
}

/** A hora em que foi contado: a do aparelho, se cabe entre a abertura da contagem e agora; senão, agora. */
export function horaDaContagem(contadoEm: string | undefined, abertaEm: Date, agora = new Date()): Date {
  const t = contadoEm ? new Date(contadoEm) : null;
  if (!t || Number.isNaN(t.getTime()) || t < abertaEm || t > agora) return agora;
  return t;
}
