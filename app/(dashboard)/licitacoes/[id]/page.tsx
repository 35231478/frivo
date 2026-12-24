import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { pode } from "@/lib/permissoes";
import { temModulo } from "@/lib/modulos/servidor";
import { MODULO_IA } from "@/lib/ia/ferramentas";
import { prisma } from "@/lib/prisma";
import { FichaLicitacaoTela } from "@/components/licitacoes/ficha/ficha-licitacao";

export const metadata: Metadata = { title: "Licitação" };

/**
 * Licitações › a ficha de uma licitação. O middleware já exige o módulo e Licitações › Visualizar; editar é conferido
 * aqui (os botões) e em cada rota. A leitura do edital pede também o módulo Frivo IA.
 */
export default async function LicitacaoPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ aba?: string }> }) {
  const [{ id }, { aba }, session] = await Promise.all([params, searchParams, exigirModuloNaPagina("licitacoes")]);
  const u = session.user!;
  const existe = await prisma.licitacao.findFirst({ where: { id, empresaId: u.empresaId }, select: { id: true } });
  if (!existe) notFound();
  const podeEditar = pode(u.permissoes, "licitacao", "editar", u.role);
  const [temIA, temContratos, temObras] = await Promise.all([temModulo(u.empresaId, MODULO_IA), temModulo(u.empresaId, "contratos"), temModulo(u.empresaId, "projetos")]);
  return (
    <div>
      <FichaLicitacaoTela id={id} abaInicial={aba} podeEditar={podeEditar} temIA={temIA}
        podeEditarCliente={pode(u.permissoes, "clientes", "editar", u.role)}
        podeCriarContrato={temContratos && pode(u.permissoes, "contratos", "criar", u.role)}
        podeCriarOS={pode(u.permissoes, "ordens", "criar", u.role)}
        podeCriarObra={temObras && pode(u.permissoes, "projetos", "criar", u.role)} />
    </div>
  );
}
