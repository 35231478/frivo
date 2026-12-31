/**
 * Reforma tributária (IBS e CBS na NFS-e) — a classificação tributária do SERVIÇO, com o padrão da empresa.
 *
 * A DPS do Padrão Nacional leva, no grupo IBSCBS, o CST e o cClassTrib (valores/trib) e o indicador da
 * operação cIndOp (NT 009 v1.02, Anexo VI). Regras da NT que o Frivo confere antes de enviar:
 *  - E0958: o cClassTrib precisa ser válido para a NFS-e (a tabela oficial, lib/nfse/tabelas-ibscbs);
 *  - E0959: os 3 primeiros dígitos do cClassTrib são o CST (por isso o Frivo guarda só o cClassTrib);
 *  - E0901: o cIndOp precisa ser um dos aceitos na NFS-e (Anexo VII).
 * Quem calcula alíquotas e valores é a Sefin (calculadora do IBS/CBS): o emissor só classifica.
 *
 * Serviço sem classificação própria usa a da empresa (Dados fiscais › Classificação do IBS/CBS): ajustar
 * serviço por serviço só quando o serviço for diferente.
 */
import type { NbsNaNota } from "@/lib/nfse/nbs";
import { CCLASSTRIB_NFSE, CSTS_IBSCBS, INDICADORES_OPERACAO } from "@/lib/nfse/tabelas-ibscbs";

const POR_CODIGO = new Map(CCLASSTRIB_NFSE.map((c) => [c.codigo, c]));
const IND_OP = new Map(INDICADORES_OPERACAO.map((i) => [i.codigo, i]));
const NOME_CST = new Map<string, string>(CSTS_IBSCBS.map((c) => [c.cst, c.nome]));
const COM_GRUPO = new Set<string>(CSTS_IBSCBS.filter((c) => c.grupoIbsCbs).map((c) => c.cst));

export const ehClassTribNfse = (v: unknown): v is string => typeof v === "string" && POR_CODIGO.has(v);
export const ehIndOpNfse = (v: unknown): v is string => typeof v === "string" && IND_OP.has(v);
/** O CST de um cClassTrib (os 3 primeiros dígitos, regra E0959) */
export const cstDe = (classTrib: string | null | undefined) => (classTrib && classTrib.length === 6 ? classTrib.slice(0, 3) : null);
/**
 * O CST tem tributação a declarar (ind_gIBSCBS, NT 009 item 2.16)? Com ela, o cIndOp é obrigatório (E0860); sem ela
 * (isenção, imunidade, documento específico…), a DPS não leva o cIndOp (E0859).
 */
export const cstComTributacao = (cst: string | null | undefined) => !!cst && COM_GRUPO.has(cst);
export const nomeCst = (cst: string | null | undefined) => (cst ? NOME_CST.get(cst) ?? null : null);
export const classTribNfse = (codigo: string | null | undefined) => (codigo ? POR_CODIGO.get(codigo) ?? null : null);
export const indicadorOperacao = (codigo: string | null | undefined) => (codigo ? IND_OP.get(codigo) ?? null : null);

/** Rótulos curtos para a tela (o texto completo vai na dica/título da opção) */
export const rotuloCst = (cst: string) => `${cst} – ${nomeCst(cst) ?? ""}`.trim();
export const rotuloClassTrib = (codigo: string) => {
  const c = POR_CODIGO.get(codigo);
  return c ? `${codigo} – ${c.nome}` : codigo;
};
export const rotuloIndOp = (codigo: string) => {
  const i = IND_OP.get(codigo);
  return i ? `${codigo} – ${i.tipo} (local: ${i.local})` : codigo;
};

/** Os cClassTrib de um CST (para o segundo seletor) */
export const classTribsDoCst = (cst: string | null | undefined) => (cst ? CCLASSTRIB_NFSE.filter((c) => c.cst === cst) : []);

export interface ClassificacaoIbsCbs {
  cst: string; classTrib: string;
  /** O cIndOp que vai na nota: null quando o CST não tem tributação a declarar (E0859) ou quando falta */
  indOp: string | null;
  /** O CST tem tributação a declarar: o cIndOp é obrigatório (E0860) */
  comTributacao: boolean;
  /** de onde veio: o cadastro do serviço ou o padrão da empresa */
  origem: "servico" | "empresa";
  /** A NBS que acompanha o grupo na nota (regra E0322). Ausente = envio da NBS desligado: a nota sai como antes */
  nbs?: NbsNaNota;
}

/**
 * A classificação que vale para o serviço: a dele; sem ela, a da empresa. O cIndOp segue a mesma regra,
 * campo a campo (um serviço pode ter só o cIndOp próprio). Sem classificação nenhuma = null (a nota
 * sai sem o grupo IBS/CBS, como hoje). Código que não está na tabela oficial vigente é ignorado. CST sem tributação a
 * declarar não leva cIndOp (E0859), mesmo que o serviço ou a empresa tenham um.
 */
export function classificacaoDoServico(
  servico: { ibscbsClassTrib?: string | null; ibscbsIndOp?: string | null } | null | undefined,
  empresa: { ibscbsClassTribPadrao?: string | null; ibscbsIndOpPadrao?: string | null } | null | undefined,
): ClassificacaoIbsCbs | null {
  const doServico = ehClassTribNfse(servico?.ibscbsClassTrib) ? servico!.ibscbsClassTrib! : null;
  const classTrib = doServico ?? (ehClassTribNfse(empresa?.ibscbsClassTribPadrao) ? empresa!.ibscbsClassTribPadrao! : null);
  if (!classTrib) return null;
  const cst = cstDe(classTrib)!;
  const comTributacao = cstComTributacao(cst);
  const indOp = !comTributacao ? null
    : ehIndOpNfse(servico?.ibscbsIndOp) ? servico!.ibscbsIndOp! : ehIndOpNfse(empresa?.ibscbsIndOpPadrao) ? empresa!.ibscbsIndOpPadrao! : null;
  return { cst, classTrib, indOp, comTributacao, origem: doServico ? "servico" : "empresa" };
}

/** O que falta para a classificação ir na nota (vazio = pronta): CST com tributação a declarar sem o cIndOp (E0860) */
export function pendenciasClassificacao(c: ClassificacaoIbsCbs | null): string[] {
  return c && c.comTributacao && !c.indOp ? ["o indicador da operação do IBS/CBS (cIndOp)"] : [];
}
