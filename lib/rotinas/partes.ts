/**
 * Rotinas que mandam muita mensagem: a função da hospedagem tem prazo (maxDuration, 300 s), e uma empresa grande passa
 * dele. Aqui a rotina anda em fila, com poucas mensagens juntas, para de começar trabalho novo antes do prazo e chama a
 * parte seguinte, que continua de onde esta parou (cada envio é reservado no banco, então nada sai duas vezes).
 */
import { after, type NextRequest } from "next/server";
import { baseUrl } from "@/lib/email";
import { responderRotina, type Contexto } from "@/lib/rotinas/servidor";
import type { IdRotina } from "@/lib/rotinas/catalogo";

/** Depois deste tempo a parte não começa mais nada: sobra 1 minuto para terminar o que está no meio e registrar */
export const PRAZO_PARTE_MS = 240_000;
/** Quantas partes a rotina roda no mesmo dia, no máximo (para não rodar em laço) */
export const MAX_PARTES = 12;

/** Chama a parte seguinte. Só espera a chamada sair: a parte seguinte roda na sua própria função, com o seu prazo */
export async function chamarParte(caminho: string, parte: number, url = baseUrl(), chamar: typeof fetch = fetch, desde?: Date): Promise<boolean> {
  if (!url || !process.env.CRON_SECRET) return false;
  try {
    await chamar(`${url}${caminho}?parte=${parte}${desde ? `&desde=${desde.getTime()}` : ""}`, {
      headers: { authorization: `Bearer ${process.env.CRON_SECRET}` },
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    // o tempo de espera acabou (a parte seguinte segue rodando) ou a chamada falhou: o registro da rodada mostra o que faltou
  }
  return true;
}

/** A rota agendada em partes: roda com registro e trava e, se faltou, chama a seguinte depois de soltar a trava */
export async function responderEmPartes<T extends { faltam: number }>(req: NextRequest, id: IdRotina, fn: (prazo: number, ctx: Contexto, desde: Date) => Promise<T>) {
  const parte = Math.max(1, Math.min(MAX_PARTES, Number(req.nextUrl.searchParams.get("parte")) || 1));
  const prazo = Date.now() + PRAZO_PARTE_MS;
  // Quando a primeira parte começou: a seguinte não repete o que esta rodada já tratou
  const desde = new Date((parte > 1 && Number(req.nextUrl.searchParams.get("desde"))) || Date.now());
  let continua = false;
  const resposta = await responderRotina(id, async (ctx) => {
    const resumo = await fn(prazo, ctx, desde);
    continua = resumo.faltam > 0 && parte < MAX_PARTES;
    return { ...resumo, parte, continua };
  });
  if (continua) after(() => chamarParte(req.nextUrl.pathname, parte + 1, undefined, undefined, desde));
  return resposta;
}

