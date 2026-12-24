import { codigoDoProduto } from "@/lib/produtos/codigo";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, Truck, Users } from "lucide-react";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { formatarData, formatarDataHora } from "@/lib/utils";
import { formatarQtd } from "@/lib/estoque/regras";
import { hrefSecaoConfig } from "@/lib/navegacao/configuracoes";
import { controlaEstoqueVeiculo } from "@/lib/estoque/veiculo";
import { estoqueDoVeiculo, veiculosComEstoque, type ItemDoVeiculo } from "@/lib/estoque/veiculos-server";
import { CabecalhoLista } from "@/components/listagem/cabecalho-lista";
import { AbasDaTela } from "@/components/layout/abas-da-tela";
import { TabelaPro } from "@/components/listagem/tabela-pro";
import { StatusPill } from "@/components/ui/status-pill";
import { Dica } from "@/components/ui/dica";
import { TransferirVeiculo, type ProdutoTransferencia } from "@/components/estoque/transferir-veiculo";
import { AcoesVeiculoEstoque } from "@/components/estoque/acoes-veiculo";
import { AcaoVazio } from "@/components/listagem/acao-vazio";
import { PrimeiraVez } from "@/components/ui/sem-dado";

export const metadata: Metadata = { title: "Estoque dos veículos" };
export const dynamic = "force-dynamic";

const ABAS = [{ href: "/estoque", label: "Almoxarifado", exata: true }, { href: "/estoque/veiculos", label: "Veículos" }];
const AJUDA = "O que cada veículo leva: o saldo vem da última contagem aprovada do veículo, mais o que entrou e menos o que foi usado em campo ou voltou ao almoxarifado. Transferir não muda o saldo da empresa.";
const DICA_SEM_CONTAGEM = "Sem contagem aprovada deste veículo: aparece só o que foi registrado nele, entrou menos saiu.";
const vazio = <span className="text-ink-subtle">—</span>;
const qtd = (n: number, un: string) => `${formatarQtd(n)} ${un}`;

/** O saldo no veículo; sem contagem, só o registrado, com o aviso ao lado */
function SaldoDoItem({ i }: { i: ItemDoVeiculo }) {
  if (i.saldo != null) return <>{qtd(i.saldo, i.unidade)}</>;
  return (
    <span className="inline-flex items-center gap-2" title={DICA_SEM_CONTAGEM}>
      {!!i.registrado && qtd(i.registrado, i.unidade)}
      <StatusPill tom="atencao" tamanho="sm">Sem contagem</StatusPill>
    </span>
  );
}

/**
 * Estoque › Veículos (Frente F, item 2): o estoque de cada veículo da empresa e a transferência manual entre o
 * almoxarifado e o veículo. Ver pede Estoque › Visualizar (o middleware já barra a rota); transferir, Estoque ›
 * Gerenciar. Só com "Controlar estoque do veículo" ligado (Configurações › Conferência e estoque).
 */
