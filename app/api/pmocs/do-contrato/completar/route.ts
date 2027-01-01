import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { pode } from "@/lib/permissoes";
import { exigirPermissao } from "@/lib/permissoes-server";
import { completarRascunhos, ErroPublicar } from "@/lib/pmoc-publicar-server";

const corpoSchema = z.object({ contratoId: z.string().min(1), artId: z.string().nullish(), responsavelTecnicoId: z.string().nullish(),
  tecnicoPadraoId: z.string().nullish(), equipePadraoId: z.string().nullish() });

/**
 * A ART, o RT e quem executa (opcional) informados uma vez para todos os planos em rascunho do contrato que ainda estão sem (e para o contrato,
 * quando a pessoa pode editá-lo). Pede PMOC › Editar; contrato de outra empresa: 404.
 */
export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("pmoc", "editar");
  if (guard.erro) return guard.resposta;
  const parsed = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: "Informe o contrato." }, { status: 400 });
  const { contratoId, ...d } = parsed.data;
  const u = guard.session.user!;
  try {
    return NextResponse.json(await completarRascunhos(u.empresaId, contratoId, d, { podeEditarContrato: pode(u.permissoes, "contratos", "editar", u.role) }));
  } catch (e) {
    if (e instanceof ErroPublicar) return NextResponse.json({ erro: e.message, ...(e.campo ? { campos: { [e.campo]: e.message } } : {}) }, { status: e.status });
    throw e;
  }
}
