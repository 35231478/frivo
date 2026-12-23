import { NextResponse } from "next/server";
import { contextoDaSessao } from "@/lib/ia/contexto-server";
import { iaLigada, MODULO_IA } from "@/lib/ia/ferramentas";
import { MSG_MODULO_DESLIGADO } from "@/lib/modulos/catalogo";
import { registrarLeitura, suaSemana } from "@/lib/ia/semana-server";

/**
 * Frivo IA, Fase 6: SUA SEMANA (Painel e página do Frivo IA). Só consulta e regra, sem o modelo: os cartões com o
 * número real, a lista e a ação preparada (assinada; grava só pelo Confirmar de app/api/ia/acoes). Empresa, pessoa e
 * permissões da sessão; módulo Frivo IA desligado: 403. A leitura entra em ia_uso (origem "sua_semana", 1x por hora).
 */
export const maxDuration = 30;

export async function GET() {
  const ctx = await contextoDaSessao();
  if (!ctx) return NextResponse.json({ erro: "Acesso não autorizado. Entre de novo." }, { status: 401 });
  if (!iaLigada(ctx)) return NextResponse.json({ erro: MSG_MODULO_DESLIGADO(MODULO_IA), modulo: MODULO_IA }, { status: 403 });
  const inicio = Date.now();
  const cartoes = await suaSemana(ctx);
  await registrarLeitura(ctx, cartoes, Date.now() - inicio).catch((e) => console.error("[frivo-ia] registro de Sua semana falhou:", e));
  return NextResponse.json({ cartoes }, { headers: { "Cache-Control": "no-store" } });
}
