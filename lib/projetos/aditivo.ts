/**
 * PROJETOS / OBRAS (O-6, PR A) — as regras PURAS do aditivo do contrato (sem banco, sem React):
 *  - as situações (Rascunho, Enviado ao cliente, Aprovado, Recusado, Cancelado) e o que cada uma permite;
 *  - os tipos (escopo, valor, prazo — um ou mais) e o que cada um exige;
 *  - as linhas: item NOVO (quantidade × preço) e ALTERACAO de quantidade de item existente (acréscimo ou supressão,
 *    nunca abaixo do já medido); o valor de cada linha e o do aditivo;
 *  - o valor vigente da obra (valor fechado + aditivos aprovados);
 *  - o que a tela manda (erro no campo).
 * O servidor está em lib/projetos/aditivo-server.ts.
 */
import { round2 as r2 } from "@/lib/arredondar";
import { z } from "zod";
import { lerNumero, reais, textoNumero } from "@/lib/projetos/planilha";

import { saudacao } from "@/lib/mensagens/saudacao";
const r4 = (n: number) => Math.round((n + Number.EPSILON) * 10000) / 10000;
const EPS = 0.00005;

/* ───────── situações ───────── */

export const SITUACOES_ADITIVO = ["RASCUNHO", "ENVIADO", "APROVADO", "RECUSADO", "CANCELADO"] as const;
export type SituacaoAditivo = (typeof SITUACOES_ADITIVO)[number];
export const LABEL_SITUACAO_ADITIVO: Record<SituacaoAditivo, string> = {
  RASCUNHO: "Rascunho", ENVIADO: "Enviado ao cliente", APROVADO: "Aprovado", RECUSADO: "Recusado", CANCELADO: "Cancelado",
};
export const TOM_SITUACAO_ADITIVO: Record<SituacaoAditivo, "previsto" | "acento" | "ok" | "atencao" | "atrasado"> = {
  RASCUNHO: "previsto", ENVIADO: "acento", APROVADO: "ok", RECUSADO: "atencao", CANCELADO: "atrasado",
};
export const podeEditarAditivo = (s: string) => s === "RASCUNHO";
export const podeExcluirAditivo = (s: string) => s === "RASCUNHO";
export const podeEnviarAditivo = (s: string) => s === "RASCUNHO" || s === "ENVIADO";
export const podeAprovarAditivo = (s: string) => s === "RASCUNHO" || s === "ENVIADO";
export const podeRecusarAditivo = (s: string) => s === "ENVIADO";
/** Enviado ou recusado volta a rascunho para ajustar (o link deixa de aceitar resposta) */
export const podeReabrirAditivo = (s: string) => s === "ENVIADO" || s === "RECUSADO";
export const podeCancelarAditivo = (s: string) => s !== "CANCELADO";

export const tituloAditivo = (numero: number) => `Aditivo ${numero}`;

/* ───────── tipos ───────── */

export const TIPOS_ADITIVO = ["ESCOPO", "VALOR", "PRAZO"] as const;
export type TipoAditivo = (typeof TIPOS_ADITIVO)[number];
export const LABEL_TIPO_ADITIVO: Record<TipoAditivo, string> = { ESCOPO: "Escopo", VALOR: "Valor", PRAZO: "Prazo" };
/** "ESCOPO,PRAZO" → ["ESCOPO", "PRAZO"] (na ordem da lista; o desconhecido sai) */
export const tiposDe = (s: string | null | undefined): TipoAditivo[] => TIPOS_ADITIVO.filter((t) => (s ?? "").split(",").includes(t));
export const textoTipos = (t: readonly TipoAditivo[]) => t.map((x) => LABEL_TIPO_ADITIVO[x]).join(" e ").replace(/ e (?=.* e )/g, ", ");

/* ───────── as linhas ───────── */

export const TIPOS_LINHA = ["NOVO", "ALTERACAO"] as const;
export type TipoLinha = (typeof TIPOS_LINHA)[number];

/** O valor da linha: NOVO = r2(quantidade × preço); ALTERACAO = r2(preço × (anterior + diferença)) − r2(preço × anterior) */
export function valorLinhaAditivo(l: { tipo: TipoLinha; quantidade: number; valorUnitario: number; quantidadeAnterior?: number }): number {
  if (l.tipo === "NOVO") return r2(l.quantidade * l.valorUnitario);
  const antes = l.quantidadeAnterior ?? 0;
  return r2(r2(l.valorUnitario * r4(antes + l.quantidade)) - r2(l.valorUnitario * antes));
}
export const valorDoAditivo = (linhas: { valor: number }[]) => r2(linhas.reduce((s, l) => s + l.valor, 0));

