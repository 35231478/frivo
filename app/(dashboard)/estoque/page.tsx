import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { temModulo } from "@/lib/modulos/servidor";
import { podeVerProdutos } from "@/lib/estoque/produtos-acesso";
import { pode } from "@/lib/permissoes";
import { PERMISSOES_EXPORTACAO, temRequisito } from "@/lib/importacao/servidor";
import { CADASTROS } from "@/lib/cadastros/registro";
import { LABEL_USO, USOS } from "@/lib/estoque/categoria";
import { usuarioVeCustoDeCompra } from "@/lib/estoque/custo-acesso";
import { FILTROS_SITUACAO, listarEstoque, SEM_CATEGORIA } from "@/lib/estoque/servidor";
import { ListaEstoque } from "@/components/estoque/lista-estoque";
import { AbasDaTela } from "@/components/layout/abas-da-tela";
import { ativoOuEscolhido, opcaoDoFiltro } from "@/lib/listagem/ativo-ou-escolhido";

export const metadata: Metadata = { title: "Situação de estoque" };

/**
 * SITUAÇÃO DE ESTOQUE, como no Conta Azul: o disponível, o reservado e o custo de cada produto que controla estoque (o
 * saldo é o cache da soma do razão). O acesso à rota já é barrado no middleware (Estoque › visualizar).
 */
export default async function EstoquePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const u = (await exigirModuloNaPagina("estoque")).user;
  // Custo médio: só para quem pode ver custo de compra (para os outros a coluna nem existe e o dado nem é calculado)
  const veCusto = usuarioVeCustoDeCompra(u);
  const [lista, categorias, comCompras] = await Promise.all([
    listarEstoque(u.empresaId, sp, { comCusto: veCusto, abaPadrao: "disponivel" }),
    prisma.categoriaProduto.findMany({ where: { empresaId: u.empresaId, ...ativoOuEscolhido(sp.categoria) }, orderBy: { nome: "asc" }, select: { id: true, nome: true, ativo: true } }),
    temModulo(u.empresaId, "compras"),
  ]);
  const { itens, total, pagina, porPagina, busca, contagemAbas, contagemSituacao, abaPadrao, totais, locais, local } = lista;
  return (
    <ListaEstoque
      itens={itens} total={total} pagina={pagina} porPagina={porPagina} busca={busca} contagemAbas={contagemAbas} abaPadrao={abaPadrao} totais={totais}
      deRelatorios={sp.voltar === "relatorios"} alertas={contagemSituacao} locais={locais} local={local} veCusto={veCusto}
      podeLancar={pode(u.permissoes, "estoque", "gerenciar", u.role)}
      podeComprar={comCompras && pode(u.permissoes, "compras", "gerenciar", u.role)}
      podeInventario={pode(u.permissoes, "estoque", "aprovarContagem", u.role)}
      podeExportar={temRequisito(PERMISSOES_EXPORTACAO.estoque, u.permissoes, u.role)}
      podeCadastrar={temRequisito(CADASTROS.produtos.permissoes.criar, u.permissoes, u.role)}
      hrefCadastro={podeVerProdutos(u.permissoes, u.role) ? "/estoque/produtos" : null}
      situacoes={Object.entries(FILTROS_SITUACAO).map(([value, label]) => ({ value, label }))}
      usos={USOS.map((value) => ({ value, label: LABEL_USO[value] }))}
      categorias={[...categorias.map((c) => opcaoDoFiltro(c.id, c.nome, c.ativo)), ...(categorias.length ? [{ value: SEM_CATEGORIA, label: "Sem categoria" }] : [])]}
      // Com o estoque do veículo ligado, a outra aba é o estoque de cada veículo
      abasDaTela={locais.some((l) => l.tipo === "VEICULO") ? <AbasDaTela key="abas" abas={[{ href: "/estoque", label: "Almoxarifado", exata: true }, { href: "/estoque/veiculos", label: "Veículos" }]} /> : undefined}
    />
  );
}
