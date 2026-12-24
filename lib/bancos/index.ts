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
 * O banco que emite o boleto novo da empresa. A escolha é pela conta de recebimento da conta a receber: o banco
 * ligado cuja conta de recebimento é aquela emite (a conta do Itaú → Itaú; a do Inter → Inter). Sem conta, ou numa
 * conta que não é de nenhum banco ligado: o primeiro ligado na ordem do registro (o Inter, o de sempre). Nenhum
 * ligado: o Inter, que recusa com a frase de sempre (a rotina dos contratos e a tela a reconhecem).
 */
export async function bancoDeEmissao(empresaId: string, contaBancariaId?: string | null): Promise<AdaptadorBanco> {
  if (contaBancariaId) {
    for (const a of adaptadores()) {
      if (await a.ativo(empresaId) && (await a.contaDeRecebimento(empresaId)) === contaBancariaId) return a;
    }
  }
  for (const a of adaptadores()) if (await a.ativo(empresaId)) return a;
  return adaptadorInter;
}

/** Os bancos ligados da empresa, na ordem do registro (a tela mostra quem emite e libera "Gerar boleto") */
export async function bancosLigados(empresaId: string): Promise<AdaptadorBanco[]> {
  const r: AdaptadorBanco[] = [];
  for (const a of adaptadores()) if (await a.ativo(empresaId)) r.push(a);
  return r;
}

/**
 * Por que NENHUM boleto sai agora (null = algum banco emite): com o Inter e o Itaú ligados, o certificado vencido de um
 * não para o outro. Cada conta emite pelo seu banco, e a do banco parado fica de fora com o motivo. Com um banco só, é o
 * bloqueio dele, como sempre.
 */
export async function bloqueioDeTodosOsBancos(empresaId: string): Promise<string | null> {
  const ligados = await bancosLigados(empresaId);
  if (!ligados.length) return adaptadorInter.bloqueioDeEmissao(empresaId);
  let primeiro: string | null = null;
  for (const a of ligados) {
    const bloqueio = await a.bloqueioDeEmissao(empresaId);
    if (!bloqueio) return null;
    primeiro ??= bloqueio;
  }
  return primeiro;
}

export { TEXTO_INTER_DESLIGADO };
