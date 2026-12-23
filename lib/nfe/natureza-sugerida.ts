import { indicadorIe, type DestinatarioNfe } from "@/lib/nfe/nota-nfe";

export type PerfilNfe = "ORGAO_PUBLICO" | "CONTRIBUINTE" | "NAO_CONTRIBUINTE";
type Destinatario = Pick<DestinatarioNfe, "inscricaoEstadual" | "indicadorInscricaoEstadual" | "orgaoPublico">;
type Natureza = { id: string; tipo: string; destinatario: string | null };

export const perfilDoDestinatario = (d: Destinatario): PerfilNfe => (d.orgaoPublico ? "ORGAO_PUBLICO" : indicadorIe(d) === 1 ? "CONTRIBUINTE" : "NAO_CONTRIBUINTE");

/** A natureza que combina com o cliente: órgão público, não contribuinte ou contribuinte (a primeira venda ativa, se não houver) */
export function naturezaDoPerfil<N extends Natureza>(naturezas: N[], perfil: PerfilNfe): N | null {
  return naturezas.find((n) => n.tipo === "VENDA" && n.destinatario === perfil) ?? naturezas.find((n) => n.tipo === "VENDA") ?? naturezas[0] ?? null;
}
export const naturezaSugerida = <N extends Natureza>(naturezas: N[], d: Destinatario) => naturezaDoPerfil(naturezas, perfilDoDestinatario(d));
