import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao, exigirModuloNaApi } from "@/lib/permissoes-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { REGRAS_TIPO_PADRAO, regrasTipoSchema } from "@/lib/tecnico/tipo-sugestao";
import { carregarRegrasTipo, salvarRegrasTipo } from "@/lib/execucao/tipo-sugestao-server";

/**
 * A16 (segunda rodada, item 8) — as regras do tipo do equipamento no cadastro em campo da empresa da sessão
 * (confirmação só na dúvida): ligado, o que decide o tipo (modelo conhecido, etiqueta, foto do aparelho), a
 * concordância mínima do modelo e a faixa de capacidade por tipo. Sem tela no escritório por enquanto: só esta rota.
 * GET: Configurações › visualizar (as regras em vigor e o padrão de fábrica). PUT: Configurações › gerenciar; o que
 * não vier fica como está; `{ "padrao": true }` volta ao padrão de fábrica.
 */
export async function GET() {
  const guard = await exigirPermissao("configuracoes", "visualizar");
  if (guard.erro) return guard.resposta;
  return NextResponse.json({ regras: await carregarRegrasTipo(guard.session.user!.empresaId), padrao: REGRAS_TIPO_PADRAO });
}

export async function PUT(req: NextRequest) {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  // Caçada PC-4: com o módulo desligado a tela some; a API também não grava (403 com o módulo)
  const desligado = await exigirModuloNaApi(guard.session.user!.empresaId, "equipamentos");
  if (desligado) return desligado;
  const body = await req.json().catch(() => null);
  const empresaId = guard.session.user!.empresaId;
  if (body && typeof body === "object" && (body as { padrao?: unknown }).padrao === true && Object.keys(body).length === 1) {
    return NextResponse.json({ regras: await salvarRegrasTipo(empresaId, null) });
  }
  const parsed = regrasTipoSchema.safeParse(body);
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Regras inválidas. Confira os campos e tente de novo.");
  return NextResponse.json({ regras: await salvarRegrasTipo(empresaId, parsed.data) });
}
