import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirAlgumaPermissao } from "@/lib/permissoes-server";
import { pode, type Permissoes } from "@/lib/permissoes";
import { PERMISSOES_GRAVAR_PRODUTOS } from "@/lib/estoque/produtos-acesso";
import { MAX_ITENS_IMPORTACAO, produtoDaBiblioteca, servicoDaBiblioteca } from "@/lib/climatizacao/biblioteca";
import { importarDaBiblioteca, situacaoDaBiblioteca } from "@/lib/climatizacao/importar-server";

const ids = z.array(z.string().min(1).max(100)).max(MAX_ITENS_IMPORTACAO).default([]);
const corpoSchema = z.object({ servicos: ids, produtos: ids }).strict();

/** O que a empresa já tem de cada item da biblioteca (ativo ou inativo): a tela marca como cadastrado */
export async function GET() {
  const guard = await exigirAlgumaPermissao(PERMISSOES_GRAVAR_PRODUTOS);
  if (guard.erro) return guard.resposta;
  return NextResponse.json(await situacaoDaBiblioteca(guard.session.user!.empresaId));
}

/**
 * Importar os serviços e produtos marcados. O corpo só diz quais itens: nome, tempo, materiais e descrição saem do código
 * do servidor. Serviço pede Configurações › Gerenciar, como no cadastro; só produto vale também com Estoque › Cadastrar
 * produtos. O que a empresa já tem não muda, e nenhum preço é preenchido.
 */
export async function POST(req: NextRequest) {
  const guard = await exigirAlgumaPermissao(PERMISSOES_GRAVAR_PRODUTOS);
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  const corpo = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!corpo.success) return NextResponse.json({ erro: "Dados inválidos. Atualize a página." }, { status: 400 });
  const { servicos, produtos } = corpo.data;
  if (!servicos.length && !produtos.length) return NextResponse.json({ erro: "Marque pelo menos um item." }, { status: 400 });
  if (servicos.length && !pode(u.permissoes as Permissoes, "configuracoes", "gerenciar", u.role)) {
    return NextResponse.json({ erro: "Sem permissão para cadastrar serviços. Marque só produtos ou fale com o administrador." }, { status: 403 });
  }
  if (!servicos.every(servicoDaBiblioteca) || !produtos.every(produtoDaBiblioteca)) {
    return NextResponse.json({ erro: "Item não encontrado na biblioteca. Atualize a página." }, { status: 404 });
  }
  return NextResponse.json(await importarDaBiblioteca({ empresaId: u.empresaId, usuarioId: u.id }, { servicos, produtos }), { status: 201 });
}
