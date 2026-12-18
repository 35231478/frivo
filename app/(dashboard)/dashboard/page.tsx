import type { Metadata } from "next";
import { cookies } from "next/headers";
import { ConviteNotificacoes } from "@/components/push/convite-notificacoes";
import { auth } from "@/lib/auth";
import { pode, type Permissoes } from "@/lib/permissoes";
import { aplicarPreferencia, blocosPermitidos, COOKIE_DASHBOARD, FONTES_VENCIMENTOS, larguraNaGrade, lerPreferencia, type BlocoId } from "@/lib/dashboard/blocos";
import { carregarBlocos, type DadosBloco } from "@/lib/dashboard/visao-geral-server";
import { COOKIE_OCULTAR_VALORES, HREF_NOVO, valoresOcultos, type ItemNovo } from "@/lib/dashboard/visao-geral";
import { empresaTemModulo } from "@/lib/modulos/catalogo";
import { modulosDesligados } from "@/lib/modulos/servidor";
import { PersonalizarDashboard } from "@/components/dashboard/personalizar-dashboard";
import { BlocoComErro } from "@/components/dashboard/ui";
import { BotaoOcultarValores, ValoresDoPainel } from "@/components/dashboard/valores";
import { NovoRegistro } from "@/components/dashboard/novo-registro";
import {
  SecaoEquipe, SecaoFaturamento, SecaoFluxo, SecaoHoje, SecaoReceberPagar, SecaoSaldo, SecaoVencimentos,
} from "@/components/dashboard/secoes";
import { DestaqueImplantacao } from "@/components/dashboard/destaque-implantacao";
import { carregarImplantacao } from "@/lib/implantacao/servidor";
import { destaqueNoPainel } from "@/lib/implantacao/etapas";

export const metadata: Metadata = { title: "Painel" };

/** A largura na grade de 6 colunas do computador (classes escritas por inteiro, para o Tailwind achá-las) */
const SPAN = { 2: "lg:col-span-2", 3: "lg:col-span-3", 4: "lg:col-span-4", 6: "lg:col-span-6" } as const;

/** As seções que mostram R$: sem nenhuma delas, o "Ocultar valores" não aparece */
const COM_VALORES: BlocoId[] = ["receber-pagar", "saldo", "fluxo", "faturamento"];

/**
 * O Painel (Visão geral), 18/12: a hierarquia da Visão Geral do Conta Azul. No topo, o título, "Personalizar",
 * "Ocultar valores" e o "Novo"; depois uma faixa por assunto (lib/dashboard/blocos). Sem frase explicativa e sem ponto
 * colorido: a cor fica só nos valores. Quem não tem o financeiro vê só a parte operacional.
 */
