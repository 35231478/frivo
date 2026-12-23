import { NextResponse } from "next/server";
import { ErroConta, corpoErroConta } from "@/lib/financeiro/erro-conta";

/** A recusa da conta (mês fechado, conciliada, já paga…) na resposta da rota; outro erro segue como estava */
export async function comRecusaDaConta(fn: () => Promise<Response>): Promise<Response> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof ErroConta) return NextResponse.json(corpoErroConta(e), { status: e.status });
    throw e;
  }
}
