import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { responsaveisParaArt } from "@/lib/rt/responsaveis-server";
import { artSchema, errosDoZod } from "@/lib/arts/art";
import { artsParaEscolher, criarArt, listarArts, opcoesDoItem } from "@/lib/arts/art-server";
import { arquivoDoForm, responderArt, textosDoForm } from "@/lib/arts/rotas";

/**
 * GET /api/arts — anotações 01/12 (D): as ARTs da empresa (`?clienteId=` de um cliente; `?encerradas=1` com as
 * encerradas; `?escolher=1&clienteId=&incluir=<artId>` a lista curta do campo "ART" do contrato/PMOC/orçamento; `?rts=1` os RTs;
 * `?opcoes=1&clienteId=` os contratos e locais do cliente, para o item da múltipla).
 * Pede Clientes › Visualizar.
 */
export async function GET(req: NextRequest) {
  const guard = await exigirPermissao("clientes", "visualizar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const q = req.nextUrl.searchParams;
  const clienteId = q.get("clienteId");
  // Os responsáveis técnicos para o "Cadastrar ART" dentro do contrato/PMOC/orçamento
  if (q.get("rts") === "1") {
    return NextResponse.json(await responsaveisParaArt(empresaId));
  }
  if (q.get("escolher") === "1") {
    if (!clienteId) return NextResponse.json([]);
    return responderArt(() => artsParaEscolher(empresaId, clienteId, q.get("incluir")));
  }
  if (q.get("opcoes") === "1") return NextResponse.json(clienteId ? await opcoesDoItem(empresaId, clienteId) : { contratos: [], unidades: [] });
  return responderArt(() => listarArts(empresaId, { clienteId, encerradas: q.get("encerradas") === "1" }));
}

/** POST (multipart) — cadastra a ART (os campos e, opcional, o arquivo). Pede Clientes › Criar. */
export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("clientes", "criar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const parsed = artSchema.safeParse(textosDoForm(form));
  if (!parsed.success) return NextResponse.json(errosDoZod(parsed.error.issues), { status: 400 });
  return responderArt(async () => criarArt(u.empresaId, u.id, parsed.data, await arquivoDoForm(form)), 201);
}
