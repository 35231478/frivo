/**
 * Cadastro único, fase 2: as opções do campo de escolher cliente ou fornecedor (todos os cadastros da empresa, com o
 * tipo ao lado do nome). Ler segue as permissões de sempre: as da lista de clientes no papel cliente e as da lista de
 * fornecedores no papel fornecedor. Quem não tem o tipo do campo só vem se a pessoa pode marcá-lo.
 */
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { pode, type Acao, type Permissoes } from "@/lib/permissoes";
import { CADASTROS } from "@/lib/cadastros/registro";
import { ehTecnicoPuro } from "@/lib/tecnico/modo";
import { soAsOsDaAgenda } from "@/lib/escopo/proprios";
import { opcoesDeEscolha, permiteDoUsuario } from "@/lib/clientes/escolha-server";

/** As mesmas de GET /api/clientes (a lista completa ou a mínima de quem abre OS) */
const LER_PAPEL_CLIENTE: [string, Acao][] = [["clientes", "visualizar"], ["pmoc", "criar"], ["pmoc", "editar"], ["projetos", "criar"], ["projetos", "editar"], ["ordens", "criar"]];

/**
 * O telefone do cliente é do escritório: o técnico nunca vê o número (regra do Edione), e quem só abre OS recebe a
 * lista mínima, sem telefone (D16, como em GET /api/clientes).
 */
const veTelefone = (u: { permissoes: Permissoes; role: string }) =>
  !ehTecnicoPuro(u.role, u.permissoes) && LER_PAPEL_CLIENTE.some(([m, a]) => m !== "ordens" && pode(u.permissoes, m, a, u.role));

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  const u = session.user;
  // Quem abre OS pelo app escolhe o cliente; quem só vê as OS da agenda dele (o parceiro) não recebe a lista da empresa
  if (ehTecnicoPuro(u.role, u.permissoes) && soAsOsDaAgenda(u)) return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  const sp = new URL(req.url).searchParams;
  const papel = sp.get("papel") === "fornecedor" ? "fornecedor" : "cliente";
  const ler = papel === "cliente" ? LER_PAPEL_CLIENTE : (CADASTROS.fornecedores.permissoes.listar ?? []);
  if (!ler.some(([m, a]) => pode(u.permissoes, m, a as Acao, u.role))) return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  return NextResponse.json(await opcoesDeEscolha(u.empresaId, papel, permiteDoUsuario(u), sp.get("atual"), veTelefone(u)));
}
