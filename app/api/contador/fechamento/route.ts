import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { conferenciaDoMes, lancadosDepoisDeFechar } from "@/lib/contador/fechamento-server";
import { avisosDoFechamento } from "@/lib/contador/fechamento";
import { conferirMes } from "@/lib/contador/pacote";
import { guardaDoFechamento, responderPacote, SEM_CACHE } from "@/lib/contador/pacote-rotas";
import { exigirFinanceiroDoPacote } from "@/lib/contador/pacote-server";
import { ErroConta, corpoErroConta } from "@/lib/financeiro/erro-conta";
import { mudarFechamento, situacaoDoMesDaEmpresa } from "@/lib/financeiro/mes-fechado-server";
import { chaveHojeBR } from "@/lib/fuso";

/**
 * O FECHAMENTO DO MÊS: GET ?mes=AAAA-MM — o que falta conferir antes de fechar (lib/contador/fechamento) e a situação do
 * mês, com o que entrou depois de ele fechar. Para quem vê o que o contador vê, o próprio contador também. Só a empresa da sessão; só leitura.
 */
export async function GET(req: NextRequest) {
  const g = await guardaDoFechamento();
  if (g.resposta) return g.resposta;
  const mes = req.nextUrl.searchParams.get("mes") ?? "";
  const erro = conferirMes(mes, chaveHojeBR());
  if (erro) return NextResponse.json({ erro }, { status: 400, headers: SEM_CACHE });
  return responderPacote(async () => {
    await exigirFinanceiroDoPacote(g.ator.empresaId);
    const [conferencia, situacao] = await Promise.all([conferenciaDoMes(g.ator.empresaId, mes), situacaoDoMesDaEmpresa(g.ator.empresaId, mes)]);
    const depois = await lancadosDepoisDeFechar(g.ator.empresaId, situacao, { semFolha: g.ator.semFolha });
    return NextResponse.json({ mes, avisos: avisosDoFechamento(conferencia, mes), situacao, depois }, { headers: SEM_CACHE });
  });
}

const schema = z.object({
  mes: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Mês inválido. Confira a data."),
  acao: z.enum(["FECHAR", "REABRIR"]),
  motivo: z.string().max(300, "O motivo tem no máximo 300 caracteres.").optional().nullable(),
}).strict();

/** Fecha ou reabre o mês (permissão Fechar e reabrir o mês). Fica registrado quem fez, quando e o motivo */
export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "fecharMes");
  if (guard.erro) return guard.resposta;
  const lido = schema.safeParse(await req.json().catch(() => null));
  if (!lido.success) return NextResponse.json({ erro: lido.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400, headers: SEM_CACHE });
  const u = guard.session.user!;
  try {
    const situacao = await mudarFechamento({ empresaId: u.empresaId, ...lido.data, usuarioId: u.id, usuarioNome: u.name ?? "" });
    return NextResponse.json({ mes: lido.data.mes, situacao }, { headers: SEM_CACHE });
  } catch (e) {
    if (e instanceof ErroConta) return NextResponse.json(corpoErroConta(e), { status: e.status, headers: SEM_CACHE });
    throw e;
  }
}
