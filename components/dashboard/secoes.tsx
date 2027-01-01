import { hrefSolicitacoesPendentes, textoUrgentes } from "@/lib/solicitacoes";
import Link from "next/link";
import { LogoBanco } from "@/components/financeiro/logo-banco";
import { CartaoNumero, Painel, TituloSecao } from "@/components/dashboard/ui";
import { LadosReceberPagar } from "@/components/dashboard/receber-pagar";
import type { ItemMenuPainel } from "@/components/dashboard/menu-painel";
import { Rs } from "@/components/dashboard/valores";
import { Dica } from "@/components/ui/dica";
import { StatusPill } from "@/components/ui/status-pill";
import { DIAS_ORCAMENTO_PARADO, HREF_A_FATURAR, hrefSemResposta } from "@/lib/orcamentos/ciclo";
import { GraficoFaturamento, GraficoFluxoPainel } from "@/components/dashboard/graficos";
import {
  dataVencimento, HREF_ATIVIDADES_ATRASADAS, HREF_VER_VENCIMENTOS, hrefPagar, hrefReceber, hrefVendasDoPeriodo, textoMaiorAtraso, textoOrigens, textoVariacao, hrefPagarAmanha, hrefReceberAmanha, HREF_NAO_INICIADAS, HREF_PARADAS, HREF_PRAZO_HOJE, textoMotivos, hrefSemana,
  type ParteFinanceira,
} from "@/lib/dashboard/visao-geral";
import { hrefConversa } from "@/lib/alertas/pendencias";
import { ladoVisivel, type LadoPainel } from "@/lib/dashboard/preferencia-painel";
import type { DadosBloco, LadoFinanceiro } from "@/lib/dashboard/visao-geral-server";
import { AcaoVazio } from "@/components/listagem/acao-vazio";
import { PrimeiraVez } from "@/components/ui/sem-dado";
import { rotuloMes } from "@/lib/periodo";
import { hrefFluxoDiario } from "@/lib/financeiro/fluxo-diario";
import { cn } from "@/lib/utils";

/**
 * As seções da Visão geral (18/12). Os números são grandes e centrados, a cor fica só no valor (verde no que entra,
 * vermelho no que sai) e cada número abre a lista que ele conta.
 */

type Acao = { rotulo: string; href: string } | null;

/** Um lado da faixa financeira: Vencidos e Vencem hoje (com Amanhã e o Restante do mês embaixo), como no Conta Azul */
function LadoReceberPagar({ id, titulo, lado, acao, tom, href, hrefAmanha, rodape }: {
  id: "receber" | "pagar"; titulo: string; lado: LadoFinanceiro; acao: Acao; tom: "entrada" | "saida"; href: (p: ParteFinanceira) => string; hrefAmanha: string;
  rodape?: React.ReactNode;
}) {
  return (
    <section aria-labelledby={`secao-${id}`} className="min-w-0" data-bloco={id}>
      <TituloSecao id={id} titulo={titulo} acao={acao} />
      {/* A altura dos cartões do Conta Azul */}
      <div className="grid grid-cols-2 gap-3 [&>[data-cartao]]:py-4">
        <CartaoNumero id={`${id}-vencidos`} valor={<Rs valor={lado.vencidos.valor} prefixoMenor />} rotulo="Vencidos" href={href("vencidos")} tom={tom} />
        <CartaoNumero id={`${id}-hoje`} valor={<Rs valor={lado.hoje.valor} prefixoMenor />} rotulo="Vencem hoje" href={href("hoje")} tom={tom}
          extra={<>
            <Link href={hrefAmanha} className="block hover:underline" data-numero-painel={`${id}-amanha`}>Amanhã: <Rs valor={lado.amanha.valor} /></Link>
            <Link href={href("restante")} className="block mt-1 hover:underline" data-numero-painel={`${id}-restante`}>Restante do mês: <Rs valor={lado.restante.valor} /></Link>
          </>} />
      </div>
      {rodape}
    </section>
  );
}

