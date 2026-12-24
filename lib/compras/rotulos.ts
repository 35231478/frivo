/** Rótulos/cores da nota de compra (arquivo puro: servidor e tela). */
export const LABEL_STATUS_NOTA = { IMPORTADA: "Importada", CONCILIADA: "Conciliada", LANCADA: "Lançada" } as const;
export const COR_STATUS_NOTA: Record<keyof typeof LABEL_STATUS_NOTA, string> = {
  IMPORTADA: "bg-atencao-claro text-atencao-texto", CONCILIADA: "bg-primary-50 text-primary-700", LANCADA: "bg-success-50 text-success-700",
};
/**
 * As situações do filtro da lista de Notas de compra, por aba. NF-e: a que chegou e ainda não virou compra ("A informar"),
 * as três da nota de compra e a ligada direto a uma conta. NFS-e: as das notas recebidas. "Sem lançar" junta o que pede ação.
 */
const DA_NFE = { PENDENTES: "Sem lançar", A_INFORMAR: "A informar", ...LABEL_STATUS_NOTA, VINCULADA: "Vinculada" } as const;
const DA_NFSE = { PENDENTES: "Sem lançar", A_INFORMAR: "A informar", IMPORTADA: "Importada automaticamente", VINCULADA: "Vinculada" } as const;
export type SituacaoDaLista = keyof typeof DA_NFE;
export const situacoesDaLista = (tipo: "NFE" | "NFSE"): { value: string; label: string }[] =>
  Object.entries(tipo === "NFE" ? DA_NFE : DA_NFSE).map(([value, label]) => ({ value, label }));
export const ehSituacaoDaLista = (v: unknown, tipo: "NFE" | "NFSE"): v is SituacaoDaLista =>
  typeof v === "string" && Object.hasOwn(tipo === "NFE" ? DA_NFE : DA_NFSE, v);

/** Chave de acesso em blocos de 4 (como no DANFE) */
export const chaveEmBlocos = (c: string) => c.replace(/(\d{4})(?=\d)/g, "$1 ");

/** Origem da mercadoria (tabela da NF-e, campo orig do ICMS) */
export const ORIGEM_MERCADORIA: Record<string, string> = {
  "0": "Nacional",
  "1": "Estrangeira — importação direta",
  "2": "Estrangeira — adquirida no mercado interno",
  "3": "Nacional, conteúdo de importação acima de 40%",
  "4": "Nacional, processos produtivos básicos",
  "5": "Nacional, conteúdo de importação até 40%",
  "6": "Estrangeira — importação direta, sem similar nacional",
  "7": "Estrangeira — mercado interno, sem similar nacional",
  "8": "Nacional, conteúdo de importação acima de 70%",
};
export const rotuloOrigem = (o: string | null | undefined) => (o == null || o === "" ? null : `${o} · ${ORIGEM_MERCADORIA[o] ?? "?"}`);
/** NCM 8 dígitos como 8415.10.11 */
export const formatarNcm = (n: string | null | undefined) => (n && /^\d{8}$/.test(n) ? `${n.slice(0, 4)}.${n.slice(4, 6)}.${n.slice(6)}` : n ?? null);

/** A nota ligada à compra na lista de Compras, como no Conta Azul: "NF-e 75584-1"; a de serviço, "Série 5 / NFS-e 6622" */
export const etiquetaNota = (n: { numero: string; serie?: string | null; servico?: boolean }) =>
  n.servico ? `${n.serie ? `Série ${n.serie} / ` : ""}NFS-e ${n.numero}` : `NF-e ${n.numero}${n.serie ? `-${n.serie}` : ""}`;
