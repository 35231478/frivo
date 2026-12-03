import { NextResponse } from "next/server";
import { exigirPermissao, exigirModuloNaApi } from "@/lib/permissoes-server";
import { tecnicoDaSessao } from "@/lib/tecnico/sessao";
import { configDaEmpresa, dadosDoColaborador } from "@/lib/reembolso/servidor";
import { destinoDoColaborador, resumoDestino } from "@/lib/reembolso/pagamento";

/** GET — app do técnico: os dados de pagamento DELE (só leitura; quem muda é o escritório) e para onde vai o reembolso. */
export async function GET() {
  const guard = await exigirPermissao("ordens", "visualizar");
  if (guard.erro) return guard.resposta;
  const semApp = await exigirModuloNaApi(guard.session.user.empresaId, "app-tecnico");
  if (semApp) return semApp;
  const t = await tecnicoDaSessao(guard.session);
  if (!t) return NextResponse.json({ dados: null, resumo: null });
  const [c, cfg] = await Promise.all([dadosDoColaborador(guard.session.user.empresaId, t.id), configDaEmpresa(guard.session.user.empresaId)]);
  const destino = c ? destinoDoColaborador(c, cfg.formaPagamento) : null;
  return NextResponse.json({ destino, resumo: resumoDestino(destino, false) }, { headers: { "Cache-Control": "private, no-store" } });
}
