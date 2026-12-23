/**
 * Cadastro único, fase 2: as opções do campo de escolher cliente ou fornecedor (todos os cadastros da empresa, com o
 * tipo ao lado do nome). Ler segue as permissões de sempre: as da lista de clientes no papel cliente e as da lista de
 * fornecedores no papel fornecedor. Quem não tem o tipo do campo só vem se a pessoa pode marcá-lo.
 */
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { pode, type Acao } from "@/lib/permissoes";
import { CADASTROS } from "@/lib/cadastros/registro";
import { opcoesDeEscolha, permiteDoUsuario } from "@/lib/clientes/escolha-server";

/** As mesmas de GET /api/clientes (a lista completa ou a mínima de quem abre OS) */
export const LER_PAPEL_CLIENTE: [string, Acao][] = [["clientes", "visualizar"], ["pmoc", "criar"], ["pmoc", "editar"], ["projetos", "criar"], ["projetos", "editar"], ["ordens", "criar"]];
/** D16: quem só abre OS recebe a lista mínima, sem telefone */
const lerTelefone = LER_PAPEL_CLIENTE.filter(([m]) => m !== "ordens");

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ erro: "Não autorizado" }, { status: 401 });
  const u = session.user;
  const sp = new URL(req.url).searchParams;
  const papel = sp.get("papel") === "fornecedor" ? "fornecedor" : "cliente";
  const ler = papel === "cliente" ? LER_PAPEL_CLIENTE : (CADASTROS.fornecedores.permissoes.listar ?? []);
  if (!ler.some(([m, a]) => pode(u.permissoes, m, a as Acao, u.role))) return NextResponse.json({ erro: "Sem permissão" }, { status: 403 });
  const comTelefone = papel === "cliente" && lerTelefone.some(([m, a]) => pode(u.permissoes, m, a, u.role));
  return NextResponse.json(await opcoesDeEscolha(u.empresaId, papel, permiteDoUsuario(u), sp.get("atual"), comTelefone));
}
