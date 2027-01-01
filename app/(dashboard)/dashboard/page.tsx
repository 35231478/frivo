import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ConviteNotificacoes } from "@/components/push/convite-notificacoes";
import { exigirSessao } from "@/lib/acesso/exigir-sessao";
import { pode, type Permissoes } from "@/lib/permissoes";
import {
  algumaTelaLiberada, aplicarPreferencia, blocosPermitidos, COOKIE_PAINEL, diaPrimeiro, FONTES_VENCIMENTOS, larguraNaGrade, lerPreferencia, soEstoque, soFinanceiro, trataSolicitacoes, veFonte, type BlocoId,
} from "@/lib/dashboard/blocos";
import { carregarBlocos, type DadosBloco } from "@/lib/dashboard/visao-geral-server";
import { atividadesDoDia, lerDia } from "@/lib/operacao/atividades-do-dia-server";
import { hojeBR } from "@/lib/periodo";
import { empresaTemModulo } from "@/lib/modulos/catalogo";
import { modulosDesligados } from "@/lib/modulos/servidor";
import { PersonalizarDashboard } from "@/components/dashboard/personalizar-dashboard";
import { BlocoComErro } from "@/components/dashboard/ui";
import { SecaoAtencao, SecaoEquipe, SecaoVencimentos } from "@/components/dashboard/secoes";
import { AtualizarSozinha } from "@/components/dashboard/atualizar-sozinha";
import { papelNoAtendimento } from "@/lib/whatsapp/atendimento";
import { horaBR } from "@/lib/fuso";
import { SecaoOperacao } from "@/components/dashboard/operacao-dia";
import { DestaqueImplantacao } from "@/components/dashboard/destaque-implantacao";
import { carregarImplantacao } from "@/lib/implantacao/servidor";
import { destaqueNoPainel } from "@/lib/implantacao/etapas";
import { PrimeirosPassos } from "@/components/dashboard/primeiros-passos";
import { carregarPrimeirosPassos, empresaComecouAgora } from "@/lib/implantacao/primeiros-passos-servidor";
import { ResumoDeHoje } from "@/components/dashboard/resumo-de-hoje";
import { SuaSemana } from "@/components/ia/sua-semana";
import { iaNoTopo, MODULO_IA } from "@/lib/ia/ferramentas";
import { PERGUNTAS_INICIO } from "@/lib/ia/entrada-inicio";
import { filtroOrdens } from "@/lib/escopo/proprios";
import { CampoPerguntaIA } from "@/components/dashboard/campo-pergunta-ia";
import { CartoesRecentes } from "@/components/recentes/cartoes-recentes";
import { listarRecentes } from "@/lib/recentes/servidor";
import { RECENTES_NO_INICIO } from "@/lib/recentes/regras";
import { SecaoMinhasVendas } from "@/components/dashboard/minhas-vendas";
import { minhasVendas, vendeNoInicio } from "@/lib/orcamentos/minhas-vendas-server";
import { inicioMesBR, partesBR } from "@/lib/fuso";
import { nomeMes } from "@/lib/utils";
import { linhaDoInicio } from "@/lib/dashboard/operacao-dia";

export const metadata: Metadata = { title: "Início" };

/** A largura na grade de 6 colunas do computador (classes escritas por inteiro, para o Tailwind achá-las) */
/** No celular, quem está em campo e quem atrasou vêm antes da lista do dia; no computador, a ordem de sempre */
const ORDEM_CELULAR: Partial<Record<BlocoId, string>> = { atencao: "max-lg:order-1", equipe: "max-lg:order-2", operacao: "max-lg:order-3", vencimentos: "max-lg:order-4" };
/** Quem atende e não tem o financeiro: a lista do dia vem antes da equipe */
const ORDEM_CELULAR_DIA: typeof ORDEM_CELULAR = { ...ORDEM_CELULAR, operacao: "max-lg:order-2", equipe: "max-lg:order-3" };
const SPAN = { 2: "lg:col-span-2", 3: "lg:col-span-3", 4: "lg:col-span-4", 6: "lg:col-span-6" } as const;

/**
 * O INÍCIO do operacional (correção do Edione, 18/12: o Início do Field, sem valor em dinheiro). No topo, "Precisa da sua
 * atenção"; depois "Operação do dia", "Equipe hoje" e "Vence nos próximos dias", no padrão visual do Painel financeiro
 * (a Visão geral do Conta Azul). O "Novo" cria OS e orçamento. Quem só tem o financeiro abre direto no Painel
 * financeiro (/financeiro), e quem só cuida do estoque, na Situação de estoque (/estoque).
 */
