import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { pode, type Permissoes } from "@/lib/permissoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { empresaTemModulo } from "@/lib/modulos/catalogo";
import { modulosDesligados } from "@/lib/modulos/servidor";
import { aplicarPreferencia, blocosPermitidos, COOKIE_PAINEL, larguraNaGrade, lerPreferencia, type BlocoId } from "@/lib/dashboard/blocos";
import { carregarBlocos, dadosSaldoPrevisto, type DadosBloco } from "@/lib/dashboard/visao-geral-server";
import { COOKIE_OCULTAR_VALORES, HREF_NOVO, valoresOcultos, type ItemNovo } from "@/lib/dashboard/visao-geral";
import { CHAVE_PREFERENCIA_PAINEL, lerPreferenciaPainel } from "@/lib/dashboard/preferencia-painel";
import { hrefFluxoMensal } from "@/lib/financeiro/fluxo-mensal";
import { TITULO_VENDAS_CLIENTES, TITULO_VENDAS_VENDEDORES, URL_VENDAS_CLIENTES, URL_VENDAS_VENDEDORES } from "@/lib/financeiro/vendas-relatorios";
import { prisma } from "@/lib/prisma";
import { hojeBR } from "@/lib/periodo";
import { PersonalizarDashboard } from "@/components/dashboard/personalizar-dashboard";
import { BlocoComErro } from "@/components/dashboard/ui";
import { BotaoOcultarValores, ValoresDoPainel } from "@/components/dashboard/valores";
import { SaldoPrevisto, SecaoFaturamento, SecaoFluxo, SecaoReceberPagar, SecaoSaldo } from "@/components/dashboard/secoes";
import { SecaoInadimplentes } from "@/components/dashboard/secao-inadimplentes";

export const metadata: Metadata = { title: "Painel financeiro" };

/** A largura na grade de 6 colunas do computador (classes escritas por inteiro, para o Tailwind achá-las) */
const SPAN = { 2: "lg:col-span-2", 3: "lg:col-span-3", 4: "lg:col-span-4", 6: "lg:col-span-6" } as const;

/**
 * O PAINEL FINANCEIRO (correção do Edione, 18/12): a Visão geral do Conta Azul. A receber e A pagar (vencidos, vencem
 * hoje e restante do mês), Saldo em contas, Fluxo de caixa diário e Faturamento, com "Ocultar valores" e o "Novo"
 * (receita e despesa). Os cards antigos saíram: o que eles mostravam continua nas listas que cada número abre.
 */
