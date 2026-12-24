import type { Prisma } from "@prisma/client";
import { DIAS_AVISO_GARANTIA } from "@/lib/equipamento-garantia";
import { DIAS_FORA_DA_FAIXA } from "@/lib/checklist/faixas";
import { lerPaginacao, um, type ParamsUrl, TAMANHO_OPERACIONAL } from "@/lib/listagem";
import { daLista } from "@/lib/listagem/valor-do-endereco";
import { LABELS_TIPO_EQUIPAMENTO } from "@/lib/utils";
import { TIPOS_INTERNOS } from "@/lib/equipamento/alteracoes-campo";
import { lerFiltroSituacao, type FiltroSituacao } from "@/lib/equipamento/situacao-filtro";
export { TAMANHOS_PAGINA } from "@/lib/listagem";

/**
 * Filtros/ordenação da listagem de equipamentos, lidos da URL (server-side).
 * A URL é a fonte da verdade: filtros persistem ao recarregar, compartilhar link
 * ou voltar do perfil, e a busca/paginação rodam no banco (aguenta milhares).
 */

export type OrdemListagem = "nome" | "cliente" | "tipo" | "garantia" | "ultimo" | "instalacao" | "ambiente" | "garantiaInicio" | "criadoEm" | "serie" | "modelo" | "situacao";
export const ORDENS_VALIDAS: OrdemListagem[] = ["nome", "cliente", "tipo", "garantia", "ultimo", "instalacao", "ambiente", "garantiaInicio", "criadoEm", "serie", "modelo", "situacao"];

export interface FiltrosListagem {
  q: string;
  cliente: string;
  unidade: string;
  setor: string;
  tipos: string[];
  status: "ativo" | "inativo" | "todos";
  garantia: "" | "vigente" | "vencendo" | "vencida" | "sem";
  qr: "" | "com" | "sem";
  fluido: string;
  /** A24/A30: unidade interna (split, evaporadora, cassete, piso-teto) sem condensadora ligada e sem dados da externa */
  semExterna: boolean;
  /** A24/A30: sem nº de série, sem marca ou modelo (o alterado em campo a conferir fica em Conferir cadastro) */
  etiquetaAConfirmar: boolean;
  /** Anotação do Edione: situação atual Parado, Atenção ou as duas (lib/equipamento/situacao-atual) */
  situacao: FiltroSituacao | "";
  /** GER-05: os dias de aviso da garantia da empresa (a página preenche; sem eles, o padrão de fábrica) */
  avisoGarantiaDias?: number;
  /** DSH-02: com medição fora da faixa esperada nos últimos dias (o mesmo número do Painel) */
  medicaoFora: boolean;
  /** GER-05: os dias de "Fora do esperado" da empresa (a página preenche; sem eles, o padrão de fábrica) */
  foraDaFaixaDias?: number;
  ordem: OrdemListagem;
  dir: "asc" | "desc";
  pagina: number;
  porPagina: number;
}

export function lerFiltros(sp: ParamsUrl): FiltrosListagem {
  const status = um(sp.status);
  const garantia = um(sp.garantia);
  const qr = um(sp.qr);
  const ordem = um(sp.ordem) as OrdemListagem;
  return {
    q: um(sp.q).trim(),
    cliente: um(sp.cliente),
    unidade: um(sp.unidade),
    setor: um(sp.setor),
    tipos: um(sp.tipos).split(",").filter((t) => !!daLista(t, LABELS_TIPO_EQUIPAMENTO)),
    // Padrão: só ativos (o dia a dia é sobre o parque em operação)
    status: status === "inativo" || status === "todos" ? status : "ativo",
    garantia: (["vigente", "vencendo", "vencida", "sem"] as const).find((g) => g === garantia) ?? "",
    qr: qr === "com" || qr === "sem" ? qr : "",
    fluido: um(sp.fluido),
    semExterna: um(sp.semExterna) === "1",
    etiquetaAConfirmar: um(sp.etiqueta) === "1",
    situacao: lerFiltroSituacao(um(sp.situacao)),
    medicaoFora: um(sp.medicao) === "fora",
    ordem: ORDENS_VALIDAS.includes(ordem) ? ordem : "nome",
    dir: um(sp.dir) === "desc" ? "desc" : "asc",
    ...lerPaginacao(sp, TAMANHO_OPERACIONAL),
  };
}

const vazio = (campo: "externaMarca" | "externaModelo" | "externaNumeroSerie"): Prisma.EquipamentoWhereInput => ({ OR: [{ [campo]: null }, { [campo]: "" }] });

/** A24/A30 "Sem unidade externa" (a mesma regra de `semUnidadeExterna`, lib/equipamento/alteracoes-campo) */
export const WHERE_SEM_EXTERNA: Prisma.EquipamentoWhereInput = {
  AND: [{ tipo: { in: [...TIPOS_INTERNOS] } }, { ligadaAId: null }, vazio("externaMarca"), vazio("externaModelo"), vazio("externaNumeroSerie")],
};

/**
 * DSH-02: medição fora da faixa esperada (app ou escritório) nos últimos `dias`. A mesma regra do indicador "Fora do
 * esperado" do Painel (lib/dashboard/dados › medicoesForaDaFaixa), que conta os equipamentos e abre esta lista.
 */
export function whereMedicaoForaRecente(agora = new Date(), dias = DIAS_FORA_DA_FAIXA): Prisma.EquipamentoWhereInput {
  return { checklistRespostas: { some: { foraDaFaixa: true, respondidoEm: { gte: new Date(agora.getTime() - dias * 86_400_000) } } } };
}

