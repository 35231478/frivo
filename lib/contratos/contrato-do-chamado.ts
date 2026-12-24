/**
 * O CONTRATO DO ATENDIMENTO (rodada 2 do portal): a mesma regra no aceite do chamado (gaveta de Solicitações), na
 * tela Nova OS e no prazo que o cliente vê ao abrir o chamado. Regra pura (servidor e navegador).
 *
 *  - VIGENTE: status Ativo ou Em renovação, já começou e não terminou (sem data de fim = sem fim).
 *  - Cobre o local: o contrato lista o local entre os cobertos, ou não lista nenhum (vale para o cliente inteiro).
 *  - Um único contrato vigente que cobre o local (ou, sem local, um único do cliente): vem PREENCHIDO e TRAVADO.
 *  - Mais de um: o campo abre para escolher, já com o SUGERIDO — o que cita o local (o mais específico), quando é um só.
 *  - Nenhum: "Sem contrato".
 */

export const STATUS_VIGENTES = ["ATIVO", "EM_RENOVACAO"] as const;

export interface ContratoDoCliente {
  id: string;
  numero: string;
  /** O apelido do contrato, quando tem */
  nome?: string | null;
  status: string;
  /** "AAAA-MM-DD" */
  inicio: string;
  /** "AAAA-MM-DD" (null = sem fim) */
  fim: string | null;
  /** Os locais cobertos (vazio = o cliente inteiro) */
  unidadeIds: string[];
}

export type ModoContrato = "travado" | "escolher" | "sem-contrato";

export interface ContratoDoAtendimento {
  modo: ModoContrato;
  /** O contrato que entra no campo (travado: o único; escolher: o sugerido, se houver; sem contrato: null) */
  contratoId: string | null;
  /** As opções do campo (as vigentes que cobrem o local, ou todas as vigentes do cliente se nenhuma cobre) */
  opcoes: ContratoDoCliente[];
}

export const vigente = (c: Pick<ContratoDoCliente, "status" | "inicio" | "fim">, hoje: string) =>
  (STATUS_VIGENTES as readonly string[]).includes(c.status) && c.inicio <= hoje && (!c.fim || c.fim >= hoje);

export const cobreLocal = (c: Pick<ContratoDoCliente, "unidadeIds">, unidadeId: string | null | undefined) =>
  !unidadeId || c.unidadeIds.length === 0 || c.unidadeIds.includes(unidadeId);

export function contratoDoAtendimento(contratos: readonly ContratoDoCliente[], unidadeId: string | null | undefined, hoje: string): ContratoDoAtendimento {
  const vigentes = contratos.filter((c) => vigente(c, hoje));
  if (!vigentes.length) return { modo: "sem-contrato", contratoId: null, opcoes: [] };
  const cobrem = vigentes.filter((c) => cobreLocal(c, unidadeId));
  if (cobrem.length === 1) return { modo: "travado", contratoId: cobrem[0].id, opcoes: cobrem };
  // Nenhum cobre o local: quem decide é o escritório (as vigentes do cliente, sem sugestão)
  if (!cobrem.length) return { modo: "escolher", contratoId: null, opcoes: vigentes };
  const citamLocal = unidadeId ? cobrem.filter((c) => c.unidadeIds.includes(unidadeId)) : [];
  return { modo: "escolher", contratoId: citamLocal.length === 1 ? citamLocal[0].id : null, opcoes: cobrem };
}

/** O rótulo do contrato no campo: "CT-0012" (+ o status quando não é Ativo) */
export const rotuloContrato = (c: Pick<ContratoDoCliente, "numero" | "nome" | "status">) => `${numeroENome(c)}${c.status === "EM_RENOVACAO" ? " (em renovação)" : ""}`;
/** "CT-40 · Lojas do centro" (sem nome, só o número) */
export const numeroENome = (c: { numero: string; nome?: string | null }) => (c.nome ? `${c.numero} · ${c.nome}` : c.numero);

/** A regra como a tela recebe (GET /api/contratos/atendimento e o aceite na gaveta): o número já vem como rótulo */
export interface RegraContratoTela {
  modo: ModoContrato;
  contratoId: string | null;
  opcoes: { id: string; numero: string }[];
}

const MODOS: readonly ModoContrato[] = ["travado", "escolher", "sem-contrato"];
/** Confere a resposta antes de usar: sem ela (erro, rota antiga), a tela segue com a lista de contratos de antes */
export function ehRegraContrato(d: unknown): d is RegraContratoTela {
  const r = d as RegraContratoTela | null;
  return !!r && typeof r === "object" && !Array.isArray(r) && MODOS.includes(r.modo) && Array.isArray(r.opcoes)
    && r.opcoes.every((o) => o && typeof o.id === "string" && typeof o.numero === "string")
    && (r.contratoId === null || typeof r.contratoId === "string");
}
