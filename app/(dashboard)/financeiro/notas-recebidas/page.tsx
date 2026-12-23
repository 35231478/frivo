import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { temModulo } from "@/lib/modulos/servidor";
import { carregarRecebidas } from "@/lib/notas-recebidas/servidor";
import { LimparBuscaUrl, ListaUrl, PaginacaoUrl } from "@/components/listagem/lista-url";
import { ListaVazia } from "@/components/listagem/listagem-ui";
import { Dica } from "@/components/ui/dica";
import { AbasDaTela } from "@/components/layout/abas-da-tela";
import { abasNotasDeCompra } from "@/lib/navegacao/abas-notas-compra";
import { PainelBusca, RecebidasLista, TopoRecebidas } from "@/components/fiscal/notas-recebidas";

export const metadata: Metadata = { title: "Notas recebidas" };

const AJUDA = "As NFS-e e as NF-e emitidas contra o CNPJ da empresa, trazidas todo dia. A NF-e pede a manifestação.";

/**
 * Financeiro › Notas recebidas (paridade com o Conta Azul), também aba de Notas de compra: as notas de serviço que os fornecedores emitiram contra a
 * empresa, buscadas no PlugNotas (rotina diária e "Atualizar lista"), por período de emissão, com o XML e o PDF.
 * Módulo NFS-e (o certificado e o emitente moram lá); ver = Financeiro › visualizar; ligar e atualizar a busca = Financeiro › Fiscal.
 */
export default async function NotasRecebidasPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const u = (await exigirModuloNaPagina("fiscal"))!.user!;
  if (!pode(u.permissoes, "financeiro", "visualizar", u.role)) redirect("/sem-permissao");
  // O perfil somente leitura (Contador) vê a lista e baixa os arquivos, mas não liga nem dispara a busca
  const grava = !u.somenteLeitura;
  const podeAtivar = grava && pode(u.permissoes, "financeiro", "fiscal", u.role);
  // PR2: Gerar e Vincular criam ou ligam conta a pagar (o mesmo da Nova despesa) e pedem o módulo Financeiro
  const podeLancar = grava && pode(u.permissoes, "financeiro", "fluxoCaixa", u.role) && await temModulo(u.empresaId, "financeiro");
  // PR4: a NF-e vira nota de compra (o mesmo do Importar NF de compra: Estoque › gerenciar e o módulo Estoque)
  const temEstoque = await temModulo(u.empresaId, "estoque");
  const podeGerarCompra = grava && pode(u.permissoes, "estoque", "gerenciar", u.role) && temEstoque;
  const dados = await carregarRecebidas(u.empresaId, sp);
  const filtrando = !!(dados.filtros.q || dados.filtros.situacao);

  return (
    <ListaUrl chave="notas-recebidas" paramBusca="q" qAtual={dados.filtros.q}>
      <div className="space-y-3" data-notas-recebidas>
        <AbasDaTela abas={abasNotasDeCompra(u, { estoque: temEstoque, fiscal: true })} />
        <TopoRecebidas total={dados.total} podeAtualizar={podeAtivar && dados.busca.ativa} ajuda={<Dica texto={AJUDA} rotulo="Notas recebidas" lado="direita" />}
          podeReprocessar={podeAtivar && dados.busca.ativa && dados.nfeLigada} podeChave={podeAtivar} podeXml={podeGerarCompra}
          podeContador={grava && pode(u.permissoes, "configuracoes", "gerenciar", u.role)} />
        <PainelBusca busca={dados.busca} podeAtivar={podeAtivar} />
        <RecebidasLista
          notas={dados.notas} periodo={dados.filtros.periodo} podeLancar={podeLancar} podeManifestar={podeAtivar} podeGerarCompra={podeGerarCompra}
          tipo={dados.filtros.tipo} porTipo={dados.porTipo}
          vazio={filtrando
            ? <div className="flex flex-col items-center gap-2 py-12 text-center" data-lista-vazia>
                <p className="text-sm font-medium text-ink">Nenhuma nota encontrada</p>
                {dados.filtros.q && <p className="text-xs text-ink-muted">Nada combina com “{dados.filtros.q}”.</p>}
                <LimparBuscaUrl />
              </div>
            : <ListaVazia mensagem={dados.busca.ativa ? `Nenhuma ${dados.filtros.tipo === "NFE" ? "NF-e" : "NFS-e"} recebida neste período.` : "Nenhuma nota recebida ainda."} />}
          paginacao={<PaginacaoUrl total={dados.total} pagina={dados.pagina} porPagina={dados.porPagina} rotulo="notas" />}
        />
      </div>
    </ListaUrl>
  );
}