/**
 * A24/A30 "Falta nº de série, marca ou modelo". Até 17/12 o filtro também trazia os dados da etiqueta alterados em
 * campo a conferir: é a fila de Equipamentos › Conferir cadastro, onde se decide (EQ M7). Aqui fica só o que falta.
 */
export const WHERE_ETIQUETA_A_CONFIRMAR: Prisma.EquipamentoWhereInput = {
  OR: [{ numeroSerie: null }, { numeroSerie: "" }, { marca: "" }, { modelo: "" }],
};

/** Filtro de garantia por data de fim (mesma regra de `situacaoGarantia`, com os dias de aviso da empresa). */
function whereGarantia(g: FiltrosListagem["garantia"], avisoDias = DIAS_AVISO_GARANTIA): Prisma.EquipamentoWhereInput | null {
  if (!g) return null;
  const hoje = new Date();
  const limite = new Date(hoje.getTime() + avisoDias * 86_400_000);
  if (g === "sem") return { garantiaAte: null };
  if (g === "vencida") return { garantiaAte: { lt: hoje } };
  if (g === "vencendo") return { garantiaAte: { gte: hoje, lte: limite } };
  return { garantiaAte: { gt: limite } };
}

/**
 * Monta o `where`. `ignorar` permite reaproveitar o escopo sem um filtro
 * (ex.: contadores de garantia calculados sem o próprio filtro de garantia).
 * `idsSituacao`: os equipamentos na situação filtrada, já resolvidos no servidor (lib/equipamento/situacao-atual ›
 * whereListaEquipamentos). Com o filtro de situação e sem os ids, nada volta (nunca a lista inteira).
 */
export function montarWhere(
  empresaId: string,
  f: FiltrosListagem,
  ignorar: Partial<Record<"garantia" | "status", boolean>> = {},
  idsSituacao?: string[],
  semAcento: Prisma.EquipamentoWhereInput[] = [],
): Prisma.EquipamentoWhereInput {
  const and: Prisma.EquipamentoWhereInput[] = [{ empresaId }];
  if (f.situacao) and.push({ id: { in: idsSituacao ?? [] } });

  if (!ignorar.status && f.status !== "todos") and.push({ ativo: f.status === "ativo" });
  if (f.cliente) and.push({ unidade: { clienteId: f.cliente } });
  if (f.unidade) and.push({ unidadeId: f.unidade });
  if (f.setor) and.push({ setor: { equals: f.setor, mode: "insensitive" } });
  if (f.tipos.length) and.push({ tipo: { in: f.tipos as any } });
  if (f.fluido) and.push({ fluido: f.fluido });
  if (f.qr === "com") and.push({ qrcode: { isNot: null } });
  if (f.qr === "sem") and.push({ qrcode: { is: null } });
  if (f.semExterna) and.push(WHERE_SEM_EXTERNA);
  if (f.etiquetaAConfirmar) and.push(WHERE_ETIQUETA_A_CONFIRMAR);
  if (f.medicaoFora) and.push(whereMedicaoForaRecente(new Date(), f.foraDaFaixaDias));
  if (!ignorar.garantia) {
    const g = whereGarantia(f.garantia, f.avisoGarantiaDias);
    if (g) and.push(g);
  }

  if (f.q) {
    const contem = { contains: f.q, mode: "insensitive" as const };
    and.push({
      OR: [
        { nome: contem }, { modelo: contem }, { marca: contem },
        { numeroSerie: contem }, { patrimonio: contem },
        { setor: contem }, { localizacao: contem },
        { unidade: { nome: contem } },
        { unidade: { cliente: { nome: contem } } },
        { unidade: { cliente: { nomeFantasia: contem } } },
        { qrcode: { codigo: contem } },
        ...semAcento,
      ],
    });
  }
  return { AND: and };
}

/** A situação da linha, do que pede ação ao que está fora de uso: Parado, Atenção, Ativo, Inativo */
export const pesoDaSituacao = (ativo: boolean, situacao: string | null | undefined): number =>
  !ativo ? 3 : situacao === "PARADO" ? 0 : situacao === "COM_RESTRICAO" ? 1 : 2;

/** Ordenação no banco (o "último atendimento" e a situação são ordenados em memória — ver page.tsx). */
export function montarOrderBy(f: FiltrosListagem): Prisma.EquipamentoOrderByWithRelationInput[] {
  const d = f.dir;
  const fim: Prisma.EquipamentoOrderByWithRelationInput[] = [{ id: "asc" }];
  switch (f.ordem) {
    case "cliente":
      return [
        { unidade: { cliente: { nome: d } } }, { unidade: { nome: d } },
        { setor: { sort: d, nulls: "last" } }, { localizacao: { sort: d, nulls: "last" } }, ...fim,
      ];
    case "tipo":
      return [{ tipo: d }, { marca: "asc" }, ...fim];
    case "garantia":
      return [{ garantiaAte: { sort: d, nulls: "last" } }, ...fim];
    case "ambiente":
      return [{ setor: { sort: d, nulls: "last" } }, { localizacao: { sort: d, nulls: "last" } }, { unidade: { nome: "asc" } }, ...fim];
    case "garantiaInicio":
      return [{ garantiaInicio: { sort: d, nulls: "last" } }, ...fim];
    case "criadoEm":
      return [{ criadoEm: d }, ...fim];
    case "serie":
      return [{ numeroSerie: { sort: d, nulls: "last" } }, ...fim];
    case "modelo":
      return [{ modelo: d }, { marca: "asc" }, ...fim];
    case "instalacao":
      return [{ dataInstalacao: { sort: d, nulls: "last" } }, ...fim];
    default:
      return [{ nome: { sort: d, nulls: "last" } }, { marca: d }, { modelo: d }, ...fim];
  }
}
