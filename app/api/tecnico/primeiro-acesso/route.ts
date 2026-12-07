import { NextResponse } from "next/server";
import { exigirPermissao, exigirModuloNaApi } from "@/lib/permissoes-server";
import { tecnicoDaSessao } from "@/lib/tecnico/sessao";
import { dadosParaConferir } from "@/lib/tecnico/primeiro-acesso-server";

/**
 * A13 — primeiro acesso guiado, passo "Confira seus dados": os dados do cadastro do PRÓPRIO colaborador (o da sessão,
 * na empresa da sessão), SÓ LEITURA. Quem muda é o escritório (o técnico avisa pelo chat). Pedido quando o passo abre,
 * sem cache: CPF e endereço não ficam guardados na página do app.
 */
export async function GET() {
  const guard = await exigirPermissao("ordens", "visualizar");
  if (guard.erro) return guard.resposta;
  const { empresaId, id } = guard.session.user;
  const semApp = await exigirModuloNaApi(empresaId, "app-tecnico");
  if (semApp) return semApp;
  const t = await tecnicoDaSessao(guard.session);
  const dados = await dadosParaConferir(empresaId, id, t?.id ?? null);
  return NextResponse.json({ dados }, { headers: { "Cache-Control": "private, no-store" } });
}
