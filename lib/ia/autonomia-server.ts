import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  MAPA_PADRAO, mapaDeLinhas, textoMudanca, validarMudanca, type MapaAutonomia, type NivelAutonomia, type TipoAutonomia,
} from "@/lib/ia/autonomia";

/**
 * Frivo IA, Fase 6: os níveis de autonomia da empresa no banco (tabela `ia_autonomia`, SQL aditivo
 * prisma/sql/2027-06-30_ia_autonomia.sql). Enquanto o SQL não for aplicado, a leitura devolve o padrão (2 em tudo, o
 * comportamento da Fase 5) com `semTabela`, e a gravação responde que depende do SQL: nada quebra.
 * Toda mudança fica registrada em ia_uso (origem "ia_autonomia"): quem, quando, de qual nível para qual.
 */

export const ORIGEM_AUTONOMIA = "ia_autonomia";

export interface AutonomiaDaEmpresa { niveis: MapaAutonomia; semTabela: boolean }

/** A tabela ainda não existe (o SQL não foi aplicado) */
export const tabelaFaltando = (e: unknown) =>
  e instanceof Prisma.PrismaClientKnownRequestError && (e.code === "P2021" || e.code === "P2010")
  || (e instanceof Error && /ia_autonomia.*(does not exist|não existe)/i.test(e.message));

export async function autonomiaDaEmpresa(empresaId: string): Promise<AutonomiaDaEmpresa> {
  try {
    const linhas = await prisma.iaAutonomia.findMany({ where: { empresaId }, select: { tipo: true, nivel: true } });
    return { niveis: mapaDeLinhas(linhas), semTabela: false };
  } catch (e) {
    if (tabelaFaltando(e)) return { niveis: MAPA_PADRAO, semTabela: true };
    throw e;
  }
}

export type ResultadoMudanca = { ok: true; niveis: MapaAutonomia } | { ok: false; erro: string; status: number };

export async function mudarAutonomia(ctx: { empresaId: string; usuarioId: string }, tipo: unknown, nivel: unknown): Promise<ResultadoMudanca> {
  const v = validarMudanca(tipo, nivel);
  if (!v.ok) return { ok: false, erro: v.erro, status: 400 };
  const atual = await autonomiaDaEmpresa(ctx.empresaId);
  if (atual.semTabela) return { ok: false, erro: "A gravação dos níveis depende do SQL da Fase 6, ainda não aplicado.", status: 503 };
  const antes = atual.niveis[v.tipo];
  if (antes === v.nivel) return { ok: true, niveis: atual.niveis };
  await prisma.$transaction([
    prisma.iaAutonomia.upsert({
      where: { empresaId_tipo: { empresaId: ctx.empresaId, tipo: v.tipo } },
      create: { empresaId: ctx.empresaId, tipo: v.tipo, nivel: v.nivel, atualizadoPor: ctx.usuarioId },
      update: { nivel: v.nivel, atualizadoPor: ctx.usuarioId },
    }),
    prisma.iaUso.create({
      data: {
        empresaId: ctx.empresaId, usuarioId: ctx.usuarioId, modelo: "config", origem: ORIGEM_AUTONOMIA,
        pergunta: textoMudanca(v.tipo, antes, v.nivel).slice(0, 300), ferramentas: [`autonomia:${v.tipo}`, `nivel:${antes}>${v.nivel}`],
      },
    }),
  ]);
  return { ok: true, niveis: { ...atual.niveis, [v.tipo]: v.nivel } };
}

/** As empresas com o tipo no nível pedido (a rotina do nível 3) e quem ligou */
export async function empresasNoNivel(tipo: TipoAutonomia, nivel: NivelAutonomia): Promise<{ empresaId: string; atualizadoPor: string | null }[]> {
  try {
    return await prisma.iaAutonomia.findMany({ where: { tipo, nivel }, select: { empresaId: true, atualizadoPor: true } });
  } catch (e) {
    if (tabelaFaltando(e)) return [];
    throw e;
  }
}
