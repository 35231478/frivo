import { NextRequest, NextResponse } from "next/server";
import { segredoDoCronConfere } from "@/lib/cron/segredo";
import { enviarResumosFinanceiros } from "@/lib/notificacoes-email/avisos-financeiros-server";
import { avisarContasDoDiaDeTodas } from "@/lib/push/eventos-financeiro";
import { responderRotina } from "@/lib/rotinas/servidor";

/**
 * Resumo financeiro do dia (vercel.json, 1×/dia de manhã em Brasília): por e-mail, só para quem ligou o aviso em
 * Meu perfil › Preferências; e o aviso "Contas que vencem hoje" no celular (lib/push/eventos-financeiro). SÓ autoriza por `Authorization: Bearer <CRON_SECRET>`. Liberada no middleware (rota de cron).
 */
export const maxDuration = 300;

function autorizado(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  return segredoDoCronConfere(req.headers.get("authorization"), secret); // SEG-31: tempo constante
}

const tentar = async <T extends object>(fn: () => Promise<T>): Promise<T | { erro: unknown }> => { try { return await fn(); } catch (erro) { return { erro }; } };

export async function GET(req: NextRequest) {
  if (!autorizado(req)) return NextResponse.json({ erro: "Não autorizado" }, { status: 401 });
  // Rotinas: a rodada fica registrada na tela do dono do Frivo, como as demais rotinas agendadas
  // O e-mail com erro não segura o aviso no celular: cada um roda, e o erro sai no registro depois dos dois
  return responderRotina("resumo-financeiro", async () => {
    const [email, celular] = [await tentar(() => enviarResumosFinanceiros()), await tentar(() => avisarContasDoDiaDeTodas())];
    for (const passo of [email, celular]) if ("erro" in passo) throw passo.erro;
    return { ...(email as Awaited<ReturnType<typeof enviarResumosFinanceiros>>), noCelular: (celular as { avisados: number }).avisados };
  }, req);
}
