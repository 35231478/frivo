import { NextRequest, NextResponse } from "next/server";
import { conferenciaDoMes } from "@/lib/contador/fechamento-server";
import { avisosDoFechamento } from "@/lib/contador/fechamento";
import { conferirMes } from "@/lib/contador/pacote";
import { guardaDoFechamento, responderPacote, SEM_CACHE } from "@/lib/contador/pacote-rotas";
import { exigirFinanceiroDoPacote } from "@/lib/contador/pacote-server";
import { chaveHojeBR } from "@/lib/fuso";

/**
 * O FECHAMENTO DO MÊS: GET ?mes=AAAA-MM — o que falta conferir antes de fechar (lib/contador/fechamento). Para quem vê
 * o que o contador vê, o próprio contador também. Só a empresa da sessão; só leitura.
 */
export async function GET(req: NextRequest) {
  const g = await guardaDoFechamento();
  if (g.resposta) return g.resposta;
  const mes = req.nextUrl.searchParams.get("mes") ?? "";
  const erro = conferirMes(mes, chaveHojeBR());
  if (erro) return NextResponse.json({ erro }, { status: 400, headers: SEM_CACHE });
  return responderPacote(async () => {
    await exigirFinanceiroDoPacote(g.ator.empresaId);
    const avisos = avisosDoFechamento(await conferenciaDoMes(g.ator.empresaId, mes), mes);
    return NextResponse.json({ mes, avisos }, { headers: SEM_CACHE });
  });
}
