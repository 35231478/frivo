/**
 * Frivo IA — o que todas as ferramentas compartilham: o contexto da sessão, o formato de uma ferramenta, os cortes de
 * texto e a LISTA que volta com links (Fase 1). Fica aqui, e não em lib/ia/ferramentas, para as ferramentas de cada
 * área (lib/ia/ferramentas-*.ts) usarem sem importar umas às outras.
 */
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { filtroOrdens } from "@/lib/escopo/proprios";
import { pode, type Acao, type Permissoes } from "@/lib/permissoes";
import { chaveDiaBR, chaveDiaCivil, horaBR } from "@/lib/fuso";
import { permissaoDeModuloDesligado, type ModulosDesligados } from "@/lib/modulos/catalogo";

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
  /** Além de `exige`, ao menos uma destas (a ferramenta que serve dois lados confere o lado ao executar) */
  exigeUma?: Requisito[];
  /** A resposta É valor em reais (contas, fluxo): o perfil técnico nunca recebe, nem com a permissão marcada */
  mostraValores?: boolean;
  executar: (input: z.infer<S>, ctx: ContextoIA) => Promise<unknown>;
}

/** O perfil técnico (o app de campo): não vê valor nem telefone de cliente (regra da Fase 1) */
export const ehTecnico = (ctx: Pick<ContextoIA, "role">) => ctx.role === "TECNICO";

export { hrefInterno, lista, listasDosResultados, type ItemListaIA, type ListaIA, type Unidade } from "@/lib/ia/lista";

/** A permissão da pessoa E o módulo ligado na empresa: com o módulo desligado, a resposta também não traz o dado dele */
export const podeCtx = (ctx: ContextoIA, modulo: string, acao: Acao = "visualizar") =>
  pode(ctx.permissoes, modulo, acao, ctx.role) && !permissaoDeModuloDesligado(ctx.desligados, modulo, acao);
export const verFinanceiro = (ctx: ContextoIA) => podeCtx(ctx, "financeiro", "visualizar");

/** COM-1: "Ver só os próprios" em OS — o assistente só conta e mostra as OS do escopo de quem pergunta */
export const escopoOs = (ctx: ContextoIA) => filtroOrdens({ id: ctx.usuarioId, role: ctx.role, permissoes: ctx.permissoes });

/** Os clientes que a pessoa pode ver pelo nome: o técnico, só os das OS do escopo dele; os outros perfis já filtram por cliente na tela */
export const clientesVisiveis = (ctx: ContextoIA): Prisma.ClienteWhereInput => (ehTecnico(ctx) ? { ordensServico: { some: escopoOs(ctx) } } : {});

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
/** Data gravada como DIA (meia-noite UTC) ou como instante: o dia sozinho, ou o dia e a hora em Brasília (previsão da OS) */
export const diaOuDataBR = (d: Date | null | undefined) =>
  (!d ? null : d.getUTCHours() === 0 && d.getUTCMinutes() === 0 && d.getUTCSeconds() === 0 && d.getUTCMilliseconds() === 0 ? diaBR(d) : dataBR(d));
export const num = (v: unknown) => (v == null ? null : Number(v));

/** "OS-107", "OS-2026-0107", "0107" ou "107" → filtro pelo número da OS (ou do chamado), sempre na empresa. */
export function filtroNumero(numero: string, empresaId: string) {
  const n = numero.trim().toUpperCase();
  if (/^\d{1,9}$/.test(n)) {
    // formato novo (OS-107) e antigo (OS-2026-0107): o sequencial é o que vem depois do último hífen
    const sufixos = [...new Set([`-${String(Number(n))}`, `-${n.padStart(4, "0")}`])];
    return { empresaId, OR: sufixos.flatMap((s) => [{ numero: { endsWith: s } }, { chamadoNumero: { endsWith: s } }]) };
  }
  return { empresaId, OR: [{ numero: n }, { chamadoNumero: n }] };
}
export const textoCurto = (max: number) => z.string().trim().min(1).max(max);
