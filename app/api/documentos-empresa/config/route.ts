import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { configSchema, errosDoZod } from "@/lib/documentos-empresa/regras";
import { configDocumentos, salvarConfigDocumentos } from "@/lib/documentos-empresa/servidor";

/**
 * GET/PUT — a configuração dos documentos da empresa: quantos dias antes avisar e o site de emissão de cada tipo
 * (o estadual e o municipal mudam por UF e cidade). Documentos da empresa › Visualizar / Editar.
 */
export async function GET() {
  const guard = await exigirPermissao("documentosEmpresa", "visualizar");
  if (guard.erro) return guard.resposta;
  return NextResponse.json(await configDocumentos(guard.session.user!.empresaId));
}

export async function PUT(req: NextRequest) {
  const guard = await exigirPermissao("documentosEmpresa", "editar");
  if (guard.erro) return guard.resposta;
  const parsed = configSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json(errosDoZod(parsed.error.issues), { status: 400 });
  return NextResponse.json(await salvarConfigDocumentos(guard.session.user!.empresaId, parsed.data));
}
