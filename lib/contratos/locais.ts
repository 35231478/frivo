/** Os locais do contrato que mudam no meio da vigência (regras puras: a rota e a aba dos planos usam as mesmas). */
import { CONTRATO_ENCERRA_PMOC, CONTRATO_PAUSA_PMOC } from "@/lib/pmoc";
import { somarDias } from "@/lib/pmoc-renovacao";

const ate = (nomes: string[], n: number) => (nomes.length <= n ? nomes.join(", ") : `${nomes.slice(0, n).join(", ")} e mais ${nomes.length - n}`);

/** A linha do Histórico: "Locais: saiu Loja 05; entrou Loja 13". `cada`: quantos nomes de cada lado antes do "e mais N" */
export function textoDosLocais(saiu: string[], entrou: string[], cada = 5): string {
  const partes = [
    saiu.length ? `${saiu.length === 1 ? "saiu" : "saíram"} ${ate(saiu, cada)}` : null,
    entrou.length ? `${entrou.length === 1 ? "entrou" : "entraram"} ${ate(entrou, cada)}` : null,
  ].filter(Boolean);
  return `Locais: ${partes.join("; ")}`;
}

/**
 * Os planos em dia de um local que não está mais no contrato: eles não param sozinhos e continuam gerando OS. O plano já
 * vencido não gera nada. Contrato sem local marcado cobre o cliente todo: nenhum plano fica de fora. Datas "AAAA-MM-DD".
 */
export function planosForaDoContrato<T extends { unidadeId: string | null; dataExpiracao: string }>(planos: readonly T[], locaisDoContrato: readonly string[], hoje: string): T[] {
  if (!locaisDoContrato.length) return [];
  return planos.filter((p) => p.unidadeId && !locaisDoContrato.includes(p.unidadeId) && p.dataExpiracao >= hoje);
}

/** O contrato, com o que a conferência dos locais usa */
export interface ContratoComLocais { id: string; clienteId: string; status: string; tipo?: string; locais: readonly string[] }
/** O plano ativo e em dia: rascunho ou publicado */
export interface PlanoDoLocal { id: string; nome: string; clienteId: string; unidadeId: string; contratoId: string | null }
export interface LocalFora { unidadeId: string; planos: { id: string; nome: string }[] }

/** Instalação e locação não têm plano de manutenção: o plano sem contrato não é delas */
const SEM_PLANO = ["INSTALACAO", "LOCACAO"];
/** Encerrado ou cancelado não cobre mais nada; o suspenso volta (o da planilha entra suspenso, até a revisão) */
export const contratoCobre = (status: string) => !(CONTRATO_ENCERRA_PMOC as readonly string[]).includes(status);
const pausado = (status: string) => (CONTRATO_PAUSA_PMOC as readonly string[]).includes(status);

/**
 * Os locais com plano fora do contrato, por contrato: a regra única da ficha, de Pendências e do aviso ao publicar.
 *  - o plano ligado a um contrato é conferido contra ele;
 *  - o plano sem contrato (o da planilha entra assim) é conferido contra o contrato do cliente. Só vira aviso quando
 *    o cliente tem um contrato de manutenção só: com dois, não dá para saber em qual o local falta;
 *  - contrato sem local marcado cobre o cliente todo e não avisa. O suspenso, com os planos parados, só com `comPausado`.
 * `planos`: só os ativos e em dia (o vencido não conta).
 */
export function locaisForaPorContrato(contratos: readonly ContratoComLocais[], planos: readonly PlanoDoLocal[], { comPausado = false } = {}): Map<string, LocalFora[]> {
  const vivos = contratos.filter((c) => contratoCobre(c.status));
  const porId = new Map(vivos.map((c) => [c.id, c])), porCliente = new Map<string, ContratoComLocais[]>();
  for (const c of vivos.filter((x) => !SEM_PLANO.includes(x.tipo ?? ""))) porCliente.set(c.clienteId, [...(porCliente.get(c.clienteId) ?? []), c]);
  const fora = new Map<string, Map<string, LocalFora>>();
  for (const p of planos) {
    const doCliente = porCliente.get(p.clienteId) ?? [];
    const c = p.contratoId ? porId.get(p.contratoId) : doCliente.length === 1 ? doCliente[0] : undefined;
    if (!c || c.clienteId !== p.clienteId || !c.locais.length || c.locais.includes(p.unidadeId) || (pausado(c.status) && !comPausado)) continue;
    const locais = fora.get(c.id) ?? new Map<string, LocalFora>();
    const local = locais.get(p.unidadeId) ?? { unidadeId: p.unidadeId, planos: [] };
    local.planos.push({ id: p.id, nome: p.nome });
    fora.set(c.id, locais.set(p.unidadeId, local));
  }
  return new Map([...fora].map(([id, locais]) => [id, [...locais.values()]]));
}

/** Um contrato e os locais que faltam nele, para a tela (servidor e navegador) */
export interface ContratoComLocaisFora { contratoId: string; numero: string; cliente: string; locais: { id: string; nome: string }[] }
/** Os avisos de vários planos publicados juntos: um por contrato, com todos os locais dele */
export function juntarLocaisFora(avisos: readonly ContratoComLocaisFora[]): ContratoComLocaisFora[] {
  const r = new Map<string, ContratoComLocaisFora>();
  for (const a of avisos) {
    const j = r.get(a.contratoId);
    r.set(a.contratoId, j ? { ...j, locais: [...j.locais, ...a.locais.filter((l) => !j.locais.some((x) => x.id === l.id))] } : a);
  }
  return [...r.values()];
}
/** "3 locais com plano fora do contrato" */
export const fraseLocaisFora = (n: number) => `${n === 1 ? "1 local" : `${n} locais`} com plano fora do contrato`;
export const DICA_LOCAIS_FORA = "O plano está ativo, mas o contrato não cobre o local. Incluir coloca o local no contrato e registra no Histórico. O valor e as cobranças não mudam.";

/** Quantos dias antes a ficha do contrato avisa que o plano termina primeiro: os mesmos 60 do aviso de renovação */
export const DIAS_AVISO_PLANO = 60;
/**
 * O contrato segue em vigor e a manutenção parou, ou para nos próximos 60 dias: os locais em que o último plano venceu,
 * ou vence antes do contrato (o contrato renovado sem renovar os planos). `desde` = o primeiro vencimento, passado ou
 * futuro; o que já parou vem antes. null = nada a avisar. Datas "AAAA-MM-DD".
 */
export function visitasParadas(
  planos: readonly { unidadeId: string | null; dataExpiracao: string }[], c: { status: string; dataFim: string | null; locais: readonly string[] }, hoje: string,
): { locais: number; desde: string } | null {
  if (c.status !== "ATIVO" || (c.dataFim && c.dataFim < hoje)) return null;
  const ultimo = new Map<string, string>();
  for (const p of planos) {
    if (!p.unidadeId || (c.locais.length && !c.locais.includes(p.unidadeId))) continue;
    if (p.dataExpiracao > (ultimo.get(p.unidadeId) ?? "")) ultimo.set(p.unidadeId, p.dataExpiracao);
  }
  const fins = [...ultimo.values()].sort(), limite = somarDias(hoje, DIAS_AVISO_PLANO);
  const vencidos = fins.filter((d) => d < hoje);
  const avisar = vencidos.length ? vencidos : fins.filter((d) => d <= limite && (!c.dataFim || d < c.dataFim));
  return avisar.length ? { locais: avisar.length, desde: avisar[0] } : null;
}