export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ dia?: string }> }) {
  const session = await exigirSessao();
  const user = session.user;
  const permissoes = user.permissoes as Permissoes;
  const podeVer = (modulo: string, acao: string = "visualizar") => pode(permissoes, modulo, acao as never, user.role);
  const [jar, sp, desligados] = await Promise.all([cookies(), searchParams, modulosDesligados(user.empresaId)]);
  if (soFinanceiro(permissoes, user.role, desligados)) redirect("/financeiro");
  if (soEstoque(permissoes, user.role, desligados)) redirect("/estoque");
  const temModulo = (m: string) => empresaTemModulo(desligados, m);

  // Seções que o perfil pode ver, na ordem/visibilidade escolhidas pelo usuário (cookie deste navegador). Os módulos
  // que a empresa desligou somem do painel (que é núcleo) junto com o menu
  const pref = lerPreferencia(jar.get(COOKIE_PAINEL.operacional)?.value);
  // Implantação em destaque até 100% — só para quem configura a empresa. Se a contagem falhar, o painel segue sem ela
  const podeConfigurar = podeVer("configuracoes", "gerenciar");
  // Empresa nova: os Primeiros passos (6 itens) no lugar da faixa da Implantação. Empresa que já existia: só a faixa
  const novaP = podeConfigurar ? empresaComecouAgora(user.empresaId).catch(() => false) : Promise.resolve(false);
  const implantacaoP = novaP.then((nova) => (podeConfigurar && !nova ? carregarImplantacao(user.empresaId).catch(() => null) : null));
  const passosP = novaP.then((nova) => (nova ? carregarPrimeirosPassos(user).catch(() => null) : null));
  const { todos, visiveis } = aplicarPreferencia(blocosPermitidos("operacional", permissoes, user.role, desligados), pref);
  const fontesVencimento = new Set(FONTES_VENCIMENTOS.filter((m) => veFonte(m, podeVer) && temModulo(m)));
  const dia = lerDia(sp.dia) ?? hojeBR();

  // Só consulta o que vai aparecer; uma seção com erro não derruba a página
  const hoje = hojeBR();
  const verOs = podeVer("ordens");
  const operacaoDeHoje = dia === hoje && visiveis.some((b) => b.id === "operacao");
  const [dados, implantacao, primeirosPassos, recentes, foraDoBloco, vendas] = await Promise.all([
    carregarBlocos(visiveis.map((b) => b.id), { empresaId: user.empresaId, podeVer, quem: user, fontesVencimento, dia, atendimento: temModulo("whatsapp") ? papelNoAtendimento({ id: user.id!, permissoes, role: user.role }) : null, orcamentos: temModulo("orcamentos") && podeVer("orcamentos") }),
    implantacaoP,
    passosP,
    listarRecentes(user, RECENTES_NO_INICIO).catch(() => []),
    // O "N atividades para hoje" sai do bloco Operação do dia; em outro dia ou com ele oculto, conta à parte
    verOs && !operacaoDeHoje ? atividadesDoDia(user.empresaId, user, hoje).catch(() => null) : Promise.resolve(null),
    // Quem vende e não tem o financeiro: o mês dele e a comissão
    vendeNoInicio(permissoes, user.role) && temModulo("orcamentos") ? minhasVendas(user.empresaId, user.id!).catch(() => null) : Promise.resolve(null),
  ]);
  const bloco = operacaoDeHoje ? dados.operacao : null;
  const deHoje = bloco && !("erro" in bloco) ? (bloco as DadosBloco["operacao"]).atividades : foraDoBloco;
  const comIA = iaNoTopo(!!process.env.ANTHROPIC_API_KEY, { empresaId: user.empresaId, usuarioId: user.id!, permissoes: permissoes ?? {}, role: user.role, desligados });

  // A triagem é de quem edita a OS (a mesma regra da caixa de solicitações da Agenda)
  const verSolicitacoes = trataSolicitacoes(permissoes, user.role);
  const primeiroODia = diaPrimeiro(permissoes, user.role);
  const ordemCelular = primeiroODia ? ORDEM_CELULAR_DIA : ORDEM_CELULAR;
  const verCalendario = temModulo("calendario") && podeVer("calendario") && podeVer("ordens");
  const largura = larguraNaGrade(visiveis);

  function renderizar(id: BlocoId) {
    const d = dados[id];
    const titulo = todos.find((b) => b.id === id)!.titulo;
    if (!d || "erro" in d) return <BlocoComErro id={id} titulo={titulo} />;
    switch (id) {
      case "atencao": return <SecaoAtencao d={d as DadosBloco["atencao"]} verSolicitacoes={verSolicitacoes} />;
      case "operacao": return <SecaoOperacao d={d as DadosBloco["operacao"]} verCalendario={verCalendario} />;
      case "equipe": return <SecaoEquipe d={d as DadosBloco["equipe"]} className="h-full" />;
      case "vencimentos": return <SecaoVencimentos d={d as DadosBloco["vencimentos"]} />;
      default: return null;
    }
  }

  // Frivo IA, Fase 6: Sua semana, só com o módulo ligado (cada cartão segue o perfil; sem nenhum, some)
  const suaSemana = temModulo(MODULO_IA) ? <SuaSemana className="max-lg:order-last" /> : null;

  return (
    <div className="max-lg:flex max-lg:flex-col max-lg:gap-6 lg:space-y-6" data-visao-geral data-painel="operacional">
      <AtualizarSozinha />
      {/* O título e o Personalizar abrem a tela, também na empresa nova (como a Visão Geral do Conta Azul e o Início do Field) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* No celular, o Personalizar fica ao lado da data, e não sozinho na linha de baixo */}
        <div className="min-w-0 max-sm:min-w-[60%] max-sm:flex-1">
          <h1 className="text-xl font-medium text-ink" data-painel-titulo>Início</h1>
          <p className="text-sm text-ink-muted" data-linha-do-dia>{linhaDoInicio(hoje, deHoje ? deHoje.filter((a) => a.situacao !== "CANCELADA").length : null)}{" · "}<span className="whitespace-nowrap tabular-nums" data-atualizado>atualizado às {horaBR(new Date())}</span></p>
        </div>
        {temModulo(MODULO_IA) && <ResumoDeHoje />}
        <div className="flex flex-wrap items-center gap-2">
          {todos.length > 0 && (
            <PersonalizarDashboard painel="operacional"
              blocos={todos.map((b) => ({ id: b.id, titulo: b.titulo, descricao: b.descricao }))}
              ocultosIniciais={pref.ocultos.filter((id) => todos.some((b) => b.id === id))}
            />
          )}
        </div>
      </div>

      {/* Depois do título, como no Field, as faixas finas: o convite dos avisos (some depois de ativar) e a implantação até 100% */}
      <div className="space-y-2 empty:hidden">
        <ConviteNotificacoes />
        {destaqueNoPainel(podeConfigurar, implantacao?.progresso) && <DestaqueImplantacao progresso={implantacao!.progresso} />}
      </div>
      {primeirosPassos && <PrimeirosPassos dados={primeirosPassos} />}

      {comIA && <CampoPerguntaIA podeAnexar={temModulo("financeiro") && podeVer("financeiro", "fluxoCaixa")}
        perguntas={temModulo("ordens") && podeVer("ordens", "visualizar") && !Object.keys(filtroOrdens(session.user)).length ? PERGUNTAS_INICIO : []} />}

      {vendas && <SecaoMinhasVendas d={vendas} mes={nomeMes(partesBR().mes + 1).toLowerCase()} mesAnterior={nomeMes(partesBR(inicioMesBR(new Date(), -1)).mes + 1).toLowerCase()} />}

      {visiveis.length === 0 ? (
        <p className="bg-white rounded-card border border-surface-border p-10 text-center text-sm text-ink-muted">
          {todos.length === 0
            ? algumaTelaLiberada(permissoes, user.role, desligados)
              ? "Nenhuma seção do Início neste perfil de acesso. As telas liberadas estão no menu."
              : "Nenhum módulo liberado neste perfil de acesso. O administrador libera em Configurações › Perfis de acesso."
            : "Todas as seções estão ocultas. Use “Personalizar” para escolher o que ver."}
        </p>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-6 gap-x-5 gap-y-7" data-dashboard-blocos>
          {visiveis.map((b) => (
            <div key={b.id} className={`min-w-0 ${SPAN[largura.get(b.id) ?? 6]} ${ordemCelular[b.id] ?? ""}`} data-secao={b.id}>{renderizar(b.id)}</div>
          ))}
        </div>
      )}

      {/* O que pede ação vem antes: Sua semana entra depois dos blocos, em todos os perfis */}
      {suaSemana}

      {recentes.length > 0 && (
        <section aria-labelledby="secao-recentes" data-secao-recentes>
          <header className="flex items-center justify-between gap-3 mb-3">
            <h2 id="secao-recentes" className="text-base font-medium text-ink">Acessados recentemente</h2>
            <Link href="/recentes" className="text-[13px] text-acento hover:underline shrink-0" data-ver-recentes>Ver todas</Link>
          </header>
          <CartoesRecentes itens={recentes} />
        </section>
      )}
    </div>
  );
}
