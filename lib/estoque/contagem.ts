/**
 * INVENTÁRIO (CONTAGEM DE ESTOQUE) — regras PURAS (sem banco): situações, os formulários e a conta do resumo.
 *
 * Como no Conta Azul, CONCLUIR já ajusta o saldo. Com "Inventário com aprovação de outra pessoa" ligado (Configurações ›
 * Conferência e estoque; desligado por padrão), concluir manda para a conferência, e o caminho é este:
 *
 * O caminho: quem tem Estoque › Aprovar contagem ABRE (local, categoria opcional, quem conta) → quem conta (Estoque ›
 * Contar) registra produto a produto pelo celular, SEM ver o saldo (às cegas), e CONCLUI → a CONFERÊNCIA mostra só as
 * diferenças (contado × sistema, com valor) → o gestor APROVA (tudo ou item a item) ou pede RECONTAGEM de itens (a
 * contagem volta para quem conta, só com esses) → aprovado vira AJUSTE de origem Inventário no razão. Cancelar: antes
 * de aprovar tudo.
 */
import type { CodigoVisto } from "@/lib/produtos/codigo";
import { z } from "zod";
import { chaveDiaBR, chaveDiaCivil, diaCivilDeChave, hojeDiaCivil, inicioDiaBR } from "@/lib/fuso";
import { arred, CASAS, numeroBr, temAteTresCasas } from "@/lib/estoque/regras";
import { totalDaConta } from "@/lib/arredondar";
import { horarioDoToque } from "@/lib/tecnico/aviso-cliente";

export type SituacaoContagem = "ABERTA" | "CONFERENCIA" | "APROVADA" | "CANCELADA";
export const SITUACOES_CONTAGEM: readonly SituacaoContagem[] = ["ABERTA", "CONFERENCIA", "APROVADA", "CANCELADA"];
export const ROTULO_SITUACAO_CONTAGEM: Record<SituacaoContagem, string> = {
  ABERTA: "Em andamento", CONFERENCIA: "Aguardando conclusão", APROVADA: "Concluído", CANCELADA: "Cancelado",
};
export type SituacaoItem = "PENDENTE" | "RECONTAR" | "APROVADO";

/** As abas da lista, como no Conta Azul. O cancelado só aparece em Todos */
export type AbaInventario = "concluidos" | "andamento" | "todos";
export const ABAS_INVENTARIO: readonly { id: AbaInventario; label: string }[] = [
  { id: "concluidos", label: "Concluídos" }, { id: "andamento", label: "Em andamento" }, { id: "todos", label: "Todos" },
];
export const ehAbaInventario = (v: unknown): v is AbaInventario => ABAS_INVENTARIO.some((a) => a.id === v);
export const daAbaInventario = (aba: AbaInventario, s: SituacaoContagem) =>
  aba === "todos" || (aba === "concluidos" ? s === "APROVADA" : s === "ABERTA" || s === "CONFERENCIA");

/** As etapas do inventário, em telas seguidas */
export const PASSOS_INVENTARIO = [{ id: "dados", rotulo: "Dados" }, { id: "produtos", rotulo: "Produtos" }, { id: "quantidades", rotulo: "Quantidades" }, { id: "resumo", rotulo: "Resumo" }];
export const PASSOS_PLANILHA = [{ id: "dados", rotulo: "Dados" }, { id: "planilha", rotulo: "Planilha" }, { id: "resumo", rotulo: "Resumo" }];

/** ALMOXARIFADO = o local principal; LOCAL = outro local de estoque da empresa */
export type LocalContagem = "ALMOXARIFADO" | "LOCAL" | "VEICULO";
export const ROTULO_LOCAL: Record<LocalContagem, string> = { ALMOXARIFADO: "Almoxarifado", LOCAL: "Local", VEICULO: "Veículo" };

export const localDoParametro = (v: string | null | undefined): LocalContagem => (v === "VEICULO" || v === "LOCAL" ? v : "ALMOXARIFADO");

/** "CNT-12" */
export const numeroContagem = (n: number) => `CNT-${n}`;