/** O valor vigente: o valor fechado + os aditivos aprovados (sem valor fechado, null) */
export const valorVigente = (valorFechado: number | null, aditivos: number) => (valorFechado === null ? null : r2(valorFechado + aditivos));

export const MSG_SUPRESSAO_MEDIDO = (medido: number, unidade: string | null) => `A supressão deixa o item abaixo do já medido (${textoNumero(medido)}${unidade ? ` ${unidade}` : ""}).`;
export const MSG_SUPRESSAO_NEGATIVA = "A supressão passa da quantidade do item.";
/**
 * O erro da alteração de quantidade (null = ok): diferença zero, ou a quantidade nova abaixo de zero ou do já medido
 * (as medições que não foram canceladas, o rascunho também).
 */
export function erroDaAlteracao(l: { quantidadeAnterior: number; quantidade: number; medido: number; unidade?: string | null }): string | null {
  if (Math.abs(l.quantidade) < EPS) return MSG_DIFERENCA;
  const nova = r4(l.quantidadeAnterior + l.quantidade);
  if (nova < -EPS) return MSG_SUPRESSAO_NEGATIVA;
  if (nova + EPS < l.medido) return MSG_SUPRESSAO_MEDIDO(l.medido, l.unidade ?? null);
  return null;
}

/* ───────── o que a tela manda ───────── */

export const MSG_DATA = "Informe a data.";
export const MSG_MOTIVO = "Informe o motivo.";
export const MSG_TIPOS = "Marque o tipo do aditivo.";
export const MSG_PRAZO = "Informe o novo prazo final.";
export const MSG_PRAZO_IGUAL = "O novo prazo é igual ao prazo atual.";
export const MSG_PRAZO_ANTES_INICIO = "O novo prazo não pode ser antes do início da obra. Confira as datas.";
export const MSG_SEM_ITENS = "Lance ao menos um item novo ou uma alteração de quantidade.";
export const MSG_ITENS_SEM_TIPO = "Marque Escopo ou Valor para lançar itens.";
export const MSG_DESCRICAO = "Informe a descrição.";
export const MSG_QUANTIDADE = "Informe a quantidade.";
export const MSG_DIFERENCA = "Informe o acréscimo ou a supressão.";
export const MSG_PRECO = "Preço inválido. Confira o campo.";
export const MSG_CUSTO = "Custo inválido. Confira o campo.";
export const MSG_ITEM_REPETIDO = "O item já está neste aditivo. Escolha outro.";
export const MSG_ITEM = "Escolha o item.";
export const MSG_CAPITULO = "Informe o capítulo.";

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const texto = (max: number) => z.union([z.string(), z.null(), z.undefined()]).transform((v) => (v ?? "").trim().slice(0, max) || null);
const lerNum = (v: unknown): number | null | undefined => (v === null || v === undefined || v === "" ? undefined : lerNumero(v));
const valido = (n: number | null | undefined, min?: number): n is number => typeof n === "number" && Number.isFinite(n) && Math.abs(n) <= 1e11 && (min === undefined || n >= min);
const entrada = z.union([z.number(), z.string(), z.null(), z.undefined()]);
/** Obrigatório (vazio = erro) */
const numero = (msg: string, min?: number) => entrada.transform((v, ctx): number => {
  const n = lerNum(v);
  if (!valido(n, min)) { ctx.addIssue({ code: "custom", message: msg }); return z.NEVER; }
  return r4(n);
});
/** Opcional: vazio vale `vazio` */
const numeroOuVazio = <T extends number | null>(msg: string, vazio: T, min?: number) => entrada.transform((v, ctx): number | T => {
  const n = lerNum(v);
  if (n === undefined) return vazio;
  if (!valido(n, min)) { ctx.addIssue({ code: "custom", message: msg }); return z.NEVER; }
  return r4(n);
});

const linhaSchema = z.object({
  tipo: z.enum(TIPOS_LINHA, { errorMap: () => ({ message: "Tipo de linha inválido. Escolha outro." }) }),
  itemId: texto(60),
  capitulo: texto(200),
  codigo: texto(40),
  descricao: texto(500),
  unidade: texto(20),
  quantidade: numero(MSG_QUANTIDADE),
  valorUnitario: numeroOuVazio(MSG_PRECO, 0, 0),
  custoUnitario: numeroOuVazio(MSG_CUSTO, null, 0),
  etapaId: texto(60),
});
export type LinhaAditivoInput = z.infer<typeof linhaSchema>;

