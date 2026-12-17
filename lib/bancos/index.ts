/**
 * Qual adaptador atende: o boleto vai ao banco que o emitiu (`contas_receber.boleto_banco`; vazio = Inter, todos os
 * boletos de antes da interface única); a emissão nova vai ao banco ligado da empresa.
 */
import type { IdBancoCobranca } from "@/lib/bancos/registro";
import type { AdaptadorBanco } from "@/lib/bancos/tipos";
import { adaptadorInter, TEXTO_INTER_DESLIGADO } from "@/lib/bancos/inter";
import { adaptadorItau } from "@/lib/bancos/itau";

/** Na ordem do registro: com os dois ligados, a emissão nova sai pelo Inter (o de sempre) */
const ADAPTADORES: Record<string, AdaptadorBanco> = { INTER: adaptadorInter, ITAU: adaptadorItau };

/** Os adaptadores prontos, na ordem do registro */
export const adaptadores = (): AdaptadorBanco[] => Object.values(ADAPTADORES);

/** O adaptador do banco do boleto (vazio ou desconhecido = Inter, o único de antes) */
export function adaptadorDoBoleto(boletoBanco: string | null | undefined): AdaptadorBanco {
  return (boletoBanco && ADAPTADORES[boletoBanco]) || adaptadorInter;
}

export function adaptador(id: IdBancoCobranca): AdaptadorBanco | null {
  return ADAPTADORES[id] ?? null;
}

/**
 * O banco que emite o boleto novo da empresa: o primeiro ligado. Nenhum ligado: o Inter, que recusa com a frase de
 * sempre (a rotina dos contratos e a tela a reconhecem).
 */
export async function bancoDeEmissao(empresaId: string): Promise<AdaptadorBanco> {
  for (const a of adaptadores()) if (await a.ativo(empresaId)) return a;
  return adaptadorInter;
}

export { TEXTO_INTER_DESLIGADO };
