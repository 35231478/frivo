import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { BotaoImprimir } from "@/components/compras/botao-imprimir";
import { FichaImpressa } from "@/components/clientes/ficha-impressa";
import { FolhaImpressao, SELECT_EMPRESA_FOLHA } from "@/components/financeiro/folha-impressao";
import { exigirSessao } from "@/lib/acesso/exigir-sessao";
import { auth } from "@/lib/auth";
import { tituloDaFicha } from "@/lib/clientes/ficha";
import { tituloDeArquivo } from "@/lib/impressao/titulo-arquivo-server";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { obrasEntreguesDoCliente } from "@/lib/projetos/entrega-server";

export const dynamic = "force-dynamic";

/** O título é o nome do arquivo ao salvar em PDF; a quem não vê clientes, só o nome do documento */
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const [{ id }, session] = await Promise.all([params, auth()]);
  const u = session?.user;
  const c = u && pode(u.permissoes, "clientes", "visualizar", u.role)
    ? await prisma.cliente.findFirst({ where: { id, empresaId: u.empresaId }, select: { nome: true, perfilCliente: true, fornecedor: { select: { id: true, perfilFornecedor: true } } } })
    : null;
  return tituloDeArquivo(c ? [tituloDaFicha(c), c.nome] : [], "Ficha do cliente");
}

/**
 * A ficha do cliente no papel, para o "Imprimir" de Mais ações: o cadastro com o cabeçalho, as tabelas e o rodapé dos
 * outros documentos. Antes saía a própria tela, com abas e botões. Só o cadastro: sem valores do financeiro.
 */
export default async function FichaClienteImpressaoPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, session] = await Promise.all([params, exigirSessao()]);
  const u = session.user;
  if (!pode(u.permissoes, "clientes", "visualizar", u.role)) redirect("/sem-permissao");
  const ordem = [{ principal: "desc" as const }, { nome: "asc" as const }];
  const [cliente, empresa, obrasEntregues] = await Promise.all([
    prisma.cliente.findFirst({
      where: { id, empresaId: u.empresaId },
      include: {
        tabelaPreco: { select: { nome: true, ativo: true } },
        fornecedor: { select: { id: true, perfilFornecedor: true } },
        unidades: { where: { ativo: true }, orderBy: ordem },
        // nunca a senha nem o token do portal
        contatosCliente: { where: { ativo: true }, orderBy: ordem, select: { id: true, nome: true, principal: true, cargo: true, email: true, telefone: true, whatsapp: true } },
      },
    }),
    prisma.empresa.findUnique({ where: { id: u.empresaId }, select: SELECT_EMPRESA_FOLHA }),
    obrasEntreguesDoCliente(u.empresaId, id).catch(() => []),
  ]);
  if (!cliente || !empresa) notFound();
  const titulo = tituloDaFicha(cliente), codigo = cliente.codigo?.trim();

  return (
    <div className="min-h-screen bg-surface-page py-4 sm:py-6 print:min-h-0 print:bg-white print:py-0">
      <div /* largura-propria: impressão: a largura da folha (lib/layout/largura-conteudo.ts) */ className="print-hide max-w-4xl mx-auto mb-3 px-3 sm:px-0">
        <Link href={`/clientes/${id}`} className="inline-flex items-center gap-1 min-h-[44px] text-sm text-ink-muted hover:text-ink" data-voltar-ficha><ArrowLeft className="w-4 h-4" aria-hidden /> Voltar para o cliente</Link>
      </div>
      <FolhaImpressao titulo={titulo} empresa={empresa} dados={codigo ? [["Código", codigo]] : []} data-imprimir-ficha>
        <FichaImpressa cliente={cliente} locais={cliente.unidades} contatos={cliente.contatosCliente} obras={obrasEntregues} />
      </FolhaImpressao>
      <BotaoImprimir />
    </div>
  );
}
