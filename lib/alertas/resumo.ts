/**
 * O TOTAL DAS PENDÊNCIAS, um só: o número do sino, a aba Pendências e a tela Pendências leem daqui (regra pura).
 *
 * O total é a soma do que aparece nas áreas: os itens do catálogo (lib/alertas/pendencias) e os alertas do sino que pedem
 * ação (lib/alertas/dispensados › SO_NO_SINO com área). Fora dele: o dispensado, o lido hoje no sino (lib/alertas/lidos) e
 * o que só informa, como a nota emitida (Outros alertas).
 */
import { ROTULO_AREA, avisoDoItem, painelDePendencias, type AreaPendencia, type DadosPendencias, type IdPendencia, type ItemPendencia } from "@/lib/alertas/pendencias";
import { SO_NO_SINO, alertasDoSino, areasSemDispensados, outrosAlertas, soInforma, type IdDispensavel, type OutroAlerta } from "@/lib/alertas/dispensados";
import { ehAvisoDoNumero, type AvisoDoNumero } from "@/lib/alertas/lidos";
import type { EscopoDoSino } from "@/lib/alertas/sino";

/** Um item de Pendências: do catálogo ou alerta do sino que pede ação */
export interface ItemDoResumo extends Omit<ItemPendencia, "id"> { id: IdDispensavel; /** Já tocado hoje no sino: aparece apagado e fora do total */ lido: boolean }
export interface AreaDoResumo { area: AreaPendencia; rotulo: string; itens: ItemDoResumo[] }
export interface ResumoPendencias { areas: AreaDoResumo[]; outros: OutroAlerta[]; total: number; /** Quantos o lido de hoje tirou do total */ lidosHoje: number }

/** O aviso com a marca de lido de um item (null: o item não tem a marca) */
const avisoDe = (id: IdDispensavel): AvisoDoNumero | null => (id in SO_NO_SINO ? (ehAvisoDoNumero(id) ? id : null) : avisoDoItem(id as IdPendencia));

export function resumoPendencias(d: DadosPendencias, escopo: EscopoDoSino, dispensados: readonly IdDispensavel[], lidos: readonly AvisoDoNumero[]): ResumoPendencias {
  const lido = (id: IdDispensavel) => { const a = avisoDe(id); return !!a && lidos.includes(a); };
  const doCatalogo = new Map(areasSemDispensados(painelDePendencias(d, escopo), dispensados).map((a) => [a.area, a.itens]));
  const doSino = alertasDoSino(d, dispensados).filter((a) => !soInforma(a.id));
  const areas = (Object.keys(ROTULO_AREA) as AreaPendencia[]).map((area) => ({
    area, rotulo: ROTULO_AREA[area],
    itens: [
      ...(doCatalogo.get(area) ?? []).map((i) => ({ ...i, lido: lido(i.id) })),
      ...doSino.filter((a) => SO_NO_SINO[a.id].area === area).map((a) => ({ ...a, tom: SO_NO_SINO[a.id].tom!, icone: SO_NO_SINO[a.id].icone!, detalhe: null, lido: lido(a.id) })),
    ],
  })).filter((a) => a.itens.length > 0);
  const itens = areas.flatMap((a) => a.itens);
  const soma = (l: ItemDoResumo[]) => l.reduce((s, i) => s + i.valor, 0);
  return { areas, outros: outrosAlertas(d, dispensados), total: soma(itens.filter((i) => !i.lido)), lidosHoje: soma(itens.filter((i) => i.lido)) };
}

/** O toque num aviso do sino tira o valor dele do total? O que só informa nunca esteve no total */
export const contaNoTotal = (campo: string): boolean => ehAvisoDoNumero(campo) && !soInforma(campo);

/** Os itens do catálogo que o sino não desenha um a um: a aba Pendências os lista depois dos outros, para somar o total */
export const NO_FIM_DA_ABA: readonly IdPendencia[] = [
  "folhaAGerar", "contasPagarHoje", "contasReceberHoje", "certificadoBancoVencido", "certificadoBancoVencendo", "certificadoDigitalVencido", "certificadoDigitalVencendo",
  "pedidosCliente", "contratosVencidos", "contratosVencendo", "locaisForaDoContrato", "documentosEmpresaVencidos", "documentosEmpresaVencendo", "licitacoesDocumentoAntes",
  "pmocParaAprovar", "pmocDevolvidos", "pmocOsAtrasadas", "laudosAusentes", "artsVencidas", "artsVencendo", "artsSemUso", "obrasAtrasadas", "medicoesAEmitir", "medicoesAguardando", "osObraSemMaterial", "notasSemObra", "obrasCustoAcima",
  "cadastrosAConferir", "retornosAConfirmar", "relatorioSemContato", "avisosChegada", "semNotificacoes",
];

/** O total como ele aparece nos três lugares: 4054 vira "4.054" */
export const textoDoTotal = (n: number): string => n.toLocaleString("pt-BR");