const AJUDA_A_FATURAR = "Orçamentos aprovados que ainda não viraram fatura nem conta a receber, com a OS concluída ou não. É venda ainda não cobrada: não entra no A receber.";

/** A linha "A faturar" do A receber: valor e quantidade; com acesso aos orçamentos, abre a lista deles */
function LinhaAFaturar({ a, verLista }: { a: { valor: number; quantidade: number }; verLista: boolean }) {
  const texto = (
    <>
      <span className="text-ink-muted">A faturar</span>
      <Rs valor={a.valor} className="font-medium text-ink" />
      <span className="text-ink-muted">· {a.quantidade} {a.quantidade === 1 ? "orçamento" : "orçamentos"}</span>
    </>
  );
  return (
    <div className="mt-2 flex items-center justify-between gap-2 bg-white rounded-card border border-surface-border px-4 py-3 lg:py-2 text-sm" data-a-faturar>
      {verLista
        ? <Link href={HREF_A_FATURAR} className="flex flex-wrap items-baseline gap-x-2 hover:underline" data-numero-painel="a-faturar">{texto}</Link>
        : <span className="flex flex-wrap items-baseline gap-x-2">{texto}</span>}
      <Dica rotulo="A faturar" texto={AJUDA_A_FATURAR} />
    </div>
  );
}

export function SecaoReceberPagar({ d, novaReceita, novaDespesa, verOrcamentos = false, lado, relatorio }: {
  d: DadosBloco["receber-pagar"]; novaReceita: Acao; novaDespesa: Acao;
  /** Abre a lista do A faturar (Orçamentos › visualizar, com o módulo ligado) */
  verOrcamentos?: boolean;
  /** O lado que a pessoa escolheu ver (guardado na conta) */
  lado?: LadoPainel;
  /** À direita, na linha do seletor (a Relação de contas) */
  relatorio?: React.ReactNode;
}) {
  const rodape = d.aFaturar && d.aFaturar.quantidade > 0 ? <LinhaAFaturar a={d.aFaturar} verLista={verOrcamentos} /> : null;
  return (
    <LadosReceberPagar inicial={ladoVisivel(lado, !!d.receber)} acao={relatorio}
      receber={d.receber && <LadoReceberPagar id="receber" titulo="A receber" lado={d.receber} acao={novaReceita} tom="entrada" href={hrefReceber} hrefAmanha={hrefReceberAmanha(d.amanha)} rodape={rodape} />}
      pagar={<LadoReceberPagar id="pagar" titulo="A pagar" lado={d.pagar} acao={novaDespesa} tom="saida" href={hrefPagar} hrefAmanha={hrefPagarAmanha(d.amanha)} />} />
  );
}

/** As colunas no computador, conforme quantos cartões há (no celular, sempre dois por linha) */
const COLUNAS_ATENCAO: Record<number, string> = { 3: "lg:grid-cols-3", 4: "lg:grid-cols-4", 5: "lg:grid-cols-5", 6: "sm:grid-cols-3 xl:grid-cols-6", 7: "sm:grid-cols-3 xl:grid-cols-7" };

/**
 * "Precisa da sua atenção" (o topo do Painel operacional, como o Início do Field): as atividades atrasadas, com o
 * maior atraso, e as solicitações aguardando triagem, com a origem. O que é urgente no dia (visita não iniciada, parada,
 * prazo que vence hoje, cliente sem resposta, orçamento parado) só aparece quando existe: numa tela olhada de longe, cartão novo chama a vista.
 * Cada número abre a lista filtrada.
 */
