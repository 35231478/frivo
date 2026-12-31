/**
 * NOVA MOVIMENTAÇÃO (padrão Conta Azul): regras puras da movimentação manual de estoque. Uma movimentação tem tipo, data
 * e hora, local e motivo, e um ou mais produtos. A transferência passa de um local para outro e o saldo da empresa não muda.
 */
import { z } from "zod";
import { deLocalBR } from "@/lib/fuso";
import { numeroBr, temAteTresCasas } from "@/lib/estoque/regras";

export const TIPOS_MANUAIS = ["ENTRADA", "SAIDA", "TRANSFERENCIA", "CUSTO_MEDIO", "AJUSTE"] as const;
export type TipoManual = (typeof TIPOS_MANUAIS)[number];
export const LABEL_TIPO_MANUAL: Record<TipoManual, string> = {
  ENTRADA: "Entrada", SAIDA: "Saída", TRANSFERENCIA: "Transferência", CUSTO_MEDIO: "Ajuste de custo médio", AJUSTE: "Ajuste de saldo",
};
export const DICA_TIPO_MANUAL: Record<TipoManual, string> = {
  ENTRADA: "Soma ao saldo do local.",
  SAIDA: "Tira do saldo do local: perda, quebra ou uso avulso.",
  TRANSFERENCIA: "Passa de um local para outro. O saldo da empresa não muda.",
  CUSTO_MEDIO: "O custo médio passa a ser o informado. O saldo não muda.",
  AJUSTE: "O saldo do local passa a ser o informado.",
};
export const ehTipoManual = (v: unknown): v is TipoManual => TIPOS_MANUAIS.includes(v as TipoManual);
/** Sem o motivo não grava: a saída, os ajustes */
export const exigeMotivo = (t: TipoManual) => t === "SAIDA" || t === "AJUSTE" || t === "CUSTO_MEDIO";

/** Nova movimentação já como transferência do local padrão para o veículo (o sentido se inverte na tela) */
export const hrefTransferirParaVeiculo = (veiculoId: string) => `/estoque/movimentacoes/nova?tipo=TRANSFERENCIA&para=${encodeURIComponent(veiculoId)}`;

/** As abas de Movimentações manuais, na ordem do Conta Azul. O ajuste de saldo entra em Entradas ou Saídas, pelo sinal */
export const ABAS_MANUAIS = [
  { id: "entradas", label: "Entradas" }, { id: "saidas", label: "Saídas" }, { id: "transferencias", label: "Transferências" },
  { id: "custo", label: "Ajustes de custo médio" }, { id: "todos", label: "Todos" },
] as const;
export type AbaManual = (typeof ABAS_MANUAIS)[number]["id"];
export const ehAbaManual = (v: string): v is AbaManual => ABAS_MANUAIS.some((a) => a.id === v);

/** Até quantos dias atrás uma movimentação manual pode ser datada */
export const DIAS_ATRAS = 90;
const DIA_MS = 86_400_000;

/** A data e a hora escolhidas (Brasília); sem elas, agora (null). Mensagem de erro quando estão fora do prazo */
export function instanteManual(data: string | null | undefined, hora: string | null | undefined, agora = new Date()): { data: Date | null; erro?: string } {
  if (!data) return { data: null };
  const d = deLocalBR(`${data}T${hora || "12:00"}`);
  if (!d || Number.isNaN(d.getTime())) return { data: null, erro: "Data ou hora inválida. Confira a data e a hora." };
  // O minuto de agora vale (o relógio do aparelho pode estar um pouco à frente)
  if (d.getTime() > agora.getTime() + 2 * 60_000) return { data: null, erro: "A data não pode ser depois de agora. Confira a data e a hora." };
  if (d.getTime() < agora.getTime() - (DIAS_ATRAS + 1) * DIA_MS) return { data: null, erro: `A data pode ser de até ${DIAS_ATRAS} dias atrás.` };
  return { data: d > agora ? null : d };
}

const MAX = 1_000_000_000;
export const quantidadeEstoque = numeroBr("Informe a quantidade.").refine((n) => n >= 0, "A quantidade não pode ser negativa. Informe zero ou mais.").refine((n) => n < MAX, "Quantidade grande demais.").refine(temAteTresCasas, "A quantidade tem até 3 casas decimais.");
export const custoEstoque = numeroBr("Custo inválido. Confira o campo.").refine((n) => n >= 0, "O custo não pode ser negativo. Informe zero ou mais.").refine((n) => n < MAX, "Valor grande demais.");
const data = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida. Confira o dia, o mês e o ano.");
const hora = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Hora inválida. Use o formato 00:00.");
const id = z.string().min(1).max(64);
const observacao = z.string().trim().max(500, "A observação tem até 500 caracteres.");

