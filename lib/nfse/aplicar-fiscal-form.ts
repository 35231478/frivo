/**
 * "Aplicar dados fiscais (NFS-e)" em massa: o formulário da tela (vazio, o que vai para o servidor, quantos campos).
 * Separado de lib/nfse/aplicar-fiscal para a barra de ações em massa (em todas as listas) não puxar o registro de
 * cadastros. As regras do servidor continuam lá.
 */
export type ModoCnae = "manter" | "empresa" | "proprio";
export interface FormAplicarFiscal {
  codigoLc116: string;
  codigoMunicipal: string;
  cnaeModo: ModoCnae;
  cnae: string;
  /** "" = não alterar */
  nfseTributacao: string;
  aliquotaISS: string;
  /** "" = não alterar */
  issRetido: "" | "true" | "false";
  discriminacaoPadrao: string;
}

export const FORM_VAZIO: FormAplicarFiscal = {
  codigoLc116: "", codigoMunicipal: "", cnaeModo: "manter", cnae: "", nfseTributacao: "", aliquotaISS: "", issRetido: "", discriminacaoPadrao: "",
};

/** O corpo que vai para o servidor: só o que foi preenchido */
export function dadosDoForm(f: FormAplicarFiscal): Record<string, string | null> {
  const d: Record<string, string | null> = {};
  for (const k of ["codigoLc116", "codigoMunicipal", "nfseTributacao", "aliquotaISS", "issRetido", "discriminacaoPadrao"] as const) {
    if (f[k].trim()) d[k] = f[k].trim();
  }
  if (f.cnaeModo === "empresa") d.cnae = null;
  if (f.cnaeModo === "proprio" && f.cnae.trim()) d.cnae = f.cnae.trim();
  return d;
}

/** Quantos campos vão ser aplicados (0 = nada a fazer) */
export const totalCampos = (f: FormAplicarFiscal) => Object.keys(dadosDoForm(f)).length;
