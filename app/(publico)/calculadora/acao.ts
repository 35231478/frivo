"use server";

import { headers } from "next/headers";
import { criarLeadDoSite } from "@/lib/leads/criar-lead-site";
import { apagarTentativas, conferirBloqueio, ipDaRequisicao, registrarTentativa } from "@/lib/acesso/limite";

/** O que a página recebe: o código do pedido, sem os ids internos (orçamento, cliente, empresa) */
export type ResultadoCalculadora = { ok: true; codigo: string } | { ok: false; erro: string; campo?: string };

/**
 * Server action da calculadora pública (first-party): cria o lead DIRETO pela função compartilhada,
 * sem token (mesma origem). Nunca perde o lead em silêncio — devolve `{ ok:false, erro }` com
 * mensagem clara, ou `{ ok:true, codigo }`.
 *
 * SEG-08: cada pedido cria cliente, orçamento e e-mail, então há limite por IP e por e-mail (LIMITES.LEAD_CALCULADORA,
 * lib/acesso/limite). O pedido conta ANTES de criar (pedidos em paralelo não furam o limite) e o que não criou nada
 * (dados inválidos) é devolvido.
 */
export async function enviarLead(dados: unknown): Promise<ResultadoCalculadora> {
  try {
    const alvos = { ip: ipDaRequisicao(await headers()), email: emailDe(dados) };
    const bloqueio = await conferirBloqueio("LEAD_CALCULADORA", alvos);
    if (bloqueio.bloqueado) {
      return { ok: false, erro: `Recebemos vários pedidos em pouco tempo. Tente de novo em ${bloqueio.minutos} min ou chame no WhatsApp.` };
    }
    const contados = await registrarTentativa("LEAD_CALCULADORA", alvos);
    const r = await criarLeadDoSite(dados, "Calculadora de BTU do app Frivo");
    if (!r.ok) {
      await apagarTentativas(contados);
      return { ok: false, erro: r.erro, ...(r.campo ? { campo: r.campo } : {}) };
    }
    return { ok: true, codigo: r.codigo };
  } catch (e) {
    console.error("[calculadora] Erro ao criar o lead:", e);
    return { ok: false, erro: "Não foi possível enviar agora. Tente de novo em instantes." };
  }
}

function emailDe(dados: unknown): string | null {
  const e = dados && typeof dados === "object" ? (dados as { email?: unknown }).email : null;
  return typeof e === "string" && e.trim() ? e.trim().toLowerCase() : null;
}
