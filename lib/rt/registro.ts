/**
 * Responsáveis técnicos da empresa: o registro profissional (conselho + número) e o rótulo. Puro: a lista em
 * Configurações › Dados da empresa, os seletores (orçamento, contrato, PMOC, ART) e os documentos.
 *
 * O registro mora na coluna `crea` do colaborador, com o conselho na frente ("CREA SP-506", "CFT 123"). O antigo, só
 * com o número ("5012345-D/SP"), continua valendo como CREA: nada gravado precisa mudar.
 */

import { z } from "zod";
import { UFS } from "@/lib/admissao/admissao";

/** Remover da lista o principal: o servidor recusa (a empresa não fica sem o responsável dos documentos novos) */
export const MSG_RT_PRINCIPAL_SAIR = "Este é o responsável técnico principal. Marque outro como principal antes de removê-lo da lista.";

/** Os conselhos que a lista oferece (o primeiro é o de quem não escolheu) */
export const CONSELHOS = ["CREA", "CFT", "CRT", "CAU"] as const;
export type Conselho = (typeof CONSELHOS)[number];
export const CONSELHO_PADRAO: Conselho = "CREA";

const RE_CONSELHO = new RegExp(`^(${CONSELHOS.join("|")})(?=$|[\\s\\-:/])`, "i");
const limpo = (v: string | null | undefined) => (v ?? "").trim() || null;

/** "CREA SP-506" → { CREA, "SP-506" }; "CREA-GO 123" → { CREA, "-GO 123" }; "5012345-D/SP" → { null, "5012345-D/SP" } */
export function separarRegistro(crea: string | null | undefined): { conselho: Conselho | null; numero: string } {
  const c = limpo(crea);
  if (!c) return { conselho: null, numero: "" };
  const m = c.match(RE_CONSELHO);
  if (!m) return { conselho: null, numero: c };
  return { conselho: m[1].toUpperCase() as Conselho, numero: c.slice(m[1].length).replace(/^[\s:]+/, "") };
}

/** O que grava na coluna `crea`: o conselho e o número ("CREA SP-506"; o número que começa com hífen cola: "CREA-GO 123") */
export function comporRegistro(conselho: string | null | undefined, numero: string | null | undefined): string | null {
  const n = (numero ?? "").trim();
  if (!n) return null;
  // Quem digitou o conselho também no número não fica com ele repetido
  if (RE_CONSELHO.test(n)) return n;
  const c = (conselho ?? "").trim().toUpperCase() || CONSELHO_PADRAO;
  return n.startsWith("-") ? `${c}${n}` : `${c} ${n}`;
}

/** O registro como sai no documento: "SP-506" → "CREA SP-506"; "CREA-GO 123", "CFT 123", "CAU A123" ficam como estão */
export function registroRt(crea: string | null | undefined): string | null {
  const c = limpo(crea);
  if (!c) return null;
  return RE_CONSELHO.test(c) ? c : `${CONSELHO_PADRAO} ${c}`;
}

/** Um responsável técnico da lista da empresa (Configurações › Dados da empresa e os seletores dos documentos) */
export interface ResponsavelTecnicoItem {
  id: string; nome: string; crea: string | null; formacao: string | null; ativo: boolean; principal: boolean;
  /** Só a lista de Configurações traz estes (os seletores dos documentos não precisam) */
  email?: string | null; rnp?: string | null; registroUf?: string | null;
}

/** RNP: o Registro Nacional Profissional do Confea tem 10 dígitos; guarda só os dígitos */
export const RNP_DIGITOS = 10;
export const limparRnp = (v: string | null | undefined) => (v ?? "").replace(/\D/g, "").slice(0, RNP_DIGITOS);

/** O que a rota aceita (vazio = apagar): o RNP com 10 dígitos e a UF entre as 27 */
export const MSG_RNP = `O RNP tem ${RNP_DIGITOS} dígitos.`;
export const MSG_UF_REGISTRO = "Escolha a UF do registro.";
export const rnpSchema = z.string().trim().transform((v) => v.replace(/\D/g, ""))
  .refine((v) => v === "" || v.length === RNP_DIGITOS, MSG_RNP).optional();
export const registroUfSchema = z.string().trim().transform((v) => v.toUpperCase())
  .refine((v) => v === "" || (UFS as readonly string[]).includes(v), MSG_UF_REGISTRO).optional();

/** O que identifica o registro do responsável técnico: o conselho e o número, a UF do registro e o RNP */
export interface RegistroDoRt { crea?: string | null; registroUf?: string | null; rnp?: string | null }

/**
 * O registro como sai nos documentos (orçamento, contrato, PMOC, ART): "CREA SP-506 · UF SP · RNP 2612345678".
 * O que não tem, não aparece; sem nada, null. É a regra única: nenhum documento monta o registro por conta própria.
 * `ufUmaVez` (orçamento e proposta): o número que já traz a mesma UF não a repete, "CREA 12345/D-GO · RNP 2612345678".
 */
export function registroCompletoRt(t: RegistroDoRt, { ufUmaVez = false }: { ufUmaVez?: boolean } = {}): string | null {
  const ufDoRegistro = limpo(t.registroUf)?.toUpperCase();
  const jaTraz = ufUmaVez && !!ufDoRegistro && (limpo(t.crea)?.toUpperCase().split(/[^A-Z]+/) ?? []).includes(ufDoRegistro);
  const uf = jaTraz ? null : ufDoRegistro;
  const rnp = limpo(t.rnp);
  const partes = [registroRt(t.crea), uf && `UF ${uf}`, rnp && `RNP ${rnp}`].filter((x): x is string => !!x);
  return partes.length ? partes.join(" · ") : null;
}

/** A linha de baixo da lista: "CREA SP-506 · UF SP · RNP 2612345678 · paula@exemplo.com" (o que não tem, não aparece) */
export function detalhesRt(t: RegistroDoRt & { email?: string | null }): string | null {
  const partes = [registroCompletoRt(t), limpo(t.email)].filter((x): x is string => !!x);
  return partes.length ? partes.join(" · ") : null;
}

export interface RtRotulo extends RegistroDoRt { nome: string; formacao?: string | null; ativo?: boolean }

/** Nome e formação: "Paula Rezende, Engenheira mecânica" (sem formação, só o nome) */
export function nomeComFormacao(t: { nome: string; formacao?: string | null }): string {
  const f = limpo(t.formacao);
  return f ? `${t.nome}, ${f}` : t.nome;
}

/**
 * O rótulo do responsável técnico num seletor: "Paula Rezende, Engenheira mecânica — CREA SP-506 (inativo)".
 * Com a UF e o RNP (os documentos os passam), eles vêm junto: "… — CREA SP-506 · UF SP · RNP 2612345678".
 */
export function rotuloRt(t: RtRotulo): string {
  const r = registroCompletoRt(t);
  return `${nomeComFormacao(t)}${r ? ` — ${r}` : ""}${t.ativo === false ? " (inativo)" : ""}`;
}

/** A ordem da lista: o principal primeiro, depois por nome */
export function ordenarRts<T extends { nome: string; principal?: boolean }>(l: readonly T[]): T[] {
  return [...l].sort((a, b) => Number(!!b.principal) - Number(!!a.principal) || a.nome.localeCompare(b.nome, "pt-BR"));
}

/** O id que um documento NOVO já traz: o principal da empresa, se ainda está na lista; senão nenhum */
export function rtPadrao(l: readonly { id: string; principal?: boolean; ativo?: boolean }[]): string | null {
  return l.find((t) => t.principal && t.ativo !== false)?.id ?? null;
}
