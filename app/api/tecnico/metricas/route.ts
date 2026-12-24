import { NextRequest, NextResponse } from "next/server";
import { exigirModuloNaApi, exigirPermissao } from "@/lib/permissoes-server";
import { envioMedicoesSchema } from "@/lib/metricas-app/uso";
import { gravarMedicoes } from "@/lib/metricas-app/uso-server";

/**
 * ITEM 9 (métricas do app): o app do técnico envia o que mediu do próprio uso (lib/metricas-app/uso.ts). Rota NOVA,
 * separada da fila de gravações (/api/tecnico/sync): a medição nunca trava nem atrasa o trabalho. O que for recusado
 * aqui o app descarta, sem tentar de novo. Com "Medir o uso do app" desligado, responde `medindo: false` sem gravar.
 */
export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("ordens", "visualizar");
  if (guard.erro) return guard.resposta;
  const { user } = guard.session;
  const semApp = await exigirModuloNaApi(user.empresaId, "app-tecnico");
  if (semApp) return semApp;
  const parsed = envioMedicoesSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: "Medições inválidas. Atualize a tela." }, { status: 400 });
  const resultado = await gravarMedicoes(user.empresaId, user.id, parsed.data.medicoes);
  return NextResponse.json(resultado, { headers: { "Cache-Control": "private, no-store" } });
}
