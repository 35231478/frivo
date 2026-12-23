import { NextResponse } from "next/server";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaApi, exigirPermissao } from "@/lib/permissoes-server";
import { buscarRecebidas } from "@/lib/notas-recebidas/servidor";

/** Algumas páginas do PlugNotas e o XML de cada nota nova */
export const maxDuration = 120;

/**
 * POST /api/fiscal/recebidas/atualizar — o botão "Atualizar lista": busca agora as NFS-e recebidas no PlugNotas
 * (não repete antes de 1 minuto da última). Financeiro › Visualizar e Fiscal; empresa da sessão. O erro do PlugNotas (já sem
 * segredos) volta na resposta e fica gravado para a tela mostrar.
 */
export async function POST() {
  const guard = await exigirPermissao("financeiro", "visualizar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  if (!pode(u.permissoes, "financeiro", "fiscal", u.role)) return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  // A tela pede o módulo Fiscal (NFS-e); a rota também: com ele desligado, não chama o PlugNotas (varredura 22/12)
  const semFiscal = await exigirModuloNaApi(guard.session.user!.empresaId, "fiscal");
  if (semFiscal) return semFiscal;
  const r = await buscarRecebidas(guard.session.user!.empresaId, { manual: true });
  const status = r.ok ? 200 : r.motivo === "inativa" || r.motivo === "sem_emitente" || r.motivo === "certificado" ? 409 : r.motivo === "ambiente" ? 503 : 502;
  return NextResponse.json(r.ok ? r : { ...r, erro: r.erro ?? "Não foi possível buscar as notas agora. Tente de novo." }, { status });
}