export default async function DashboardPage() {
  const session = await auth();
  const user = session!.user!;
  const permissoes = user.permissoes as Permissoes;
  const podeVer = (modulo: string, acao: string = "visualizar") => pode(permissoes, modulo, acao as never, user.role);
  const jar = await cookies();

  // Seções que o perfil pode ver, na ordem/visibilidade escolhidas pelo usuário (cookie deste navegador). Os módulos
  // que a empresa desligou somem do painel (que é núcleo) junto com o menu
  const pref = lerPreferencia(jar.get(COOKIE_DASHBOARD)?.value);
  // Implantação em destaque até 100% — só para quem configura a empresa. Se a contagem falhar, o painel segue sem ela
  const podeConfigurar = podeVer("configuracoes", "gerenciar");
  const implantacaoP = podeConfigurar ? carregarImplantacao(user.empresaId).catch(() => null) : Promise.resolve(null);
  const desligados = await modulosDesligados(user.empresaId);
  const temModulo = (m: string) => empresaTemModulo(desligados, m);
  const { todos, visiveis } = aplicarPreferencia(blocosPermitidos(permissoes, user.role, desligados), pref);
  const fontesVencimento = new Set(FONTES_VENCIMENTOS.filter((m) => podeVer(m) && temModulo(m)));

  // Só consulta o que vai aparecer; uma seção com erro não derruba a página
  const [dados, implantacao] = await Promise.all([
    carregarBlocos(visiveis.map((b) => b.id), { empresaId: user.empresaId, podeVer, quem: user, fontesVencimento }),
    implantacaoP,
  ]);

  // O que o perfil pode criar (as mesmas exigências das telas de cadastro)
  const fin = temModulo("financeiro") && podeVer("financeiro");
  const podeCriar: Record<ItemNovo, boolean> = {
    os: podeVer("ordens", "criar"),
    orcamento: temModulo("orcamentos") && podeVer("orcamentos", "criar"),
    receber: fin && podeVer("financeiro", "contasReceber"),
    pagar: fin && podeVer("financeiro", "fluxoCaixa"),
  };
  const itensNovo = (Object.keys(podeCriar) as ItemNovo[]).filter((k) => podeCriar[k]);
  const acao = (k: ItemNovo, rotulo: string) => (podeCriar[k] ? { rotulo, href: HREF_NOVO[k] } : null);
  const largura = larguraNaGrade(visiveis);

  function renderizar(id: BlocoId) {
    const d = dados[id];
    const titulo = todos.find((b) => b.id === id)!.titulo;
    if (!d || "erro" in d) return <BlocoComErro id={id} titulo={titulo} />;
    switch (id) {
      case "receber-pagar": return <SecaoReceberPagar d={d as DadosBloco["receber-pagar"]} novaReceita={acao("receber", "Nova receita")} novaDespesa={acao("pagar", "Nova despesa")} />;
      case "hoje": return <SecaoHoje d={d as DadosBloco["hoje"]} novaOs={acao("os", "Nova OS")} />;
      case "saldo": return <SecaoSaldo d={d as DadosBloco["saldo"]} verExtrato={podeVer("financeiro", "fluxoCaixa")} />;
      case "fluxo": return <SecaoFluxo d={d as DadosBloco["fluxo"]} />;
      case "faturamento": return <SecaoFaturamento d={d as DadosBloco["faturamento"]} />;
      case "equipe": return <SecaoEquipe d={d as DadosBloco["equipe"]} className="h-full" />;
      case "vencimentos": return <SecaoVencimentos d={d as DadosBloco["vencimentos"]} />;
    }
  }

  return (
    <ValoresDoPainel usuarioId={user.id} iniciais={valoresOcultos(jar.get(COOKIE_OCULTAR_VALORES)?.value, user.id)}>
      <div className="max-w-6xl mx-auto space-y-6" data-visao-geral>
        {/* As faixas finas do topo: o convite dos avisos (some depois de ativar) e a implantação até 100% */}
        <div className="space-y-2 empty:hidden">
          <ConviteNotificacoes />
          {destaqueNoPainel(podeConfigurar, implantacao?.progresso) && <DestaqueImplantacao progresso={implantacao!.progresso} />}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-xl font-medium text-ink" data-painel-titulo>Visão geral</h1>
          <div className="flex flex-wrap items-center gap-2">
            {todos.length > 0 && (
              <PersonalizarDashboard
                blocos={todos.map((b) => ({ id: b.id, titulo: b.titulo, descricao: b.descricao }))}
                ocultosIniciais={pref.ocultos.filter((id) => todos.some((b) => b.id === id))}
              />
            )}
            {visiveis.some((b) => COM_VALORES.includes(b.id)) && <BotaoOcultarValores />}
            <NovoRegistro itens={itensNovo} />
          </div>
        </div>

        {visiveis.length === 0 ? (
          <p className="bg-white rounded-card border border-surface-border p-10 text-center text-sm text-ink-muted">
            {todos.length === 0
              ? "Seu perfil de acesso ainda não libera nenhum módulo. Fale com o administrador."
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
