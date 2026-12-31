import { NextResponse } from "next/server";
import { exigirAlgumaPermissao } from "@/lib/permissoes-server";
import { tabelaNbsTela } from "@/lib/nfse/nbs-server";

/**
 * A tabela NBS oficial e a correlação com os itens da LC 116, para a busca do cadastro de serviço e dos Dados fiscais. É a
 * mesma para todas as empresas (nada da empresa sai aqui) e só muda com versão nova do Frivo: o navegador guarda por um dia.
 */
export async function GET() {
  const guard = await exigirAlgumaPermissao([["configuracoes", "visualizar"], ["financeiro", "fiscal"]]);
  if (guard.erro) return guard.resposta;
  return NextResponse.json(tabelaNbsTela(), { headers: { "Cache-Control": "private, max-age=86400" } });
}
