/**
 * Frivo IA — o que todas as ferramentas compartilham: o contexto da sessão, o formato de uma ferramenta, os cortes de
 * texto e a LISTA que volta com links (Fase 1). Fica aqui, e não em lib/ia/ferramentas, para as ferramentas de cada
 * área (lib/ia/ferramentas-*.ts) usarem sem importar umas às outras.
 */
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { comEscopo, filtroOrdens } from "@/lib/escopo/proprios";
import { pode, type Acao, type Permissoes } from "@/lib/permissoes";
import { chaveDiaBR, chaveDiaCivil, horaBR } from "@/lib/fuso";
import { permissaoDeModuloDesligado, type ModulosDesligados } from "@/lib/modulos/catalogo";
import { atividadesDoTecnico } from "@/lib/tecnico/atividades-do-tecnico";
import { emModoTecnico } from "@/lib/tecnico/modo";
import type { TipoMemoria } from "@/lib/ia/memoria";

/** O que a ferramenta sugeriu no cartão, para comparar com o que a pessoa confirmar (lib/ia/memoria-uso) */
export interface Sugerido {
  tipo: TipoMemoria;
  /** O nome como a pessoa disse (cliente e produto) */
  dito: string | null;
  /** De quem é o padrão (equipe, vencimento e forma de pagamento) */
  clienteId: string | null;
  valor: string | null;
}
/** Memória da empresa: as regras usadas e o que foi sugerido neste pedido. Vai no selo do cartão */
export interface MemoriaDoPedido {
  /** A ferramenta que preparou */
  acao: string;
  usadas: { id: string; tipo: TipoMemoria; gatilho: string; valor: string; texto: string }[];
  sugeridos: Sugerido[];
}

/** O que o chat anota depois de responder, junto do registro de uso. As ferramentas só leem: elas põem aqui e a rota grava */
export interface AnotacoesDoPedido {
  /** Consultas que usaram uma regra da memória */
  usos: string[];
  /** Nomes que não se acharam, ou se acharam em dobro */
  naoResolvidos: { tipo: TipoMemoria; gatilho: string; dito: string; valor: string; acao: string }[];
}

export interface ContextoIA {
  empresaId: string;
  usuarioId: string;
  permissoes: Permissoes;
  role?: string;
  /** O cadastro de colaborador ligado ao login (o da sessão). No app, só as OS com atividade dele existem; sem ele, nenhuma */
  tecnicoId?: string | null;
  agora?: Date;
  /** O que a PESSOA digitou nesta conversa, da mais nova para a mais antiga (nunca o texto do modelo nem o do banco) */
  falas?: readonly string[];
  /** Memória da empresa: o que este pedido usou e sugeriu. Cada ferramenta começa com um novo */
  memoria?: MemoriaDoPedido;
  /** Ausente (fora do chat): nada se anota */
  anotacoes?: AnotacoesDoPedido;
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

/** Quem está no app de campo (a mesma regra que leva ao app, lib/tecnico/modo): não vê valor nem telefone de cliente */
export const ehTecnico = (ctx: Pick<ContextoIA, "role"> & Partial<Pick<ContextoIA, "permissoes" | "tecnicoId">>) => emModoTecnico(ctx);

/** As áreas que o app de campo mostra. O resto é do escritório: não abre no app, então a IA também não conta */
const AREAS_DO_APP: readonly string[] = ["ordens", "equipamentos", "calendario"];
export const foraDoApp = (f: Pick<Ferramenta, "exige" | "mostraValores">) => !!f.mostraValores || !f.exige.length || f.exige.some(([m]) => !AREAS_DO_APP.includes(m));

export { hrefInterno, lista, listasDosResultados, type ItemListaIA, type ListaIA, type Unidade } from "@/lib/ia/lista";

/** A permissão da pessoa E o módulo ligado na empresa: com o módulo desligado, a resposta também não traz o dado dele */
export const podeCtx = (ctx: ContextoIA, modulo: string, acao: Acao = "visualizar") =>
  pode(ctx.permissoes, modulo, acao, ctx.role) && !permissaoDeModuloDesligado(ctx.desligados, modulo, acao);
export const verFinanceiro = (ctx: ContextoIA) => podeCtx(ctx, "financeiro", "visualizar");

/** No app, só as atividades da pessoa (sem colaborador ligado, nenhuma); no escritório, sem limite */
export const escopoAtividades = (ctx: ContextoIA): Prisma.AtividadeOsWhereInput =>
  (!ehTecnico(ctx) ? {} : ctx.tecnicoId ? atividadesDoTecnico(ctx.tecnicoId) : { id: { in: [] } });

/** A ficha do equipamento conta o que todos fizeram nele, também no app: vale só o "Ver só os próprios" */
export const escopoOsDaFicha = (ctx: ContextoIA): Prisma.OrdemServicoWhereInput => filtroOrdens({ id: ctx.usuarioId, role: ctx.role, permissoes: ctx.permissoes });

/** As OS que existem para quem pergunta: COM-1 ("Ver só os próprios") e, no app, só as que têm atividade da pessoa */
export const escopoOs = (ctx: ContextoIA): Prisma.OrdemServicoWhereInput =>
  comEscopo<Prisma.OrdemServicoWhereInput>(escopoOsDaFicha(ctx), ehTecnico(ctx) ? { atividades: { some: escopoAtividades(ctx) } } : {});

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