type Atencao = DadosBloco["atencao"];
type AtencaoDeSempre = Pick<Atencao, "atrasadas" | "maiorAtraso" | "solicitacoes" | "origem">;
export function SecaoAtencao({ d, verSolicitacoes }: { d: AtencaoDeSempre & Partial<Omit<Atencao, keyof AtencaoDeSempre>>; verSolicitacoes: boolean }) {
  const n = (v: number) => v.toLocaleString("pt-BR");
  const paradas = d.paradas?.total ?? 0, naoIniciadas = d.naoIniciadas ?? 0, prazoHoje = d.prazoHoje ?? 0, esperando = d.esperando?.total ?? 0, orcamentos = d.orcamentosParados ?? 0;
  const cartoes = 1 + Number(verSolicitacoes) + [naoIniciadas, paradas, prazoHoje, esperando, orcamentos].filter(Boolean).length;
  // Nada pendente (a empresa nova, o dia em ordem): cartões baixos, e a Operação do dia sobe
  const emDia = !d.atrasadas && !(verSolicitacoes && d.solicitacoes) && cartoes === 1 + Number(verSolicitacoes);
  return (
    <section aria-labelledby="secao-atencao" data-bloco="atencao">
      <TituloSecao id="atencao" titulo="Precisa da sua atenção" />
      {/* Os cartões altos começam na mesma linha: um texto maior embaixo não desalinha o número do vizinho */}
      <div className={cn("grid gap-3", !emDia && "[&>[data-cartao]]:justify-start", cartoes === 1 ? "grid-cols-1" : emDia ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-2", COLUNAS_ATENCAO[cartoes])}>
        <CartaoNumero id="atrasadas" baixo={emDia} valor={d.atrasadas.toLocaleString("pt-BR")} href={HREF_ATIVIDADES_ATRASADAS}
          rotulo={d.atrasadas === 1 ? "Atividade atrasada" : "Atividades atrasadas"} tom={d.atrasadas > 0 ? "saida" : "neutro"}
          extra={d.atrasadas > 0 ? textoMaiorAtraso(d.maiorAtraso) : emDia && "Nenhuma atividade fora do prazo"} />
        {naoIniciadas > 0 && <CartaoNumero id="nao-iniciadas" valor={n(naoIniciadas)} href={HREF_NAO_INICIADAS} tom="saida"
          rotulo={naoIniciadas === 1 ? "Não iniciada no horário" : "Não iniciadas no horário"} extra={naoIniciadas === 1 ? "Agendada para hoje" : "Agendadas para hoje"} />}
        {paradas > 0 && <CartaoNumero id="paradas" valor={n(paradas)} href={HREF_PARADAS} tom="saida"
          rotulo={paradas === 1 ? "Atividade parada" : "Atividades paradas"} extra={textoMotivos(d.paradas!.motivos)} />}
        {esperando > 0 && <CartaoNumero id="esperando" valor={n(esperando)} href={hrefConversa(esperando, d.esperando?.conversaId)} tom="saida"
          rotulo={esperando === 1 ? "Cliente esperando resposta" : "Clientes esperando resposta"} extra="WhatsApp sem resposta no prazo" />}
        {prazoHoje > 0 && <CartaoNumero id="prazo-hoje" valor={n(prazoHoje)} href={HREF_PRAZO_HOJE} tom="atencao"
          rotulo="OS com prazo hoje" extra="Ainda não concluídas" />}
        {orcamentos > 0 && <CartaoNumero id="orcamentos-parados" valor={n(orcamentos)} href={hrefSemResposta(DIAS_ORCAMENTO_PARADO)} tom="atencao"
          rotulo={orcamentos === 1 ? "Orçamento sem resposta" : "Orçamentos sem resposta"} extra={`Enviados há ${DIAS_ORCAMENTO_PARADO} dias ou mais`} />}
        {verSolicitacoes && (
          <CartaoNumero id="solicitacoes" baixo={emDia} valor={d.solicitacoes.toLocaleString("pt-BR")} href={hrefSolicitacoesPendentes(d.solicitacoes, d.solicitacaoId)}
            rotulo={d.solicitacoes === 1 ? "Solicitação aguardando triagem" : "Solicitações aguardando triagem"}
            tom={d.urgentes ? "saida" : undefined}
            extra={d.solicitacoes > 0 ? [textoUrgentes(d.urgentes), textoOrigens(d.origem)].filter(Boolean).join(" · ") : emDia && "Nenhuma solicitação nova"} />
        )}
      </div>
    </section>
  );
}

export function SecaoSaldo({ d, verExtrato, podeCadastrar = false }: {
  d: DadosBloco["saldo"]; verExtrato: boolean;
  /** Cadastra conta financeira (a permissão da tela dela) */
  podeCadastrar?: boolean;
}) {
  return (
    <Painel id="saldo" titulo="Contas financeiras">
      <Link href="/financeiro/contas-financeiras" className="block text-center hover:opacity-80" data-numero-painel="saldo-total">
        <Rs valor={d.total} className="block font-display text-[22px] font-medium text-ink" />
        <span className="block text-xs text-ink-muted mt-1">Valor total</span>
      </Link>
      {d.contas.length === 0 && (
        <PrimeiraVez compacto frase="Nenhuma conta cadastrada."
          acao={podeCadastrar && <AcaoVazio rotulo="Nova conta financeira" href="/financeiro/contas-financeiras?novo=1" data-nova-conta-painel />} />
      )}
      {/* Sem conta cadastrada, o que entrou e saiu fica todo em "Sem conta definida": é o que forma o valor total */}
      {(d.contas.length > 0 || d.emBranco !== 0) && (
        <ul className="mt-4 divide-y divide-surface-linha border-t border-surface-linha max-h-64 overflow-y-auto" data-contas-painel>
          {d.contas.map((c) => {
            const corpo = (
              <>
                <LogoBanco codigoBanco={c.codigoBanco} banco={c.banco} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm text-ink sm:truncate">{c.nome}</span>
                  <span className="block text-xs text-ink-muted sm:truncate">{c.bancoNome}</span>
                </span>
                <Rs valor={c.saldo} className="text-sm text-ink" />
              </>
            );
            // Conciliações pendentes (como a coluna de Contas financeiras): só com extrato importado; abre as pendentes da conta
            const selo = c.pendencias == null ? null : (
              <StatusPill tom={c.pendencias > 0 ? "atencao" : "ok"} tamanho="sm" data-pendencias-painel={c.pendencias}>
                {c.pendencias > 0 ? `${c.pendencias} ${c.pendencias === 1 ? "conciliação pendente" : "conciliações pendentes"}` : "Conciliação em dia"}
              </StatusPill>
            );
            const hrefConta = `/financeiro/contas-financeiras/${encodeURIComponent(c.id)}`;
            return (
              <li key={c.id} data-conta-painel={c.id} className="py-2.5">
                {verExtrato
                  ? <Link href={hrefConta} className="flex items-center gap-3 hover:bg-surface-alt -mx-2 px-2 rounded-md">{corpo}</Link>
                  : <div className="flex items-center gap-3">{corpo}</div>}
                {selo && (
                  <div className="pl-11 mt-1">
                    {verExtrato ? <Link href={`${hrefConta}?aba=pendentes`} className="inline-flex hover:opacity-80" data-abrir-pendencias-painel={c.id}>{selo}</Link> : selo}
                  </div>
                )}
              </li>
            );
          })}
          {/* O que está sem conta financeira não é uma conta: em texto apagado, abrindo o extrato desses lançamentos para
              a pessoa definir a conta. O total continua a soma de tudo */}
          {d.emBranco !== 0 && (
            <li data-conta-painel="sem-conta">
              {verExtrato
                ? <Link href={d.hrefSemConta} className="flex items-center gap-3 py-2.5 -mx-2 px-2 rounded-md text-sm text-ink-muted hover:bg-surface-alt">
                    <span className="min-w-0 flex-1 truncate underline decoration-dotted underline-offset-2">Sem conta definida</span>
                    <Rs valor={d.emBranco} />
                  </Link>
                : <div className="flex items-center gap-3 py-2.5 text-sm text-ink-muted">
                    <span className="min-w-0 flex-1 truncate">Sem conta definida</span>
                    <Rs valor={d.emBranco} />
                  </div>}
            </li>
          )}
        </ul>
      )}
    </Painel>
  );
}

export function SecaoFluxo({ d, menu }: { d: DadosBloco["fluxo"]; menu?: ItemMenuPainel[] }) {
  const curta = (dia: string) => `${dia.slice(8)}/${dia.slice(5, 7)}`;
  return (
    <Painel id="fluxo" titulo="Fluxo de caixa diário" menu={menu}>
      <div className="mb-4 text-center text-xs text-ink-muted" data-semana-painel>
        <p>Nesta semana, {curta(d.semana.de)} a {curta(d.semana.ate)}</p>
        <div className="mt-1.5 grid grid-cols-2 gap-3">
          <Link href={hrefSemana("RECEITA")} className="block min-w-0 hover:opacity-80" data-numero-painel="semana-receitas">
            <Rs valor={d.semana.receitas} className="block text-base font-medium text-ok" />
            <span className="block mt-0.5">Receitas</span>
          </Link>
          <Link href={hrefSemana("DESPESA")} className="block min-w-0 hover:opacity-80" data-numero-painel="semana-despesas">
            <Rs valor={d.semana.despesas} className="block text-base font-medium text-atrasado" />
            <span className="block mt-0.5">Despesas</span>
          </Link>
        </div>
      </div>
      <GraficoFluxoPainel dias={d.dias} />
    </Painel>
  );
}

/**
 * Quanto sobra no mês, no topo do Painel financeiro: o "Saldo final" do Fluxo de caixa, que o número abre.
 */
export function SaldoPrevisto({ d }: { d: { valor: number; mes: string; ate: string } }) {
  return (
    <div className="flex items-center gap-1 max-lg:[&_[data-cartao]]:py-2 lg:[&_[data-cartao]]:min-h-0 lg:[&_[data-cartao]]:py-1.5 lg:[&_[data-cartao]>span:last-child]:flex lg:[&_[data-cartao]>span:last-child]:gap-1.5" data-saldo-previsto>
      <div className="min-w-0 flex-1 sm:flex-none">
        <CartaoNumero baixo id="saldo-previsto" href={hrefFluxoDiario(d.mes)} tom={d.valor < 0 ? "saida" : "neutro"}
          valor={<Rs valor={d.valor} />} rotulo="Saldo previsto no fim do mês" extra={`em ${d.ate.slice(8)}/${d.ate.slice(5, 7)}`} />
      </div>
      <Dica texto="O saldo de hoje, mais o que há a receber e menos o que há a pagar até o fim do mês. O que já venceu não entra." />
    </div>
  );
}

const mesDe = (dia: string) => rotuloMes(dia.slice(0, 7)).split(" ")[0];

/** As vendas do mês até hoje contra as do mês anterior até o mesmo dia, em cima do gráfico do ano */
export function SecaoFaturamento({ d, menu }: { d: DadosBloco["faturamento"]; menu?: ItemMenuPainel[] }) {
  const variacao = textoVariacao(d.atual.valor, d.anterior.valor);
  const abaixo = d.atual.valor < d.anterior.valor;
  return (
    <Painel id="faturamento" titulo={`Gráfico de vendas ${d.ano}`} menu={menu}>
      <div className="mb-4 text-center" data-mes-contra-anterior>
        <Link href={hrefVendasDoPeriodo(d.atual)} className="block hover:opacity-80" data-numero-painel="vendas-mes">
          <Rs valor={d.atual.valor} className="block font-display text-[22px] font-medium text-ink" />
          <span className="block text-xs text-ink-muted mt-1">{mesDe(d.atual.de)} até hoje</span>
        </Link>
        <p className="mt-1 text-xs text-ink-muted">
          {variacao && <span className={cn("font-medium", variacao === "Igual" ? "text-ink" : abaixo ? "text-atrasado" : "text-ok")} data-variacao-vendas>{variacao} · </span>}
          <Link href={hrefVendasDoPeriodo(d.anterior)} className="hover:underline" data-numero-painel="vendas-mes-anterior">
            {mesDe(d.anterior.de)} até o dia {Number(d.anterior.ate.slice(8))}: <Rs valor={d.anterior.valor} />
          </Link>
        </p>
      </div>
      <GraficoFaturamento meses={d.meses} mesAtual={d.mesAtual} />
    </Painel>
  );
}

export function SecaoEquipe({ d, className }: { d: DadosBloco["equipe"]; className?: string }) {
  return (
    <Painel id="equipe" titulo="Equipe hoje" className={className}>
      {d.linhas.length === 0 ? <PrimeiraVez compacto frase="Nenhuma atividade hoje." /> : (
        <div className="-mx-5 -my-5 overflow-x-auto">
          {/* No celular, um cartão por técnico: o nome e o andamento em cima, a atividade atual embaixo */}
          <ul className="sm:hidden divide-y divide-surface-linha text-sm" data-cartoes-equipe>
            {d.linhas.map((l) => {
              const horario = l.atual ? (l.atual.emAndamento ? `Em execução${l.atual.hora ? ` desde ${l.atual.hora}` : ""}` : l.atual.hora ?? "Sem horário") : null;
              const conteudo = (
                <>
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="font-medium text-ink min-w-0 break-words">{l.nome}</span>
                    <span className="shrink-0 text-xs text-ink-muted tabular-nums">{l.concluidas} de {l.total} concluídas</span>
                  </span>
                  {l.atual && <span className="block mt-0.5 text-ink break-words"><span className="tabular-nums whitespace-nowrap text-ink-muted">{l.atual.numero}</span> {l.atual.cliente}</span>}
                  {horario && <span className="block text-xs text-ink-muted tabular-nums">{horario}{l.atraso && <> · <span className="font-medium text-atrasado" data-nao-iniciada>{l.atraso}</span></>}</span>}
                  {l.semSinal && <span className="block text-xs font-medium text-atencao tabular-nums" data-sem-sinal>{l.semSinal}</span>}
                </>
              );
              return (
                <li key={l.chave} data-cartao-equipe={l.chave}>
                  {l.atual ? <Link href={`/ordens/${l.atual.osId}`} className={cn("block px-5 py-3 active:bg-surface-alt", l.seguinteAtrasada && "pb-1.5")}>{conteudo}</Link> : <div className="px-5 py-3">{conteudo}</div>}
                  {l.seguinteAtrasada && (
                    <Link href={`/ordens/${l.seguinteAtrasada.osId}`} className="block min-h-11 px-5 pt-1.5 pb-3 active:bg-surface-alt" data-seguinte-atrasada={l.seguinteAtrasada.numero}>
                      <span className="block text-ink break-words"><span className="tabular-nums whitespace-nowrap text-ink-muted">{l.seguinteAtrasada.numero}</span> {l.seguinteAtrasada.cliente}</span>
                      <span className="block text-xs font-medium text-atrasado tabular-nums">{l.seguinteAtrasada.atraso}</span>
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
          <table className="w-full text-sm max-sm:hidden" data-tabela-equipe>
            <thead>
              <tr className="text-left text-xs text-ink-muted border-b border-surface-linha">
                <th className="font-medium px-5 py-2.5">Técnico</th>
                <th className="font-medium px-3 py-2.5 max-sm:hidden">Equipe</th>
                <th className="font-medium px-3 py-2.5 text-right whitespace-nowrap">Concluídas</th>
                <th className="font-medium px-3 py-2.5">Atividade atual</th>
                <th className="font-medium px-5 py-2.5 text-right max-sm:hidden">Horário</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-linha">
              {d.linhas.map((l) => {
                const horario = l.atual ? (l.atual.emAndamento ? `em execução${l.atual.hora ? ` desde ${l.atual.hora}` : ""}` : l.atual.hora ?? "sem horário") : "—";
                return (
                  <tr key={l.chave} data-linha-equipe={l.chave}>
                    <td className="px-5 py-2.5 text-ink max-sm:pr-2">
                      {l.nome}
                      {l.semSinal && <span className="block text-xs font-medium text-atencao tabular-nums" data-sem-sinal>{l.semSinal}</span>}
                    </td>
                    <td className="px-3 py-2.5 text-ink-muted whitespace-nowrap max-sm:hidden">{l.equipe ?? "—"}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-ink">{l.concluidas}/{l.total}</td>
                    <td className="px-3 py-2.5 min-w-0 max-w-[9rem] sm:max-w-[16rem] max-sm:pr-5 max-sm:[&_a]:whitespace-normal max-sm:[&_a>span]:block">
                      {l.atual
                        ? <Link href={`/ordens/${l.atual.osId}`} className="block truncate text-ink hover:underline" data-atual-os={l.atual.numero} title={`${l.atual.numero} ${l.atual.cliente}`}><span className="tabular-nums text-ink-muted mr-1.5">{l.atual.numero}</span>{l.atual.cliente}</Link>
                        : <span className="text-ink-muted">—</span>}
                      {l.atual && <span className="sm:hidden block text-xs text-ink-muted tabular-nums">{horario}</span>}
                      {l.seguinteAtrasada && <Link href={`/ordens/${l.seguinteAtrasada.osId}`} className="mt-1 block truncate text-ink hover:underline" title={`${l.seguinteAtrasada.numero} ${l.seguinteAtrasada.cliente}`}><span className="tabular-nums text-ink-muted mr-1.5">{l.seguinteAtrasada.numero}</span>{l.seguinteAtrasada.cliente}</Link>}
                    </td>
                    <td className="px-5 py-2.5 text-right whitespace-nowrap tabular-nums text-ink max-sm:hidden">{horario}{l.atraso && <span className="block text-xs font-medium text-atrasado" data-nao-iniciada>{l.atraso}</span>}{l.seguinteAtrasada && <span className="mt-1 block text-atrasado">{l.seguinteAtrasada.atraso}</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {d.outros > 0 && <p className="px-5 py-2 text-xs text-ink-muted border-t border-surface-linha"><Link href="/calendario?view=semanal" className="hover:underline">+ {d.outros} na agenda</Link></p>}
        </div>
      )}
    </Painel>
  );
}

export function SecaoVencimentos({ d }: { d: DadosBloco["vencimentos"] }) {
  return (
    <Painel id="vencimentos" titulo="Vence nos próximos dias">
      {d.itens.length === 0 ? <PrimeiraVez compacto frase="Nada vence nos próximos dias." /> : (
        <ul className="-my-2 divide-y divide-surface-linha" data-lista-vencimentos>
          {d.itens.map((i) => (
            <li key={`${i.fonte}-${i.href}-${i.titulo}`}>
              <Link href={i.href} className="flex items-baseline gap-3 py-2.5 hover:bg-surface-alt -mx-2 px-2 rounded-md" data-vencimento={i.fonte}>
                <span className="w-14 shrink-0 text-xs tabular-nums text-ink-muted" data-data-vencimento>{dataVencimento(i.data, d.hoje)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm text-ink sm:truncate">{i.titulo}</span>
                  {i.detalhe && <span className="block text-xs text-ink-muted sm:truncate">{i.detalhe}</span>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {d.total > d.itens.length && (
        <Link href={HREF_VER_VENCIMENTOS} className="mt-3 inline-block text-[13px] text-acento hover:underline" data-ver-vencimentos>Ver todos ({d.total})</Link>
      )}
    </Painel>
  );
}
