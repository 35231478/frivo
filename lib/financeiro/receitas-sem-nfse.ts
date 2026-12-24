/**
 * COBRANÇA C5 — receita de serviço sem NFS-e (o puro). A regra soma os quadros "Em aberto" e "Com falha" da Central de
 * notas (lib/nfse/central-server): fatura (medição) com o pedido do cliente recebido (PC_RECEBIDO) e ainda sem nota — sem
 * NF registrada à mão, sem NF ligada e sem NFS-e viva (lib/nfse/nota › whereMedicaoSemNota). A que teve a
 * nota recusada continua sem nota: conta aqui e no sino, e na central aparece só em "Com falha".
 */
import { FILTRO_SEM_NOTA } from "@/lib/nfse/nota";
import { hrefMedicao } from "@/lib/nfse/central";

export const ROTULO_PENDENCIA_SEM_NFSE = "Receita de serviço sem NFS-e";
/** A lista de faturas sem nota (todo o período) */
export const URL_RECEITAS_SEM_NFSE = `/financeiro/medicoes?status=PC_RECEBIDO&nota=${FILTRO_SEM_NOTA}&periodo=todos`;

/** Uma fatura só abre ela; várias, a lista filtrada */
export const hrefReceitasSemNfse = (n: number, medicaoId: string | null | undefined) =>
  n === 1 && medicaoId ? hrefMedicao(medicaoId) : URL_RECEITAS_SEM_NFSE;
