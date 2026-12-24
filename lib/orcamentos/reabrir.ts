/**
 * Reabrir orçamento vencido (como a venda do Conta Azul): volta para Rascunho JÁ com a validade nova, para o
 * reenvio não esbarrar em "validade vencida". Regra pura, usada pela rota de validade e pela tela.
 */
import type { EtapaCiclo } from "@/lib/orcamentos/ciclo";

/** Vencido pede validade nova ao reabrir; os outros reabrem só com a confirmação */
export const pedeValidadeAoReabrir = (etapa: EtapaCiclo | string) => etapa === "EXPIRADO";

/** Rascunho já se edita: o Reabrir não aparece (antes ficava desligado no topo) */
export const mostraReabrir = (etapa: EtapaCiclo | string) => etapa !== "RASCUNHO";

/** O que já foi ao cliente e ainda não foi aprovado: edita-se direto (como no Conta Azul) e o Salvar devolve a Rascunho */
export const EDITA_REABRINDO = ["ENVIADO", "VISUALIZADO", "EXPIRADO", "RECUSADO"] as const;
export const editaReabrindo = (etapa: EtapaCiclo | string) => (EDITA_REABRINDO as readonly string[]).includes(etapa);
/** O mesmo pelo status gravado (visualizado e vencido são ENVIADO; recusado é REPROVADO) */
export const statusReabreAoSalvar = (status: string) => status === "ENVIADO" || status === "REPROVADO";
export const AVISO_EDITA_REABRINDO = "Ao salvar, volta para Rascunho. O link do cliente só aceita resposta depois do novo envio.";

const DIA = /^\d{4}-\d{2}-\d{2}$/;

/** Por que a validade não pode ser gravada (null = pode). `hoje` = dia civil de Brasília "AAAA-MM-DD". */
export function validarNovaValidade(status: string, validadeEm: unknown, hoje: string): { status: number; mensagem: string } | null {
  if (status !== "RASCUNHO") return { status: 409, mensagem: "Só o rascunho muda a validade por aqui: use Reabrir." };
  if (typeof validadeEm !== "string" || !DIA.test(validadeEm) || Number.isNaN(Date.parse(`${validadeEm}T00:00:00Z`)))
    return { status: 400, mensagem: "Informe a nova validade." };
  if (validadeEm < hoje) return { status: 400, mensagem: "A nova validade não pode ser antes de hoje. Informe hoje ou um dia depois." };
  return null;
}
