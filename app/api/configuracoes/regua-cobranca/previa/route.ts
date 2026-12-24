import { NextResponse } from "next/server";
import { exigirAlgumaPermissao } from "@/lib/permissoes-server";
import { previaDoDia, semEnvioHoje } from "@/lib/financeiro/regua-cobranca-server";
import { temModulo } from "@/lib/modulos/servidor";

/** Cobrança C2 — os lembretes que a régua mandaria hoje (a prévia da tela), da empresa da sessão */
export async function GET() {
  const guard = await exigirAlgumaPermissao([["financeiro", "contasReceber"], ["configuracoes", "visualizar"]]);
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  // Caçada FI-9: com o módulo Financeiro desligado a régua não roda (a rotina só pega quem tem o módulo); a prévia não
  // lista mais clientes, parcelas, valores e e-mails a quem entra só por Configurações
  if (!(await temModulo(empresaId, "financeiro"))) return NextResponse.json({ itens: [] });
  const [itens, semEnvio] = await Promise.all([previaDoDia(empresaId), semEnvioHoje(empresaId)]);
  return NextResponse.json({ itens, semEnvio });
}
