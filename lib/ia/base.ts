/**
 * Frivo IA — o que todas as ferramentas compartilham: o contexto da sessão, o formato de uma ferramenta, os cortes de
 * texto e a LISTA que volta com links (Fase 1). Fica aqui, e não em lib/ia/ferramentas, para as ferramentas de cada
 * área (lib/ia/ferramentas-*.ts) usarem sem importar umas às outras.
 */
import { z } from "zod";
import { filtroOrdens } from "@/lib/escopo/proprios";
import { pode, type Acao, type Permissoes } from "@/lib/permissoes";
import { chaveDiaBR, chaveDiaCivil, horaBR } from "@/lib/fuso";
import type { ModulosDesligados } from "@/lib/modulos/catalogo";

export interface ContextoIA {
  empresaId: string;
  usuarioId: string;
  permissoes: Permissoes;
  role?: string;
  agora?: Date;
  /** Loja de Módulos: os módulos que a empresa desligou — ferramenta de módulo desligado nem é oferecida à IA */
  desligados?: ModulosDesligados | null;
}

export type Requisito = [modulo: string, acao: Acao];

export interface Ferramenta<S extends z.ZodTypeAny = z.ZodTypeAny> {
  nome: string;
  descricao: string;
  entrada: S;
  /** JSON Schema enviado à API (espelha `entrada`). */
  schema: Record<string, unknown>;
  /** Todas as permissões exigidas (E lógico). */
  exige: Requisito[];
  /** A resposta É valor em reais (contas, fluxo): o perfil técnico nunca recebe, nem com a permissão marcada */
  mostraValores?: boolean;
  executar: (input: z.infer<S>, ctx: ContextoIA) => Promise<unknown>;
}

/** O perfil técnico (o app de campo): não vê valor nem telefone de cliente (regra da Fase 1) */
export const ehTecnico = (ctx: Pick<ContextoIA, "role">) => ctx.role === "TECNICO";

/**
 * A LISTA de registros de uma resposta (Fase 1, item 3): o resumo (quantidade e, quando o perfil vê valores, o total)
 * e cada registro com o endereço da tela certa. O número sai da MESMA consulta da tela que o `href` abre, para o que
 * a IA diz e o que a tela mostra nunca divergirem. A tela do chat desenha a lista a partir daqui, não do texto da IA.
 */
export interface ListaIA {
  titulo: string;
  /** A tela com a lista inteira, já filtrada como a consulta */
  href: string;
  quantidade: number;
  /** Soma em reais (só quando o perfil vê valores) */
  total?: number;
  itens: ItemListaIA[];
  /** Quantos registros ficaram fora de `itens` (o corte da lista); a tela de `href` mostra todos */
  restantes: number;
}

export interface ItemListaIA {
  rotulo: string;
  detalhe?: string;
  /** Valor em reais (só quando o perfil vê valores) */
  valor?: number;
  href: string;
}

/** Monta a lista cortada em `max` itens, guardando quantos ficaram fora */
export function lista(titulo: string, href: string, quantidade: number, itens: ItemListaIA[], max: number, total?: number): ListaIA {
  return { titulo, href, quantidade, ...(total === undefined ? {} : { total: Math.round(total * 100) / 100 }), itens: itens.slice(0, max), restantes: Math.max(0, quantidade - Math.min(itens.length, max)) };
}

export const podeCtx = (ctx: ContextoIA, modulo: string, acao: Acao = "visualizar") => pode(ctx.permissoes, modulo, acao, ctx.role);
export const verFinanceiro = (ctx: ContextoIA) => podeCtx(ctx, "financeiro", "visualizar");

/** COM-1: "Ver só os próprios" em OS — o assistente só conta e mostra as OS do escopo de quem pergunta */
export const escopoOs = (ctx: ContextoIA) => filtroOrdens({ id: ctx.usuarioId, role: ctx.role, permissoes: ctx.permissoes });

/** Corta textos vindos do banco (o modelo recebe só o necessário; reduz superfície de injeção). */
export const t = (s: string | null | undefined, max = 300) => (s == null ? null : s.length > max ? `${s.slice(0, max)}…` : s);
export const nomeCli = (c: { nome: string; nomeFantasia: string | null } | null | undefined) => (c ? c.nomeFantasia || c.nome : null);
export const dataBR = (d: Date | null | undefined) => {
  if (!d) return null;
  const [a, m, dia] = chaveDiaBR(d).split("-");
  return `${dia}/${m}/${a} ${horaBR(d)}`;
};
/** Só o dia ("dd/mm/aaaa"), para vencimentos e datas sem hora (dia civil: meia-noite UTC = o próprio dia) */
export const diaBR = (d: Date | string | null | undefined) => {
  if (!d) return null;
  const [a, m, dia] = (typeof d === "string" ? d : chaveDiaCivil(d)).slice(0, 10).split("-");
  return `${dia}/${m}/${a}`;
};
export const num = (v: unknown) => (v == null ? null : Number(v));
export const textoCurto = (max: number) => z.string().trim().min(1).max(max);
