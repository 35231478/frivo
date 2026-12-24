import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { permissoesExcedentes, type Permissoes } from "@/lib/permissoes";
import { urlBasePublica } from "@/lib/acesso/recuperacao";
import { convidarContador, limiteDeContadores, listarContadores, type Ator } from "@/lib/contador/acessos-server";

/**
 * Acesso e contador, PR 4: Configurações › Contador. GET = os contadores com acesso (ativos e pendentes) e o limite;
 * POST { nome, email } = convidar (lib/contador/acessos-server). Mesma permissão da tela de Usuários
 * (Configurações › Gerenciar). O contador (somente leitura) não chega aqui: não tem essa permissão, e o middleware
 * recusa as gravações dele.
 */
const atorDa = (u: { id: string; empresaId: string; role: string; permissoes: unknown }): Ator =>
  ({ id: u.id, empresaId: u.empresaId, role: u.role, permissoes: u.permissoes as Permissoes });

export async function GET() {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const [contadores, limite] = await Promise.all([listarContadores(empresaId), limiteDeContadores(empresaId)]);
  return NextResponse.json({ contadores, limite });
}

const schema = z.object({
  nome: z.string().trim().min(2, "Informe o nome do contador.").max(120, "Nome muito longo."),
  email: z.string().trim().toLowerCase().email("E-mail inválido: confira o endereço.").max(200, "E-mail muito longo."),
});

export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const eu = guard.session.user!;
  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    const campos = Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message]));
    return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.", campos }, { status: 400 });
  }
  const r = await convidarContador({
    ator: atorDa(eu), nome: parsed.data.nome, email: parsed.data.email, baseUrl: urlBasePublica(req.nextUrl.origin),
    excede: (ator, alvo) => permissoesExcedentes(ator.permissoes, (alvo ?? {}) as Permissoes, ator.role).length > 0,
  });
  if (!r.ok) return NextResponse.json({ erro: r.erro, ...(r.campo && { campos: { [r.campo]: r.erro } }) }, { status: r.status });
  const { ok: _ok, ...resto } = r;
  return NextResponse.json({ ...resto, limite: await limiteDeContadores(eu.empresaId) }, { status: 201 });
}
