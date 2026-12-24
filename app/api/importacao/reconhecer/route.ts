import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { ErroPlanilha, lerPlanilhaAbas } from "@/lib/folha/planilha";
import { MAX_BYTES_IMPORTACAO } from "@/lib/importacao/motor";
import { assuntosLiberados, reconhecer } from "@/lib/importacao/reconhecer";
import { pode, type Permissoes } from "@/lib/permissoes";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";

/**
 * POST (um arquivo por vez): de que cadastro é a planilha e quantas linhas ela tem. Só lê o arquivo enviado: não consulta
 * nem grava nada. A conferência e a gravação seguem na rota de cada cadastro, com a permissão dele.
 */
export async function POST(req: NextRequest) {
  const session = await auth();
  const u = session?.user;
  if (!u) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  const doApp = bloqueioPainelTecnico(session);
  if (doApp) return doApp;
  if (!assuntosLiberados((m, a) => pode((u.permissoes ?? {}) as Permissoes, m, a, u.role), () => true).length)
    return NextResponse.json({ erro: "Nenhuma planilha liberada para este perfil de acesso." }, { status: 403 });
  const form = await req.formData().catch(() => null);
  const arquivo = form?.get("arquivo");
  if (!(arquivo instanceof Blob)) return NextResponse.json({ erro: "Envie o arquivo da planilha (.xlsx ou .csv)." }, { status: 400 });
  if (arquivo.size > MAX_BYTES_IMPORTACAO) return NextResponse.json({ erro: "Arquivo maior que 5 MB." }, { status: 400 });
  const nome = (arquivo as File).name ?? "";
  try {
    return NextResponse.json(reconhecer(lerPlanilhaAbas(Buffer.from(await arquivo.arrayBuffer()), nome, MAX_BYTES_IMPORTACAO), nome));
  } catch (e) {
    if (e instanceof ErroPlanilha) return NextResponse.json({ erro: e.message }, { status: 400 });
    throw e;
  }
}