/** O nome do inventário; o de antes, sem descrição, leva o número */
export const nomeInventario = (c: { descricao?: string | null; numero: string }) => c.descricao?.trim() || `Inventário ${c.numero}`;

/** O local por extenso: "Almoxarifado", "Filial" (outro local, pelo nome) ou "Veículo ABC1D23" */
export const rotuloLocal = (tipo: string, nome?: string | null) =>
  (tipo === "VEICULO" ? `Veículo${nome ? ` ${nome}` : ""}` : nome || (tipo === "LOCAL" ? "Local excluído" : ROTULO_LOCAL.ALMOXARIFADO));

/* ───────── Formulários ───────── */
const id = (msg: string) => z.string({ required_error: msg, invalid_type_error: msg }).trim().min(1, msg).max(64, msg);

const descricaoInventario = z.string({ required_error: "Informe a descrição.", invalid_type_error: "Informe a descrição." }).trim()
  .min(1, "Informe a descrição.").max(120, "Descrição: no máximo 120 caracteres.");
/** Quantos dias para trás o inventário pode ser datado (o mesmo da movimentação manual) */
export const DIAS_INVENTARIO = 90;
const DIA = /^\d{4}-\d{2}-\d{2}$/;
/** O dia do inventário ("2027-07-11"): hoje ou até 90 dias atrás. Vazio = hoje */
export function lerDataInventario(v: string | null | undefined, agora = new Date()): { data: Date | null; erro?: string } {
  if (!v) return { data: hojeDiaCivil(agora) };
  const data = DIA.test(v) ? diaCivilDeChave(v) : null;
  if (!data || chaveDiaCivil(data) !== v) return { data: null, erro: "Data inválida. Confira o dia, o mês e o ano." };
  if (data > hojeDiaCivil(agora)) return { data: null, erro: "A data não pode ser depois de hoje. Informe hoje ou um dia anterior." };
  if (data < hojeDiaCivil(agora, -DIAS_INVENTARIO)) return { data: null, erro: `A data pode ser de até ${DIAS_INVENTARIO} dias atrás.` };
  return { data };
}
const dataInventario = z.string().trim().optional().nullable().superRefine((v, ctx) => {
  const { erro } = lerDataInventario(v);
  if (erro) ctx.addIssue({ code: "custom", message: erro });
});
/** O que a planilha manda junto com o arquivo */
export const dadosDaPlanilhaSchema = z.object({ descricao: descricaoInventario, dataInventario });
export const MAX_PRODUTOS_INVENTARIO = 5000;

export const abrirContagemSchema = z.object({
  descricao: descricaoInventario,
  dataInventario,
  localTipo: z.enum(["ALMOXARIFADO", "LOCAL", "VEICULO"], { errorMap: () => ({ message: "Escolha o local." }) }),
  /** O veículo ou o outro local (localTipo VEICULO ou LOCAL) */
  veiculoId: z.string().trim().max(64).optional().nullable(),
  categoriaProdutoId: z.string().trim().max(64).optional().nullable(),
  /** Os produtos escolhidos um a um; vazio = todos (ou os da categoria) */
  produtoIds: z.array(z.string().min(1).max(64)).min(1, "Adicione ao menos um produto.").max(MAX_PRODUTOS_INVENTARIO, `No máximo ${MAX_PRODUTOS_INVENTARIO} produtos por inventário.`).optional().nullable(),
  responsavelId: id("Escolha quem vai contar."),
  observacao: z.string().trim().max(500, "Observação: no máximo 500 caracteres.").optional().nullable(),
}).strict().superRefine((d, ctx) => {
  if (d.localTipo !== "ALMOXARIFADO" && !d.veiculoId) ctx.addIssue({ code: "custom", path: ["veiculoId"], message: d.localTipo === "LOCAL" ? "Escolha o local." : "Escolha o veículo." });
});
type CamposAbrir = z.infer<typeof abrirContagemSchema>;
export type AbrirContagem = Omit<CamposAbrir, "descricao"> & Partial<Pick<CamposAbrir, "descricao">>;

/** ES-09 (varredura 16/12): trocar quem conta, enquanto a contagem está aberta */
export const trocarQuemContaSchema = z.object({ responsavelId: id("Escolha quem vai contar.") }).strict();

