import { redirect } from "next/navigation";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { temModulo } from "@/lib/modulos/servidor";
import { pode, podeVerNotasRecebidas } from "@/lib/permissoes";
import { lerPaginacao, paginaValida } from "@/lib/listagem";
import { descartesRecentes, listarNotas } from "@/lib/compras/notas";
import { TopoListaNotas } from "@/components/compras/topo-lista-notas";
import { LimparBuscaUrl, ListaUrl, PaginacaoUrl } from "@/components/listagem/lista-url";
import { AbasDaTela } from "@/components/layout/abas-da-tela";
import { abasNotasDeCompra } from "@/lib/navegacao/abas-notas-compra";
import { NotasLista } from "@/components/compras/notas-lista";
import { NotasDescartadas } from "@/components/compras/notas-descartadas";
import { periodoNotas } from "@/lib/listas/filtros";
import { periodoTela } from "@/lib/periodo";
import { ListaVazia } from "@/components/listagem/listagem-ui";
import { Dica } from "@/components/ui/dica";

export const metadata: Metadata = { title: "Notas de compra" };

const AJUDA = "As NF de compra dos fornecedores. Ao lançar, a nota vira entrada no estoque e conta a pagar e não se apaga mais; antes disso, a importada por engano pode ser descartada.";
/** `importar` abre a gaveta de importação (o botão Importar NF de compra do Estoque): é da tela, não é filtro */
const NAVEGACAO = ["importar"] as const;

/**
 * Estoque › Notas de compra: importar o XML da NF-e e acompanhar as notas (rota: Estoque › visualizar).
 * Também é a tela do atalho "Lançar a partir de NF" de Financeiro › Contas a pagar (`?de=contas-pagar`).
 */
export default async function NotasCompraPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const doFinanceiro = sp.de === "contas-pagar";
  const u = (await exigirModuloNaPagina("estoque"))!.user!;
  // Estoque › Visualizar OU Financeiro › Fiscal (o contador): o portão do middleware deixa a página conferir
  if (!podeVerNotasRecebidas(u.permissoes, u.role)) redirect("/sem-permissao");
  const podeImportar = pode(u.permissoes, "estoque", "gerenciar", u.role);
  // Notas recebidas (PR4): as NF-e que chegam sozinhas da SEFAZ (Financeiro › visualizar e o módulo NFS-e)
  const abas = abasNotasDeCompra(u, { estoque: true, fiscal: await temModulo(u.empresaId, "fiscal") });
  const verRecebidas = podeImportar && abas.length > 1;
  const busca = sp.q ?? "";
  // O período (por emissão ou entrada) também filtra: a lista vazia oferece "Limpar"
  const periodo = periodoNotas(sp);
  const filtrando = !!(busca || sp.status || periodo.tipo !== "todos" || sp.semObra === "1");
  const { pagina: pedida, porPagina } = lerPaginacao(sp);
  const [{ total }, descartes] = await Promise.all([
    listarNotas(u.empresaId, { pagina: 1, porPagina: 1 }, sp),
    descartesRecentes(u.empresaId),
  ]);
  const pagina = paginaValida(pedida, porPagina, total);
  const { notas } = await listarNotas(u.empresaId, { pagina, porPagina }, sp);

  return (
    <ListaUrl chave="notas-compra" paramBusca="q" qAtual={busca} navegacao={NAVEGACAO}>
      <div className="space-y-3">
        {doFinanceiro
          ? <Link href="/financeiro/contas-pagar" className="inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink" data-voltar="contas-pagar"><ArrowLeft className="w-4 h-4" /> Contas a pagar</Link>
          : pode(u.permissoes, "estoque", "visualizar", u.role)
            ? <Link href="/estoque" className="inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink"><ArrowLeft className="w-4 h-4" /> Estoque</Link>
            // Quem chega pelo fiscal, sem o Estoque (o contador): o Voltar leva ao Financeiro
            : <Link href="/financeiro" className="inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink" data-voltar="financeiro"><ArrowLeft className="w-4 h-4" /> Financeiro</Link>}
        {/* Vinda do Contas a pagar, a tela é só para lançar a nota: sem as abas */}
        {!doFinanceiro && <AbasDaTela abas={abas} />}
        <TopoListaNotas total={total} podeImportar={podeImportar} doFinanceiro={doFinanceiro} verRecebidas={verRecebidas} ajuda={<Dica texto={AJUDA} rotulo="Notas de compra" lado="direita" />} />

        <NotasLista
          notas={notas} periodo={periodoTela(periodo)} doFinanceiro={doFinanceiro}
          vazio={filtrando
            ? <div className="flex flex-col items-center gap-2 py-12 text-center" data-lista-vazia>
                <p className="text-sm font-medium text-ink">Nenhuma nota encontrada</p>
                {busca && <p className="text-xs text-ink-muted">Nada combina com “{busca}”.</p>}
                <LimparBuscaUrl />
              </div>
            : <ListaVazia mensagem="Nenhuma nota importada ainda. Comece pelo XML da NF-e." />}
          paginacao={<PaginacaoUrl total={total} pagina={pagina} porPagina={porPagina} rotulo="notas" />}
        />

        {/* O registro dos descartes: quem descartou, quando e por quê; "Restaurar" reimporta pelo XML guardado */}
        <NotasDescartadas descartes={descartes} podeRestaurar={podeImportar} />
      </div>
    </ListaUrl>
  );
}
