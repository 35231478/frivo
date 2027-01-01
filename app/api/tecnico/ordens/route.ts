import { NextResponse, type NextRequest } from "next/server";
import { erroDeValidacao, erroNoCampo } from "@/lib/forms/erros-server";
import { exigirModuloNaApi, exigirPermissao } from "@/lib/permissoes-server";
import { carregarConfigApp } from "@/lib/tecnico/config-app-server";
import { MSG_SEM_TECNICO, tecnicoDaSessao } from "@/lib/tecnico/sessao";
import { buscarClientes, criarOsPeloApp, novaOsAppSchema, tiposDoTecnico } from "@/lib/tecnico/nova-os-server";

/**
 * Nova OS pelo app do técnico (lib/tecnico/nova-os-server). Pede "Ordens de serviço › Criar", o módulo do app e o login
 * ligado a um colaborador ativo. Empresa que não mostra os dados do cliente no app não oferece a Nova OS (a busca é por
 * nome de cliente).
 */
async function guarda() {
  const guard = await exigirPermissao("ordens", "criar");
  if (guard.erro) return guard;
  const { empresaId } = guard.session.user;
  const semApp = await exigirModuloNaApi(empresaId, "app-tecnico");
  if (semApp) return { erro: true as const, resposta: semApp };
  const nao = (erro: string) => ({ erro: true as const, resposta: NextResponse.json({ erro }, { status: 403 }) });
  const [tecnico, config] = await Promise.all([tecnicoDaSessao(guard.session), carregarConfigApp(empresaId)]);
  if (!tecnico) return nao(MSG_SEM_TECNICO);
  if (!config.exibirDadosCliente) return nao("Nova OS indisponível no app. Fale com o escritório.");
  return { erro: false as const, quem: { empresaId, usuarioId: guard.session.user.id, tecnicoId: tecnico.id } };
}

/** ?q= → os clientes com os locais; sem `q` → os tipos de OS que ele atende. */
export async function GET(req: NextRequest) {
  const g = await guarda();
  if (g.erro) return g.resposta;
  const q = new URL(req.url).searchParams.get("q");
  if (q !== null) return NextResponse.json({ clientes: await buscarClientes(g.quem.empresaId, q) });
  return NextResponse.json({ tipos: await tiposDoTecnico(g.quem.empresaId, g.quem.tecnicoId) });
}

export async function POST(req: NextRequest) {
  const g = await guarda();
  if (g.erro) return g.resposta;
  const parsed = novaOsAppSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return erroDeValidacao(parsed.error);
  const r = await criarOsPeloApp(parsed.data, g.quem, parsed.data.feitoEm ? new Date(parsed.data.feitoEm) : undefined, parsed.data.registroDepois);
  if (!r.ok) return erroNoCampo(r.campo, r.erro);
  return NextResponse.json(r.os, { status: r.repetida ? 200 : 201 });
}