const base = z.object({
  tipo: z.enum(TIPOS_MANUAIS, { errorMap: () => ({ message: "Escolha o tipo da movimentação." }) }),
  data: data.nullish(), hora: hora.nullish(),
  localId: id.nullish(), paraLocalId: id.nullish(),
  observacao: observacao.nullish(),
}).strict();

type Cabeca = { tipo: TipoManual; localId?: string | null; paraLocalId?: string | null; observacao?: string | null };
type Item = { quantidade?: number; custo?: number | null };
function conferir(d: Cabeca, itens: readonly Item[], ctx: z.RefinementCtx) {
  const erro = (message: string, path: (string | number)[]) => ctx.addIssue({ code: z.ZodIssueCode.custom, message, path });
  if (exigeMotivo(d.tipo) && (d.observacao ?? "").length < 3) erro("Informe o motivo.", ["observacao"]);
  if (d.tipo === "TRANSFERENCIA") {
    if (!d.localId || !d.paraLocalId) erro("Informe o local de saída e o de entrada.", ["paraLocalId"]);
    else if (d.localId === d.paraLocalId) erro("O local de entrada precisa ser diferente do de saída.", ["paraLocalId"]);
  }
  itens.forEach((i, n) => {
    if (d.tipo === "CUSTO_MEDIO") { if (i.custo == null) erro("Informe o custo médio.", ["itens", n, "custo"]); return; }
    if (i.quantidade == null) erro("Informe a quantidade.", ["itens", n, "quantidade"]);
    else if (d.tipo !== "AJUSTE" && !(i.quantidade > 0)) erro("A quantidade precisa ser maior que zero.", ["itens", n, "quantidade"]);
  });
}

export const movimentacaoManualSchema = base.extend({
  itens: z.array(z.object({ produtoId: id, quantidade: quantidadeEstoque.optional(), custo: custoEstoque.optional() }).strict()).min(1, "Adicione um produto.").max(200, "Uma movimentação tem até 200 produtos."),
}).superRefine((d, ctx) => {
  conferir(d, d.itens, ctx);
  if (new Set(d.itens.map((i) => i.produtoId)).size < d.itens.length) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "O mesmo produto está em mais de uma linha.", path: ["itens"] });
});
export type MovimentacaoManual = z.infer<typeof movimentacaoManualSchema>;

/** A edição mexe numa movimentação (um produto): o tipo e o produto não mudam */
export const edicaoManualSchema = base.extend({ quantidade: quantidadeEstoque.optional(), custo: z.union([z.null(), custoEstoque]).optional() }).superRefine((d, ctx) => conferir(d, [d], ctx));
export type EdicaoManual = z.infer<typeof edicaoManualSchema>;

export const mensagemManual = (e: z.ZodError) => {
  const i = e.issues[0];
  return !i ? "Dados inválidos. Confira os campos e tente de novo." : i.code === "unrecognized_keys" ? `Campo não permitido: ${i.keys.join(", ")}.` : i.message;
};

/** O tipo de tela de um lançamento manual do razão, pelo tipo, a origem e a quantidade */
export function tipoDoLancamento(m: { tipo: string; quantidade: number }): TipoManual {
  if (m.tipo === "ENTRADA") return "ENTRADA";
  if (m.tipo === "SAIDA") return "SAIDA";
  return m.quantidade === 0 ? "CUSTO_MEDIO" : "AJUSTE";
}

/** O id da movimentação na tela diz de onde ela veio: "mov" (razão), "loc" (entre locais) ou "vei" (com veículo) */
export type FonteManual = "mov" | "loc" | "vei";
export const idDaTela = (fonte: FonteManual, idGravado: string) => `${fonte}_${idGravado}`;
export function lerIdDaTela(v: string): { fonte: FonteManual; id: string } | null {
  const m = /^(mov|loc|vei)_([\w-]{1,64})$/.exec(v);
  return m ? { fonte: m[1] as FonteManual, id: m[2] } : null;
}

/** O prefixo que o ajuste de custo médio grava na observação (some na tela: o tipo já diz) */
export const PREFIXO_CUSTO = "Ajuste de custo médio — ";
export const semPrefixo = (o: string | null) => (o?.startsWith(PREFIXO_CUSTO) ? o.slice(PREFIXO_CUSTO.length) : o);
