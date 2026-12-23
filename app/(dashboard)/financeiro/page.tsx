import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { pode, type Permissoes } from "@/lib/permissoes";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { empresaTemModulo } from "@/lib/modulos/catalogo";
import { modulosDesligados } from "@/lib/modulos/servidor";
import { aplicarPreferencia, blocosPermitidos, COOKIE_PAINEL, larguraNaGrade, lerPreferencia, type BlocoId } from "@/lib/dashboard/blocos";
import { carregarBlocos, type DadosBloco } from "@/lib/dashboard/visao-geral-server";
import { COOKIE_OCULTAR_VALORES, HREF_NOVO, valoresOcultos, type ItemNovo } from "@/lib/dashboard/visao-geral";
import { PersonalizarDashboard } from "@/components/dashboard/personalizar-dashboard";
import { BlocoComErro } from "@/components/dashboard/ui";
import { BotaoOcultarValores, ValoresDoPainel } from "@/components/dashboard/valores";
import { SecaoFaturamento, SecaoFluxo, SecaoReceberPagar, SecaoSaldo } from "@/components/dashboard/secoes";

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
  const [jar, desligados] = await Promise.all([cookies(), modulosDesligados(user.empresaId)]);

  // Seções que o perfil pode ver, na ordem/visibilidade escolhidas pelo usuário (cookie deste navegador)
  const pref = lerPreferencia(jar.get(COOKIE_PAINEL.financeiro)?.value);
  const { todos, visiveis } = aplicarPreferencia(blocosPermitidos("financeiro", permissoes, user.role, desligados), pref);
  const dados = await carregarBlocos(visiveis.map((b) => b.id), { empresaId: user.empresaId, podeVer, quem: user });

  // O que o perfil pode criar (as mesmas exigências das telas de cadastro). O perfil somente leitura
  // (Contador) não cria nada: os atalhos somem.
  const gravaAqui = !user.somenteLeitura;
  const podeCriar: Partial<Record<ItemNovo, boolean>> = {
    receber: podeVer("financeiro", "contasReceber") && gravaAqui,
    pagar: podeVer("financeiro", "fluxoCaixa") && gravaAqui,
  };
  const acao = (k: ItemNovo, rotulo: string) => (podeCriar[k] ? { rotulo, href: HREF_NOVO[k] } : null);
  // Como o "+ Nova venda" do Conta Azul, em cima do gráfico de vendas (a mesma permissão da tela da Nova fatura)
  const novaFatura = podeVer("financeiro", "medicoes") && gravaAqui ? { rotulo: "Nova fatura", href: "/financeiro/faturas/nova" } : null;
  const largura = larguraNaGrade(visiveis);
  // O A faturar abre a lista de orçamentos: só com a permissão dela e o módulo ligado
  const verOrcamentos = podeVer("orcamentos") && empresaTemModulo(desligados, "orcamentos");

  function renderizar(id: BlocoId) {
    const d = dados[id];
    const titulo = todos.find((b) => b.id === id)!.titulo;
    if (!d || "erro" in d) return <BlocoComErro id={id} titulo={titulo} />;
    switch (id) {
      case "receber-pagar": return (
        <>
          {/* Como no Conta Azul: o relatório das duas listas, à direita, acima de A receber e A pagar */}
          <div className="flex justify-end mb-2">
            <Link href="/financeiro/relatorios/relacao-contas" data-relacao-contas
              className="inline-flex items-center px-3 py-1.5 rounded-lg border border-surface-border bg-white text-sm text-ink hover:bg-surface-alt transition-colors">
              Relação de contas a receber/pagar
            </Link>
          </div>
          <SecaoReceberPagar d={d as DadosBloco["receber-pagar"]} novaReceita={acao("receber", "Nova receita")} novaDespesa={acao("pagar", "Nova despesa")} verOrcamentos={verOrcamentos} />
        </>
      );
      case "saldo": return <SecaoSaldo d={d as DadosBloco["saldo"]} verExtrato={podeVer("financeiro", "fluxoCaixa")} />;
      case "fluxo": return <SecaoFluxo d={d as DadosBloco["fluxo"]} />;
      // A barra abre a Visão de competência (a mesma soma) para quem a vê: Financeiro › Fluxo de caixa
      case "faturamento": return <SecaoFaturamento d={d as DadosBloco["faturamento"]} naCompetencia={podeVer("financeiro", "fluxoCaixa")} novaFatura={novaFatura} />;
      default: return null;
    }
  }

  return (
    <ValoresDoPainel usuarioId={user.id} iniciais={valoresOcultos(jar.get(COOKIE_OCULTAR_VALORES)?.value, user.id)}>
      <div className="space-y-6" data-visao-geral data-painel="financeiro">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-xl font-medium text-ink" data-painel-titulo>Painel financeiro</h1>
          <div className="flex flex-wrap items-center gap-2">
            {todos.length > 0 && (
              <PersonalizarDashboard painel="financeiro"
                blocos={todos.map((b) => ({ id: b.id, titulo: b.titulo, descricao: b.descricao }))}
                ocultosIniciais={pref.ocultos.filter((id) => todos.some((b) => b.id === id))}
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
          <div className="grid grid-cols-1 lg:grid-cols-6 gap-x-5 gap-y-7" data-dashboard-blocos>
            {visiveis.map((b) => (
              <div key={b.id} className={`min-w-0 ${SPAN[largura.get(b.id) ?? 6]}`} data-secao={b.id}>{renderizar(b.id)}</div>
            ))}
          </div>
        )}
      </div>
    </ValoresDoPainel>
  );
}
