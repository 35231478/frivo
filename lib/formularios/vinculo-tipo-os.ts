/** Configurações › Formulários › Vínculos: o formulário ligado ao TIPO DE OS (formulario_vinculos, alvo TIPO_OS). */
import { z } from "zod";
import type { VinculoTipoOsHistorico } from "@/lib/formularios/historico";

export const INCLUIR_VINCULO_TIPO_OS = { tipoOs: { select: { id: true, nome: true, cor: true } } } as const;

export const flagsVinculoTipoOs = z.object({
  obrigatorioIniciar: z.boolean().optional(), obrigatorioConcluir: z.boolean().optional(), obrigatorioImpedir: z.boolean().optional(),
}).strict();

export interface VinculoTipoOsTela {
  id: string; tipoOs: { id: string; nome: string; cor: string };
  obrigatorioIniciar: boolean; obrigatorioConcluir: boolean; obrigatorioImpedir: boolean;
}
type Linha = Omit<VinculoTipoOsTela, "tipoOs"> & { tipoOs: VinculoTipoOsTela["tipoOs"] | null };

export const vinculoTipoOsNaTela = (v: Linha): VinculoTipoOsTela => ({
  id: v.id, tipoOs: v.tipoOs!, obrigatorioIniciar: v.obrigatorioIniciar, obrigatorioConcluir: v.obrigatorioConcluir, obrigatorioImpedir: v.obrigatorioImpedir,
});
export const vinculoTipoOsNoHistorico = (v: Linha): VinculoTipoOsHistorico => ({ ...vinculoTipoOsNaTela(v), tipoOs: v.tipoOs?.nome ?? "" });