export default async function EstoqueVeiculosPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const u = (await exigirModuloNaPagina("estoque"))!.user!;
  if (!pode(u.permissoes, "estoque", "visualizar", u.role)) redirect("/sem-permissao");
  const podeTransferir = pode(u.permissoes, "estoque", "gerenciar", u.role);
  const podeInventario = pode(u.permissoes, "estoque", "aprovarContagem", u.role);
  const ligado = await controlaEstoqueVeiculo(u.empresaId);

  if (!ligado) {
    const podeConfigurar = pode(u.permissoes, "configuracoes", "gerenciar", u.role);
    return (
      <div className="space-y-3" data-estoque-veiculos="desligado">
        <CabecalhoLista titulo="Estoque" ajuda={<Dica rotulo="Estoque dos veículos" lado="direita" texto={AJUDA} />} />
        <AbasDaTela abas={ABAS} />
        <div className="card p-6 text-sm text-ink-muted space-y-2">
          <p className="font-medium text-ink">O estoque do veículo está desligado.</p>
          <p>Ligar “Controlar estoque do veículo” mostra o que cada um leva.</p>
          {podeConfigurar && <Link href={hrefSecaoConfig("materiais-campo")} className="text-primary-700 hover:underline" data-ir-preferencias>Abrir Conferência e estoque</Link>}
        </div>
      </div>
    );
  }

  const veiculoId = sp.veiculo;
  if (!veiculoId) {
    const veiculos = await veiculosComEstoque(u.empresaId);
    return (
      <div className="space-y-3" data-estoque-veiculos="lista">
        <CabecalhoLista titulo="Estoque" total={veiculos.length} ajuda={<Dica rotulo="Estoque dos veículos" lado="direita" texto={AJUDA} />} />
        <AbasDaTela abas={ABAS} />
        <div className="card overflow-hidden">
          {veiculos.length === 0 ? (
            <PrimeiraVez frase="Nenhum veículo cadastrado." acao={pode(u.permissoes, "veiculos", "gerenciar", u.role) && <AcaoVazio rotulo="Novo veículo" href="/veiculos/novo" />} />
          ) : (
            <TabelaPro
              tela="estoque-veiculos" colunasNoCabecalho
              atributos={{ "data-tabela-veiculos": true }}
              quebra="md"
              cartoes={
                <ul className="divide-y divide-surface-border" data-cartoes>
                  {veiculos.map((v) => (
                    <li key={v.id} data-veiculo-estoque={v.id} className="flex items-start gap-1 pr-2 hover:bg-surface-alt">
                      <Link href={`/estoque/veiculos?veiculo=${v.id}`} className="min-w-0 flex-1 flex items-start gap-3 pl-4 py-3">
                        <Truck className="w-4 h-4 text-ink-subtle mt-0.5 shrink-0" aria-hidden />
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold text-ink">{v.rotulo}</p>
                          <p className="text-xs text-ink-muted">{v.equipe ?? "Sem equipe"} · {v.produtos} {v.produtos === 1 ? "produto" : "produtos"}{v.semContagem ? ` · ${v.semContagem} sem contagem` : ""}</p>
                          <p className="text-xs text-ink-subtle">Último movimento: {v.ultimoMovimento ? formatarData(v.ultimoMovimento) : "nenhum"}</p>
                        </div>
                      </Link>
                      <div className="py-2 shrink-0"><AcoesVeiculoEstoque id={v.id} rotulo={v.rotulo} podeTransferir={podeTransferir} podeInventario={podeInventario} /></div>
                    </li>
                  ))}
                </ul>
              }
              colunas={[
                { id: "veiculo", titulo: "Veículo", minimo: 200, obrigatoria: true, classe: "truncate" },
                { id: "equipe", titulo: "Equipe", minimo: 140, classe: "truncate" },
                { id: "produtos", titulo: "Produtos", largura: 200 },
                { id: "contagem", titulo: "Última contagem", largura: 140 },
                { id: "movimento", titulo: "Último movimento", largura: 150 },
                { id: "acoes", titulo: "Ações", fixa: true, largura: 104, semTitulo: true, alinhar: "direita", classe: "py-0.5" },
              ]}
              linhas={veiculos.map((v) => ({
                id: v.id,
                atributos: { "data-veiculo-estoque": v.id },
                titulos: { veiculo: v.rotulo, equipe: v.equipe ?? "" },
                celulas: {
                  veiculo: (
                    <span className="min-w-0">
                      <Link href={`/estoque/veiculos?veiculo=${v.id}`} className="font-semibold text-primary-700 hover:underline" data-abrir-veiculo={v.id}>{v.rotulo}</Link>
                      {v.status !== "ATIVO" && <span className="ml-2"><StatusPill tom="previsto" tamanho="sm">{v.status === "INATIVO" ? "Inativo" : "Em manutenção"}</StatusPill></span>}
                    </span>
                  ),
                  equipe: v.equipe ? <span className="text-ink-muted">{v.equipe}</span> : vazio,
                  produtos: (
                    <span className="text-ink-muted">
                      {v.produtos}
                      {v.semContagem > 0 && <span className="ml-2"><StatusPill tom="atencao" tamanho="sm">{v.semContagem} sem contagem</StatusPill></span>}
                    </span>
                  ),
                  contagem: v.ultimaContagem ? formatarData(v.ultimaContagem) : vazio,
                  movimento: v.ultimoMovimento ? formatarData(v.ultimoMovimento) : vazio,
                  acoes: <AcoesVeiculoEstoque id={v.id} rotulo={v.rotulo} podeTransferir={podeTransferir} podeInventario={podeInventario} comBotao />,
                },
              }))}
            />
          )}
        </div>
      </div>
    );
  }

  const estoque = await estoqueDoVeiculo(u.empresaId, veiculoId);
  if (!estoque) redirect("/estoque/veiculos");
  const { veiculo, itens, transferencias } = estoque;
  const noVeiculo = (i?: { saldo: number | null; registrado?: number }) => ({ saldoVeiculo: i?.saldo ?? null, registrado: i?.registrado });
  const produtosIda: ProdutoTransferencia[] = podeTransferir
    ? (await prisma.produto.findMany({
      where: { empresaId: u.empresaId, ativo: true, controlaEstoque: true }, orderBy: { nome: "asc" },
      select: { id: true, codigo: true, sku: true, nome: true, unidade: true, saldo: true },
    })).map((p) => ({ id: p.id, codigo: codigoDoProduto(p), nome: p.nome, unidade: p.unidade, saldoEmpresa: Number(p.saldo), ...noVeiculo(itens.find((i) => i.produtoId === p.id)) }))
    : [];
  const produtosVolta: ProdutoTransferencia[] = itens
    .filter((i) => i.saldo == null || i.saldo > 0)
    .map((i) => ({ id: i.produtoId, codigo: i.codigo, nome: i.nome, unidade: i.unidade, saldoEmpresa: i.saldoEmpresa, ...noVeiculo(i) }));

  return (
    <div className="space-y-3" data-estoque-veiculos="veiculo" data-veiculo={veiculo.id}>
      <Link href="/estoque/veiculos" className="inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink" data-voltar-veiculos><ArrowLeft className="w-4 h-4" /> Todos os veículos</Link>
      <CabecalhoLista
        titulo={veiculo.rotulo} total={itens.length} ajuda={<Dica rotulo="Estoque do veículo" lado="direita" texto={AJUDA} />}
        novo={podeTransferir ? <TransferirVeiculo abertoAoEntrar={sp.transferir === "1"} veiculoId={veiculo.id} rotuloVeiculo={veiculo.placa} produtosIda={produtosIda} produtosVolta={produtosVolta} /> : null}
      />
      <p className="text-sm text-ink-muted -mt-1 inline-flex items-center gap-1.5" data-equipe-veiculo><Users className="w-4 h-4 text-ink-subtle" aria-hidden />{veiculo.equipe ?? "Sem equipe"}</p>

      <div className="card overflow-hidden">
        {itens.length === 0 ? (
          <PrimeiraVez frase="Nenhum material neste veículo." acao={podeTransferir && <TransferirVeiculo veiculoId={veiculo.id} rotuloVeiculo={veiculo.placa} produtosIda={produtosIda} produtosVolta={produtosVolta} />} />
        ) : (
          <TabelaPro
            tela="estoque-veiculo-itens" colunasNoCabecalho
            atributos={{ "data-tabela-itens-veiculo": true }}
            quebra="md"
            cartoes={
              <ul className="divide-y divide-surface-border" data-cartoes>
                {itens.map((i) => (
                  <li key={i.produtoId} className="px-4 py-3" data-item-veiculo={i.produtoId}>
                    <div className="flex items-start justify-between gap-3">
                      <Link href={`/estoque/${i.produtoId}`} className="min-w-0 font-medium text-ink hover:underline">{i.nome}</Link>
                      <span className="shrink-0 font-semibold tabular-nums" data-saldo-veiculo><SaldoDoItem i={i} /></span>
                    </div>
                    <p className="text-xs text-ink-muted mt-1">Entrou {qtd(i.entrou, i.unidade)} · Saiu {qtd(i.saiu, i.unidade)}{i.contadoEm ? ` · Contado em ${formatarData(i.contadoEm)}` : ""}</p>
                  </li>
                ))}
              </ul>
            }
            colunas={[
              { id: "produto", titulo: "Produto", minimo: 220, obrigatoria: true, classe: "truncate" },
              { id: "saldo", titulo: "No veículo", alinhar: "direita", largura: 190, obrigatoria: true },
              { id: "entrou", titulo: "Entrou", alinhar: "direita", largura: 110, dica: "Depois da última contagem: transferido do almoxarifado e carregado pelo app" },
              { id: "saiu", titulo: "Saiu", alinhar: "direita", largura: 110, dica: "Depois da última contagem: usado em campo e devolvido ao almoxarifado" },
              { id: "contado", titulo: "Contado em", largura: 120 },
              { id: "empresa", titulo: "Saldo da empresa", alinhar: "direita", largura: 140, dica: "O saldo do produto na empresa (almoxarifado e veículos juntos)" },
            ]}
            linhas={itens.map((i) => ({
              id: i.produtoId,
              atributos: { "data-item-veiculo": i.produtoId },
              titulos: { produto: i.nome },
              celulas: {
                produto: (
                  <span className="min-w-0">
                    <Link href={`/estoque/${i.produtoId}`} className="text-ink hover:underline">{i.codigo != null && <span className="text-ink-subtle">{i.codigo} · </span>}{i.nome}</Link>
                    {!i.ativo && <span className="ml-2"><StatusPill tom="previsto" tamanho="sm">Inativo</StatusPill></span>}
                  </span>
                ),
                saldo: <span className="font-semibold tabular-nums" data-saldo-veiculo><SaldoDoItem i={i} /></span>,
                entrou: <span className="tabular-nums text-ink-muted">{qtd(i.entrou, i.unidade)}</span>,
                saiu: <span className="tabular-nums text-ink-muted">{qtd(i.saiu, i.unidade)}</span>,
                contado: i.contadoEm ? formatarData(i.contadoEm) : vazio,
                empresa: <span className="tabular-nums text-ink-muted">{qtd(i.saldoEmpresa, i.unidade)}</span>,
              },
            }))}
          />
        )}
      </div>

      <section className="card overflow-hidden" data-transferencias-veiculo>
        <h2 className="px-4 py-3 text-sm font-semibold text-ink border-b border-surface-border">Últimas transferências</h2>
        {transferencias.length === 0 ? (
          <PrimeiraVez compacto frase="Nenhuma transferência feita." />
        ) : (
          <ul className="divide-y divide-surface-border">
            {transferencias.map((t) => (
              <li key={t.id} className="px-4 py-2.5 flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-sm" data-transferencia={t.id} data-sentido-transferencia={t.sentido}>
                <span className={t.sentido === "PARA_VEICULO" ? "font-semibold text-primary-700 tabular-nums" : "font-semibold text-ink tabular-nums"}>
                  {t.sentido === "PARA_VEICULO" ? "+" : "−"}{qtd(t.quantidade, t.unidade)}
                </span>
                <span className="text-ink min-w-0 truncate">{t.produto}</span>
                <span className="text-xs text-ink-muted">{t.sentido === "PARA_VEICULO" ? "Almoxarifado → veículo" : "Veículo → almoxarifado"} · {t.origem === "APP" ? "Carregado no app" : "Manual"}</span>
                <span className="text-xs text-ink-subtle sm:ml-auto">{formatarDataHora(t.criadoEm)}{t.por ? ` · ${t.por}` : ""}</span>
                {t.observacao && <span className="basis-full text-xs text-ink-muted">{t.observacao}</span>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
