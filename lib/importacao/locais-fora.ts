/**
 * Importar contratos e planos PMOC: o local com plano ativo que o contrato não cobre aparece na prévia (a mesma conferência
 * da ficha e de Pendências, lib/contratos/locais). Só avisa: a linha entra como está, e nada é incluído sozinho. Puro.
 * Contrato sem local marcado cobre o cliente todo e não avisa.
 */
import type { LinhaAnalisada } from "@/lib/importacao/motor";
import { hojeISO } from "@/lib/pmoc";

/** Os locais do cliente com plano ativo e sem contrato que os cubra */
export type LocaisComPlano = { id: string; nome: string }[];
/** Os contratos do cliente e os locais que eles cobrem */
export interface CoberturaDoCliente { numeros: string[]; locais: string[] }

const juntar = (nomes: string[]) => {
  const l = nomes.length > 5 ? [...nomes.slice(0, 5), `mais ${nomes.length - 5}`] : nomes;
  return l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} e ${l[l.length - 1]}`;
};

/** Planilha de contratos: os planos que já estão no Frivo contra os locais das linhas do cliente (a primeira linha avisa) */
export function planosForaDosContratos(linhas: LinhaAnalisada[], comPlano: Map<string, string> | undefined, hoje = hojeISO()): Map<number, string> {
  const r = new Map<number, string>(), doCliente = new Map<string, LinhaAnalisada[]>();
  for (const l of linhas) {
    const d = l.dados as { clienteId?: string; situacao?: string; tipo?: string; dataFim?: string } | undefined;
    if (!d?.clienteId || d.situacao !== "ATIVO" || (d.dataFim && d.dataFim < hoje) || !comPlano?.has(d.clienteId)) continue;
    if (d.tipo === "INSTALACAO" || d.tipo === "LOCACAO") continue;
    doCliente.set(d.clienteId, [...(doCliente.get(d.clienteId) ?? []), l]);
  }
  for (const [clienteId, ls] of doCliente) {
    const cobertos = ls.map((l) => (l.dados!.unidadeIds as string[] | undefined) ?? []);
    if (cobertos.some((x) => !x.length)) continue;
    const fora = (JSON.parse(comPlano!.get(clienteId)!) as LocaisComPlano).filter((x) => !cobertos.flat().includes(x.id)).map((x) => x.nome);
    if (!fora.length) continue;
    const vazia = !ls[0].valores.unidades?.trim();
    r.set(ls[0].linha, `${fora.length === 1 ? "1 local" : `${fora.length} locais`} com plano fora do contrato: ${juntar(fora)}. ${vazia ? "A coluna unidades vazia cobre só o Principal." : "Confira a coluna unidades."}`);
  }
  return r;
}

/** Planilha de PMOC: o local de cada linha contra os contratos do cliente */
export function planosForaDoContratoDoCliente(linhas: LinhaAnalisada[], contratos: Map<string, string> | undefined, hoje = hojeISO()): Map<number, string> {
  const r = new Map<number, string>();
  for (const l of linhas) {
    const d = l.dados as { clienteId?: string; unidadeId?: string; dataExpiracao?: string } | undefined;
    const lido = d?.clienteId ? contratos?.get(d.clienteId) : undefined;
    if (!lido || !d?.unidadeId || (d.dataExpiracao && d.dataExpiracao < hoje)) continue;
    const c = JSON.parse(lido) as CoberturaDoCliente;
    if (!c.locais.includes(d.unidadeId)) r.set(l.linha, `Local fora ${c.numeros.length === 1 ? "do contrato" : "dos contratos"} ${juntar(c.numeros)}. Depois de importar, inclua o local no contrato.`);
  }
  return r;
}