const quantidade = numeroBr("Informe a quantidade.")
  .refine((n) => n >= 0, "A quantidade não pode ser negativa. Informe zero ou mais.")
  .refine((n) => n < 1_000_000_000, "Quantidade grande demais.")
  .refine(temAteTresCasas, `Use no máximo ${CASAS} casas decimais.`);

/** Um item contado (vem da fila do celular: pode chegar atrasado e repetido). `contadoEm` é a hora do aparelho. */
export const lancamentoContagemSchema = z.object({
  produtoId: id("Produto inválido. Escolha outro."),
  quantidade,
  contadoEm: z.string().datetime({ offset: true }).optional(),
}).strict();
export const registrarContagemSchema = z.object({
  itens: z.array(lancamentoContagemSchema).min(1, "Nada para gravar.").max(200, "No máximo 200 itens por vez."),
  /** A hora do aparelho no envio: com ela o servidor acerta a de cada item, mesmo com o relógio do celular errado */
  agora: z.string().datetime({ offset: true }).optional(),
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

interface LinhaDoResumo extends ItemConferencia { codigo: CodigoVisto; nome: string; unidade: string; diferenca: number | null; valor: number | null; situacao: SituacaoItem }

/** O que o ajuste do produto diz no resumo e na planilha */
export const situacaoDoAjuste = (l: Pick<LinhaDoResumo, "quantidade" | "diferenca" | "situacao">) =>
  l.situacao === "RECONTAR" ? "Recontar" : l.quantidade == null ? "Não contado" : !l.diferenca ? "Sem diferença" : l.situacao === "APROVADO" ? "Ajustado" : "A ajustar";

/** Exportar planilha do resumo: todos os produtos, com a quantidade inicial, a inventariada e o ajuste */
export const planilhaDoResumo = (linhas: readonly LinhaDoResumo[]): (string | number)[][] => [
  ["Código", "Produto", "Unidade", "Quantidade inicial", "Quantidade inventariada", "Ajuste", "Valor (R$)", "Situação"],
  ...linhas.map((l) => [l.codigo ?? "", l.nome, l.unidade, l.quantidade == null ? "" : l.saldoSistema ?? 0, l.quantidade ?? "", l.diferenca ?? "", l.valor ?? "", situacaoDoAjuste(l)]),
];

/**
 * Os itens com a hora acertada pelo relógio do servidor: o que vale é há quanto tempo foi contado, e isso os dois horários
 * do mesmo aparelho dizem certo (a regra do app: lib/tecnico/aviso-cliente, horarioDoToque).
 */
export function comHoraAcertada(itens: LancamentoContagem[], agoraAparelho: string | undefined, agora = new Date()): LancamentoContagem[] {
  if (!agoraAparelho) return itens;
  return itens.map((i) => (i.contadoEm ? { ...i, contadoEm: horarioDoToque(i.contadoEm, agora.getTime(), agoraAparelho).registradoEm.toISOString() } : i));
}

/** A hora em que foi contado: a do aparelho, se cabe entre a abertura da contagem e agora; senão, agora. */
export function horaDaContagem(contadoEm: string | undefined, abertaEm: Date, agora = new Date()): Date {
  const t = contadoEm ? new Date(contadoEm) : null;
  if (!t || Number.isNaN(t.getTime()) || t < abertaEm || t > agora) return agora;
  return t;
}

/**
 * O momento a que a quantidade se refere. Inventário com data anterior ao dia em que foi criado: o fim daquele dia (o que
 * entrou e saiu depois continua valendo). Nos outros, a hora em que foi contado.
 */
export function momentoDoInventario(c: { dataInventario?: Date | null; criadoEm: Date }, contadoEm: string | undefined, agora = new Date()): Date {
  if (c.dataInventario) {
    const dia = chaveDiaCivil(c.dataInventario);
    if (dia < chaveDiaBR(c.criadoEm)) {
      const [a, m, d] = dia.split("-").map(Number);
      return new Date(inicioDiaBR(a, m - 1, d + 1).getTime() - 1);
    }
  }
  return horaDaContagem(contadoEm, c.criadoEm, agora);
}
