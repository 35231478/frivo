import { NextRequest, NextResponse } from "next/server";
import { exigirDonoDoFrivo } from "@/lib/empresa/guarda-dono";
import { criarEmpresa, listarEmpresas, novaEmpresaSchema } from "@/lib/empresa/criar-empresa";

/**
 * Área de Empresas do dono do Frivo (role SUPER_ADMIN; ver lib/anotacoes/dono.ts):
 *  GET  — a lista mínima das empresas (nome, CNPJ, data, nº de usuários);
 *  POST — "Nova empresa": empresa + configuração + 6 perfis + 6 tipos de OS + 1º administrador.
 * Qualquer outro papel (inclusive o ADMIN de uma empresa-cliente) recebe 403.
 */
export async function GET() {
  const g = await exigirDonoDoFrivo();
  if (g.erro) return g.erro;
  return NextResponse.json({ empresas: await listarEmpresas() });
}

export async function POST(req: NextRequest) {
  const g = await exigirDonoDoFrivo();
  if (g.erro) return g.erro;
  const parsed = novaEmpresaSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    // QA-13: todos os erros de uma vez, cada um no seu campo ("erro" continua sendo o primeiro)
    const primeira = parsed.error.issues[0];
    const campos: Record<string, string> = {};
    for (const i of parsed.error.issues) { const k = i.path.join("."); if (k && !campos[k]) campos[k] = i.message; }
    return NextResponse.json({ erro: primeira?.message ?? "Dados inválidos. Confira os campos e tente de novo.", campo: primeira?.path.join(".") ?? null, campos }, { status: 400 });
  }
  const r = await criarEmpresa(parsed.data);
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
  return NextResponse.json(r, { status: 201 });
}
