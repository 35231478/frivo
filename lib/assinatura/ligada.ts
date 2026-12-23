/**
 * Quando a assinatura do Frivo vale para uma empresa (regra pura, sem banco).
 *
 * Decisão do Edione (22/12): sem a chave do Asaas (modo desligado, produção), a cobrança não existe para ninguém: a empresa
 * não vê "Plano e faturamento" (menu, página e rotas), não tem faixa, limite de plano nem trava. Só o dono do Frivo vê o
 * painel. Com a chave, quem já usa o Frivo (sem linha em assinaturas_frivo) continua com uso livre até o dono ligar a
 * cobrança daquela empresa no painel ("Ligar cobrança" ou "Dar teste grátis"). Isenta também não vê a assinatura.
 */
import { modoAsaas } from "@/lib/assinatura/asaas";

/** A cobrança do Frivo está ligada (há a chave do Asaas, ou a simulação fora da produção)? */
export const cobrancaLigada = (env: NodeJS.ProcessEnv = process.env) => modoAsaas(env) !== "desligado";

/** A empresa vê "Plano e faturamento"? `situacao` = a da linha em assinaturas_frivo (null = sem linha). */
export function assinaturaAparece(situacao: string | null | undefined, env: NodeJS.ProcessEnv = process.env): boolean {
  return cobrancaLigada(env) && !!situacao && situacao !== "ISENTA";
}

export const MSG_ASSINATURA_NAO_LIBERADA = "A assinatura do Frivo não está liberada para esta empresa.";
