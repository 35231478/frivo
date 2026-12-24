import { redirect } from "next/navigation";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { temModulo } from "@/lib/modulos/servidor";
import { pode, podeVerNotasRecebidas } from "@/lib/permissoes";
import { descartesRecentes } from "@/lib/compras/notas";
import { carregarListaNotas } from "@/lib/compras/notas-lista-server";
import { buscaDasRecebidas } from "@/lib/notas-recebidas/servidor";
import { PainelBusca } from "@/components/fiscal/notas-recebidas";
import { TopoListaNotas } from "@/components/compras/topo-lista-notas";
import { ListaUrl, PaginacaoUrl } from "@/components/listagem/lista-url";
import { NotasLista } from "@/components/compras/notas-lista";
import { NotasDescartadas } from "@/components/compras/notas-descartadas";
import { Dica } from "@/components/ui/dica";
import { AcaoVazio } from "@/components/listagem/acao-vazio";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";

export const metadata: Metadata = { title: "Notas de compras" };

const AJUDA = "As NF-e e as NFS-e dos fornecedores: as que chegam da SEFAZ e as importadas pelo XML. Ao lançar, a NF-e vira entrada no estoque e conta a pagar e não se apaga mais.";
/** `importar` abre a gaveta de importação (o botão Importar NF de compra do Estoque): é da tela, não é filtro */
const NAVEGACAO = ["importar"] as const;

/**
 * Estoque › Notas de compras, uma lista só (linha 660 das diferenças do Conta Azul): as NF-e que chegam da SEFAZ e as
 * importadas pelo XML, e as NFS-e tomadas na outra aba (rota: Estoque › visualizar). /financeiro/notas-recebidas traz
 * para cá quem abre esta tela.
 * Também é a tela do atalho "Lançar a partir de NF" de Financeiro › Contas a pagar (`?de=contas-pagar`).
 */
export default async function NotasCompraPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const doFinanceiro = sp.de === "contas-pagar";
  const u = (await exigirModuloNaPagina("estoque"))!.user!;
  // Estoque › Visualizar OU Financeiro › Fiscal (o contador): o portão do middleware deixa a página conferir
  if (!podeVerNotasRecebidas(u.permissoes, u.role)) redirect("/sem-permissao");
  // O perfil somente leitura (Contador) vê a lista e baixa os arquivos, mas não importa, não lança nem dispara a busca
  const grava = !u.somenteLeitura;
  const podeImportar = grava && pode(u.permissoes, "estoque", "gerenciar", u.role);
  const [fiscal, financeiro] = await Promise.all([temModulo(u.empresaId, "fiscal"), temModulo(u.empresaId, "financeiro")]);
  // As notas que chegam sozinhas (Notas recebidas): o módulo fiscal e Financeiro › visualizar
  const comRecebidas = fiscal && pode(u.permissoes, "financeiro", "visualizar", u.role);
  const cuidaDoFiscal = grava && comRecebidas && pode(u.permissoes, "financeiro", "fiscal", u.role);
  const poderes = { gerarCompra: podeImportar, manifestar: cuidaDoFiscal, lancar: grava && financeiro && pode(u.permissoes, "financeiro", "fluxoCaixa", u.role) };
  const [lista, descartes, automatica] = await Promise.all([
    carregarListaNotas(u.empresaId, sp, { comRecebidas }),
    descartesRecentes(u.empresaId),
    comRecebidas ? buscaDasRecebidas(u.empresaId) : null,
  ]);
  const busca = sp.q ?? "";
  const filtrando = !!(busca || lista.situacao || sp.semObra === "1" || sp.data === "entrada");
  const nome = lista.tipo === "NFSE" ? "NFS-e" : comRecebidas ? "NF-e" : "nota";

  return (
    <ListaUrl chave="notas-compra" paramBusca="q" qAtual={busca} navegacao={NAVEGACAO}>
      <div className="space-y-3">
        {doFinanceiro
          ? <Link href="/financeiro/contas-pagar" className="inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink" data-voltar="contas-pagar"><ArrowLeft className="w-4 h-4" /> Contas a pagar</Link>
          : pode(u.permissoes, "estoque", "visualizar", u.role)
            ? <Link href="/estoque" className="inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink"><ArrowLeft className="w-4 h-4" /> Estoque</Link>
            // Quem chega pelo fiscal, sem o Estoque (o contador): o Voltar leva ao Financeiro
            : <Link href="/financeiro" className="inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink" data-voltar="financeiro"><ArrowLeft className="w-4 h-4" /> Financeiro</Link>}
        <TopoListaNotas total={lista.total} podeImportar={podeImportar} doFinanceiro={doFinanceiro} tipo={lista.tipo} ajuda={<Dica texto={AJUDA} rotulo="Notas de compras" lado="direita" />}
          podeAtualizar={cuidaDoFiscal && !!automatica?.busca.ativa} podeReprocessar={cuidaDoFiscal && !!automatica?.busca.ativa && automatica.nfeLigada}
          podeContador={grava && comRecebidas && pode(u.permissoes, "configuracoes", "gerenciar", u.role)}
          entre={automatica && !doFinanceiro && <PainelBusca key="busca" busca={automatica.busca} podeAtivar={cuidaDoFiscal} />}>
        <NotasLista
          linhas={lista.linhas} tipo={lista.tipo} porTipo={lista.porTipo} comRecebidas={comRecebidas} poderes={poderes}
          periodo={lista.periodo} pendentesAntes={lista.pendentesAntes} doFinanceiro={doFinanceiro}
          vazio={filtrando
            ? <SemResultado filtros={["data"]} busca={busca} periodo={lista.periodo.tipo !== "todos"} />
            : lista.periodo.tipo !== "todos"
              ? <SemResultado periodo frase={`Nenhuma ${nome} em ${lista.periodo.rotulo.toLowerCase()}.`} />
              : <PrimeiraVez frase={`Nenhuma ${nome} importada.`} texto="A nota entra pelo XML da NF-e." acao={podeImportar && <AcaoVazio rotulo="Importar NF de compra" href="/estoque/notas?importar=1" />} />}
          paginacao={<PaginacaoUrl total={lista.total} pagina={lista.pagina} porPagina={lista.porPagina} rotulo="notas" />}
        />
        </TopoListaNotas>

        {/* O registro dos descartes: quem descartou, quando e por quê; "Restaurar" reimporta pelo XML guardado */}
        <NotasDescartadas descartes={descartes} podeRestaurar={podeImportar} />
      </div>
    </ListaUrl>
  );
}