export const aditivoSchema = z.object({
  data: z.string({ required_error: MSG_DATA }).regex(DATA, MSG_DATA),
  motivo: z.string({ required_error: MSG_MOTIVO }).trim().min(3, MSG_MOTIVO).max(2000, "Até 2.000 caracteres."),
  tipos: z.array(z.enum(TIPOS_ADITIVO)).max(3).transform((t) => TIPOS_ADITIVO.filter((x) => t.includes(x))),
  prazoNovo: z.union([z.string().regex(DATA, MSG_PRAZO), z.literal(""), z.null(), z.undefined()]).transform((v) => v || null),
  observacao: texto(2000),
  linhas: z.array(linhaSchema).max(1000),
}).superRefine((d, ctx) => {
  if (!d.tipos.length) ctx.addIssue({ code: "custom", path: ["tipos"], message: MSG_TIPOS });
  if (d.tipos.includes("PRAZO") && !d.prazoNovo) ctx.addIssue({ code: "custom", path: ["prazoNovo"], message: MSG_PRAZO });
  const comItens = d.tipos.includes("ESCOPO") || d.tipos.includes("VALOR");
  if (comItens && !d.linhas.length) ctx.addIssue({ code: "custom", path: ["linhas"], message: MSG_SEM_ITENS });
  if (!comItens && d.linhas.length) ctx.addIssue({ code: "custom", path: ["tipos"], message: MSG_ITENS_SEM_TIPO });
  const vistos = new Set<string>();
  d.linhas.forEach((l, i) => {
    if (l.tipo === "NOVO") {
      if (!l.descricao) ctx.addIssue({ code: "custom", path: ["linhas", i, "descricao"], message: MSG_DESCRICAO });
      if (!l.capitulo) ctx.addIssue({ code: "custom", path: ["linhas", i, "capitulo"], message: MSG_CAPITULO });
      if (!(l.quantidade > 0)) ctx.addIssue({ code: "custom", path: ["linhas", i, "quantidade"], message: MSG_QUANTIDADE });
    } else {
      if (!l.itemId) ctx.addIssue({ code: "custom", path: ["linhas", i, "itemId"], message: MSG_ITEM });
      else if (vistos.has(l.itemId)) ctx.addIssue({ code: "custom", path: ["linhas", i, "itemId"], message: MSG_ITEM_REPETIDO });
      else vistos.add(l.itemId);
      if (Math.abs(l.quantidade) < EPS) ctx.addIssue({ code: "custom", path: ["linhas", i, "quantidade"], message: MSG_DIFERENCA });
    }
  });
});
export type AditivoInput = z.infer<typeof aditivoSchema>;

/* ───────── envio, aprovação, recusa, cancelamento ───────── */

export const CANAIS_ENVIO_ADITIVO = ["WHATSAPP", "EMAIL", "LINK"] as const;
export type CanalEnvioAditivo = (typeof CANAIS_ENVIO_ADITIVO)[number];
export const enviarAditivoSchema = z.object({ canal: z.enum(CANAIS_ENVIO_ADITIVO, { errorMap: () => ({ message: "Canal de envio inválido. Atualize a página e tente de novo." }) }) });
export const MSG_MOTIVO_CANCELAMENTO_ADITIVO = "Informe o motivo do cancelamento.";
export const cancelarAditivoSchema = z.object({
  motivo: z.string({ required_error: MSG_MOTIVO_CANCELAMENTO_ADITIVO }).trim().min(3, MSG_MOTIVO_CANCELAMENTO_ADITIVO).max(500, "Até 500 caracteres."),
});

export const caminhoPublicoAditivo = (token: string) => `/obra/aditivo/${token}`;
export const tokenAditivoValido = (t: unknown): t is string => typeof t === "string" && /^[A-Za-z0-9_-]{20,80}$/.test(t);

const dataBR = (iso: string) => iso.split("-").reverse().join("/");
/** A mensagem do WhatsApp (e do e-mail pelo programa de quem envia) */
export function mensagemAditivo(d: { obra: string; numero: number; valor: number; prazoNovo: string | null; url: string; empresa: string }): string {
  const partes = [d.valor !== 0 ? `no valor de ${reais(d.valor)}` : null, d.prazoNovo ? `com novo prazo final em ${dataBR(d.prazoNovo)}` : null].filter(Boolean).join(" e ");
  return `${saudacao()}\n\nSegue o ${tituloAditivo(d.numero).toLowerCase()} da obra ${d.obra}${partes ? `, ${partes}` : ""}, para conferência e aprovação:\n${d.url}\n\nAtenciosamente,\n${d.empresa}`;
}

/** O resumo do aditivo para a trilha ("R$ 1.200,00; prazo até 30/06/2027; 3 itens") */
export function resumoAditivo(d: { valor: number; prazoNovo: string | null; linhas: number }): string {
  return [
    `${d.valor < 0 ? "−" : ""}${reais(Math.abs(d.valor))}`,
    d.prazoNovo ? `prazo final ${dataBR(d.prazoNovo)}` : null,
    d.linhas ? `${d.linhas} ${d.linhas === 1 ? "item" : "itens"}` : null,
  ].filter(Boolean).join("; ");
}
