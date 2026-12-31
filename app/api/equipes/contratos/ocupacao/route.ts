import { NextRequest, NextResponse } from "next/server";
import { exigirModuloNaApi, exigirPermissao } from "@/lib/permissoes-server";
import { pode } from "@/lib/permissoes";
import { soProprios } from "@/lib/escopo/proprios";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { ocupacaoSchema } from "@/lib/equipes/contratos-da-equipe";
import { ocupacaoAoPassar } from "@/lib/equipes/carga-server";

/**
 * Como fica a ocupação das duas equipes antes de passar os contratos. { contratoIds, de, para }. Só leitura (POST porque a
 * lista de contratos é grande), com as permissões de passar: Equipes › Gerenciar e Contratos › Editar. Quem não vê todas
 * as OS recebe a lista vazia. Equipe e contrato de outra empresa não são achados.
 */
export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("equipes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!, empresaId = u.empresaId;
  if (!pode(u.permissoes, "contratos", "editar", u.role)) return NextResponse.json({ erro: "Sem permissão para editar contratos. Fale com o administrador." }, { status: 403 });
  const semModulo = await exigirModuloNaApi(empresaId, "contratos");
  if (semModulo) return semModulo;
  const parsed = ocupacaoSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return erroDeValidacao(parsed.error);
  const ve = pode(u.permissoes, "ordens", "visualizar", u.role) && !soProprios(u, "ordens");
  return NextResponse.json({ ocupacao: ve ? await ocupacaoAoPassar(empresaId, parsed.data.contratoIds, parsed.data.de, parsed.data.para) : [] });
}
