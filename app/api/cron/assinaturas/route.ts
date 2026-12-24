import { NextRequest, NextResponse } from "next/server";
import { segredoDoCronConfere } from "@/lib/cron/segredo";
import { conferirAssinaturas } from "@/lib/assinatura/servidor";
import { avisarFimDoTeste } from "@/lib/assinatura/avisos-teste";
import { avisarFimDoDesconto } from "@/lib/assinatura/fim-do-desconto";
import { reajustesDoDia } from "@/lib/assinatura/reajuste-servidor";
import { conferirNotas } from "@/lib/assinatura/nota-servidor";
import { mensagemDoErro, responderRotina } from "@/lib/rotinas/servidor";

/**
 * Rotina diária da assinatura do Frivo (vercel.json): a conferência das faturas no Asaas, que corrige o que um aviso
 * perdido deixou para trás (só com a chave do Asaas), a conferência das notas fiscais da mensalidade, os avisos do fim do
 * teste grátis por e-mail e o fim do desconto dos cupons (aviso 7 dias antes e o valor do Asaas de volta ao preço cheio) e os reajustes marcados pelo dono (aviso 30 dias
 * antes, valor novo no Asaas 7 dias antes). Autoriza só por Authorization: Bearer
 * <CRON_SECRET>. Liberada no middleware (rota de cron). Passa pelo registro das rotinas (lib/rotinas): trava contra duas
 * rodadas juntas e a rodada gravada para /admin/rotinas.
 */
export const maxDuration = 300;

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!segredoDoCronConfere(req.headers.get("authorization"), secret)) {
    return NextResponse.json({ erro: "Não autorizado" }, { status: 401 });
  }
  // A conferência das faturas no Asaas (só com a chave) e os avisos do fim do teste por e-mail (7, 3 e 1 dia). Cada passo
  // roda mesmo que o anterior falhe: um erro na conferência não segura o aviso do fim do teste, que tem dia certo
  return responderRotina("assinaturas", async () => {
    const erros: string[] = [];
    const passo = async <T extends object>(nome: string, fn: () => Promise<T>): Promise<Partial<T>> => {
      try { return await fn(); } catch (e) { console.error(`[assinaturas] ${nome}`, mensagemDoErro(e)); erros.push(`${nome}: ${mensagemDoErro(e)}`); return {}; }
    };
    const conferidas = await passo("faturas", () => conferirAssinaturas());
    // Asaas fora do ar: as notas ficam para amanhã, e os avisos por e-mail saem no dia certo
    const notas = conferidas.foraDoAr ? {} : await passo("notas", () => conferirNotas());
    const avisos = [await passo("fim do teste", () => avisarFimDoTeste()), await passo("fim do desconto", () => avisarFimDoDesconto()), await passo("reajustes", () => reajustesDoDia())];
    if (erros.length) throw new Error(`Passos com erro. ${erros.join(" · ")}`);
    return Object.assign({}, conferidas, notas, ...avisos) as object;
  });
}
