import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { precosDoDocumento } from "@/lib/precos/tabela-vigente-server";
import { avisoTabelaNaoVale, regraDaTabela } from "@/lib/precos/tabela-vigente";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";

type Params = { params: Promise<{ id: string }> };

/**
 * A tabela de preços que vale para um cliente (empresa da sessão). `?contratoId=`: o documento é de um contrato
 * (OS, medição); a tabela do contrato, se ele tiver uma, vale no lugar da do cliente (lib/precos/tabela-vigente-server).
 * - tabela ligada e VALENDO (ativa, publicada, na vigência) → os preços dela por id do serviço/produto: as linhas e,
 *   com regra automática, os itens do catálogo sem linha (catálogo mais o percentual);
 * - nenhuma tabela ligada → `null`: vale o catálogo padrão;
 * - tabela ligada que NÃO vale → também o catálogo, e a resposta diz qual tabela e por quê (`vinculadaInativa`,
 *   com o aviso pronto) para a tela avisar.
 *
 * Nunca cai em outra tabela. Antes, "sem tabela" voltava para a tabela de tipo "Padrão" da empresa — e
 * qualquer tabela marcada com esse tipo (até uma feita para um cliente específico) virava o catálogo
 * de todos os clientes sem tabela, com os itens e os preços dela.
 */
export async function GET(req: NextRequest, { params }: Params) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  // Preço de venda: fica no escritório (decisão da coordenação, 01/01/2027)
  const doApp = bloqueioPainelTecnico(session);
  if (doApp) return doApp;
  if (!pode(session.user!.permissoes, "clientes", "visualizar", session.user!.role))
    return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  const { id } = await params;
  const empresaId = session.user!.empresaId;
  const contratoId = req.nextUrl.searchParams.get("contratoId") || null;

  const cliente = await prisma.cliente.findFirst({ where: { id, empresaId }, select: { id: true } });
  if (!cliente) return NextResponse.json({ erro: "Cliente não encontrado. Atualize a página." }, { status: 404 });

  const doc = await precosDoDocumento(empresaId, { clienteId: id, contratoId });
  if (!doc.ligada) return NextResponse.json(null);
  const t = doc.ligada;
  if (doc.motivo) {
    return NextResponse.json({
      id: null, nome: null, tipo: null, precosBloqueados: false, itens: null, tabelaDoClienteId: doc.tabelaDoClienteId,
      vinculadaInativa: { id: t.id, nome: t.nome, motivo: doc.motivo, aviso: avisoTabelaNaoVale(t.nome, doc.motivo, t) },
    });
  }

  const itens: Record<string, { valorFinal: number; bloqueado: boolean; tipoPreco: string; descontoPercent: number | null }> = {};
  for (const [chave, p] of doc.precos) itens[chave] = { valorFinal: p.valorFinal, bloqueado: p.bloqueado, tipoPreco: p.tipoPreco, descontoPercent: p.descontoPercent };

  return NextResponse.json({
    id: t.id,
    nome: t.nome,
    tipo: t.tipo,
    precosBloqueados: t.precosBloqueados,
    itens,
    origem: doc.origem,
    regra: regraDaTabela(t),
    tabelaDoClienteId: doc.tabelaDoClienteId,
    vinculadaInativa: null,
  });
}