export default async function FinanceiroDashboardPage() {
  const session = await exigirModuloNaPagina("financeiro");
  const user = session.user;
  const permissoes = user.permissoes as Permissoes;
  if (!pode(permissoes, "financeiro", "visualizar", user.role)) redirect("/sem-permissao");
  const podeVer = (modulo: string, acao: string = "visualizar") => pode(permissoes, modulo, acao as never, user.role);
  const [jar, desligados, daConta] = await Promise.all([
    cookies(), modulosDesligados(user.empresaId),
    // As escolhas guardadas na conta (valores ocultos e lado); se a leitura falhar, vale o padrão
    prisma.preferenciaUsuario.findUnique({ where: { usuarioId_chave: { usuarioId: user.id, chave: CHAVE_PREFERENCIA_PAINEL } }, select: { valor: true } }).catch(() => null),
  ]);
  const escolhas = lerPreferenciaPainel(daConta?.valor);

  // Seções que o perfil pode ver, na ordem/visibilidade escolhidas pelo usuário (cookie deste navegador)
  const pref = lerPreferencia(jar.get(COOKIE_PAINEL.financeiro)?.value);
  const { todos, visiveis, ocultos } = aplicarPreferencia(blocosPermitidos("financeiro", permissoes, user.role, desligados), pref);
  const [dados, previsto] = await Promise.all([
    carregarBlocos(visiveis.map((b) => b.id), { empresaId: user.empresaId, podeVer, quem: user }),
    // O saldo previsto pede a permissão da tela que ele abre; se a conta falhar, o painel segue sem ele
    podeVer("financeiro", "fluxoCaixa") ? dadosSaldoPrevisto(user.empresaId).catch((err) => { console.error("[painel] saldo previsto", err); return null; }) : null,
  ]);

  // O que o perfil pode criar (as mesmas exigências das telas de cadastro). O perfil somente leitura
  // (Contador) não cria nada: os atalhos somem.
  const gravaAqui = !user.somenteLeitura;
  const podeCriar: Partial<Record<ItemNovo, boolean>> = {
    receber: podeVer("financeiro", "contasReceber") && gravaAqui,
    pagar: podeVer("financeiro", "fluxoCaixa") && gravaAqui,
    // Como no Conta Azul, o bloco A receber cria a venda; sem Orçamentos no plano ou no perfil, cria a receita
    // (a venda já nasce aprovada: pede também Orçamentos › Aprovar)
    venda: podeVer("orcamentos", "criar") && podeVer("orcamentos", "aprovar") && empresaTemModulo(desligados, "orcamentos") && gravaAqui,
  };
  const acao = (k: ItemNovo, rotulo: string) => (podeCriar[k] ? { rotulo, href: HREF_NOVO[k] } : null);
  const largura = larguraNaGrade(visiveis);
  // O A faturar abre a lista de orçamentos: só com a permissão dela e o módulo ligado
  const verOrcamentos = podeVer("orcamentos") && empresaTemModulo(desligados, "orcamentos");

  // O menu ⋮ dos gráficos: os relatórios que detalham cada um, com a mesma permissão da tela de Relatórios
  const relatorios = {
    fluxo: podeVer("financeiro", "fluxoCaixa") ? [
      { id: "fluxo-diario", rotulo: "Ver relatório", href: "/financeiro/fluxo-caixa" },
      { id: "fluxo-mensal", rotulo: "Fluxo de caixa mensal", href: hrefFluxoMensal(Number(hojeBR().slice(0, 4))) },
    ] : [],
    // A Nova fatura no menu: o título do gráfico fica só com o nome e o ⋮, como no Conta Azul (a permissão da tela dela)
    vendas: [...(podeVer("financeiro", "medicoes") && gravaAqui ? [{ id: "nova-fatura", rotulo: "Nova fatura", href: "/financeiro/faturas/nova" }] : []), ...(podeVer("financeiro", "contasReceber") ? [
      { id: "vendas-clientes", rotulo: TITULO_VENDAS_CLIENTES, href: URL_VENDAS_CLIENTES },
      { id: "vendas-vendedores", rotulo: TITULO_VENDAS_VENDEDORES, href: URL_VENDAS_VENDEDORES },
    ] : [])],
  };

  function renderizar(id: BlocoId) {
    const d = dados[id];
    const titulo = todos.find((b) => b.id === id)!.titulo;
    if (!d || "erro" in d) return <BlocoComErro id={id} titulo={titulo} />;
    switch (id) {
      case "inadimplentes": return <SecaoInadimplentes d={d as DadosBloco["inadimplentes"]} />;
      case "receber-pagar": return (
        <SecaoReceberPagar d={d as DadosBloco["receber-pagar"]} novaReceita={acao("venda", "Nova venda") ?? acao("receber", "Nova receita")} novaDespesa={acao("pagar", "Nova despesa")} verOrcamentos={verOrcamentos} lado={escolhas.lado}
          // Como no Conta Azul: o relatório das duas listas, à direita, acima de A receber e A pagar
          relatorio={
            <Link href="/financeiro/relatorios/relacao-contas" data-relacao-contas
              className="inline-flex items-center px-3 max-sm:px-2.5 py-1.5 rounded-lg border border-surface-border bg-white text-sm text-ink hover:bg-surface-alt transition-colors">
              <span>Relação de contas<span className="max-sm:sr-only"> a receber/pagar</span></span>
            </Link>
          } />
      );
      case "saldo": return <SecaoSaldo d={d as DadosBloco["saldo"]} verExtrato={podeVer("financeiro", "fluxoCaixa")}
        podeCadastrar={gravaAqui && (podeVer("financeiro", "fluxoCaixa") || podeVer("configuracoes", "gerenciar"))} />;
      case "fluxo": return <SecaoFluxo d={d as DadosBloco["fluxo"]} menu={relatorios.fluxo} />;
      // Os números abrem a Relação de vendas (a mesma soma), com a permissão da seção: Financeiro › Contas a receber
      case "faturamento": return <SecaoFaturamento d={d as DadosBloco["faturamento"]} menu={relatorios.vendas} />;
      default: return null;
    }
  }

  return (
    <ValoresDoPainel usuarioId={user.id} iniciais={escolhas.ocultarValores ?? valoresOcultos(jar.get(COOKIE_OCULTAR_VALORES)?.value, user.id)}>
      <div className="space-y-4" data-visao-geral data-painel="financeiro">
        {/* No computador, o saldo previsto fica na linha do título; sem largura e no celular, na linha de baixo */}
        <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
          <h1 className="text-xl font-medium text-ink" data-painel-titulo>Painel financeiro</h1>
          {previsto && <div className="max-xl:order-last max-xl:basis-full"><SaldoPrevisto d={previsto} /></div>}
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {todos.length > 0 && (
              <PersonalizarDashboard painel="financeiro"
                blocos={todos.map((b) => ({ id: b.id, titulo: b.titulo, descricao: b.descricao }))}
                ocultosIniciais={ocultos}
              />
            )}
            {visiveis.length > 0 && <BotaoOcultarValores />}
          </div>
        </div>

        {visiveis.length === 0 ? (
          <p className="bg-white rounded-card border border-surface-border p-10 text-center text-sm text-ink-muted">
            {todos.length === 0
              ? "Seu perfil de acesso ainda não libera nenhuma parte do financeiro. Fale com o administrador."
              : "Todas as seções estão ocultas. Use “Personalizar” para escolher o que ver."}
          </p>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-6 gap-5" data-dashboard-blocos>
            {visiveis.map((b) => (
              <div key={b.id} className={`min-w-0 ${SPAN[largura.get(b.id) ?? 6]}${b.id === "saldo" ? " max-lg:order-first" : ""}`} data-secao={b.id}>{renderizar(b.id)}</div>
            ))}
          </div>
        )}
      </div>
    </ValoresDoPainel>
  );
}
