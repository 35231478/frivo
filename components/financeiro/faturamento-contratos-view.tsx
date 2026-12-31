"use client";

import { useState } from "react";
import { CabecalhoRelatorio } from "@/components/relatorios/cabecalho-relatorio";
import { ExportarDaTela } from "@/components/relatorios/exportar-da-tela";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { RotateCw } from "lucide-react";
import { cn, formatarMoeda } from "@/lib/utils";
import { useListagemUrl } from "@/components/listagem/use-listagem-url";
import { BarraPeriodo, type PeriodoTela } from "@/components/listagem/periodo-cards";
import { FaixaResumo } from "@/components/listagem/faixa-resumo";
import { PainelDaLista } from "@/components/listagem/painel-lista";
import { valorSemMoeda } from "@/lib/planilha";
import { TabelaPro, type ColunaPro } from "@/components/listagem/tabela-pro";
import { Dica } from "@/components/ui/dica";
import { StatusPill, type TomStatus } from "@/components/ui/status-pill";
import { toast } from "@/components/ui/avisos";
import { retentavel, ROTULO_ETAPA, ROTULO_SITUACAO } from "@/lib/faturamento/rotina-contratos";
import type { ContratoManualDoMes, LinhaFaturamentoContrato, ResumoFaturamentoContratos } from "@/lib/faturamento/painel-contratos-server";
import { chaveCompetencia } from "@/lib/faturamento/faturar-mes";
import { numeroFatura } from "@/lib/faturamento/fatura";
import { rotuloFatura } from "@/lib/faturamento/fatura-detalhe";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";
import { LinkSePode } from "@/components/ui/link-se-pode";
import { textoDaPendencia } from "@/lib/contratos/materiais-campo";

const TOM_SITUACAO: Record<string, TomStatus> = {
  PENDENTE: "previsto", AGUARDANDO: "atencao", PENDENCIA: "atrasado", FALHA: "atrasado-solido", CONCLUIDA: "ok", CANCELADA: "previsto",
};
const BOLETO: Record<string, string> = { EMITIDO: "Emitido", PAGO: "Pago", CANCELADO: "Cancelado", VENCIDO: "Vencido", PENDENTE: "Pendente" };
const hrefConta = (id: string) => `/financeiro/contas-receber?conta=${id}&periodo=todos`;

type Exec = NonNullable<LinhaFaturamentoContrato["execucao"]>;

/** A NFS-e da medição, com o link para a medição (onde ficam a nota, o PDF e o histórico) */
function Nf({ e }: { e: Exec }) {
  if (!e.nf || !e.medicao) return <span className="text-ink-subtle">—</span>;
  const texto = e.nf.situacao === "AUTORIZADA" || e.nf.situacao === "MANUAL" ? `nº ${e.nf.numero ?? "—"}` : e.nf.situacao === "PREFEITURA" ? "Na prefeitura" : "Não aceita";
  return (
    <Link prefetch={false} href={`/financeiro/faturas/${e.medicao.id}`} data-nf-situacao={e.nf.situacao}
      className={cn("hover:underline whitespace-nowrap", e.nf.situacao === "NAO_ACEITA" ? "text-atrasado-texto" : e.nf.situacao === "PREFEITURA" ? "text-atencao-texto" : "text-acento")}>
      {texto}
    </Link>
  );
}

/** O boleto de cada cobrança da medição (a conta, ou cada parcela), com o link para a conta */
function Boletos({ e }: { e: Exec }) {
  if (!e.cobrancas.length) return <span className="text-ink-subtle">—</span>;
  const varias = e.cobrancas.length > 1;
  return (
    <span className="flex flex-col">
      {e.cobrancas.map((c) => (
        <Link prefetch={false} key={c.id} href={hrefConta(c.id)} data-boleto-conta={c.id} className={cn("hover:underline", c.pedido ? "text-atencao-texto" : cn("whitespace-nowrap", c.boleto ? "text-acento" : "text-ink-muted"))}>
          {varias ? `${c.numero.split("/").pop()}: ` : ""}{c.pedido ?? (c.boleto ? BOLETO[c.boleto] ?? c.boleto : "Sem boleto")}
        </Link>
      ))}
    </span>
  );
}

/** As colunas da planilha (TabelaPro: largura, mostrar/esconder e ordem por usuário) */
const COLUNAS: ColunaPro[] = [
  { id: "cliente", titulo: "Cliente · contrato", obrigatoria: true, minimo: 200, classe: "truncate" },
  { id: "valor", titulo: "Cobrança (R$)", largura: 124, alinhar: "direita" },
  { id: "situacao", titulo: "Situação", largura: 180 },
  { id: "medicao", titulo: "Fatura", largura: 150, classe: "truncate" },
  { id: "nf", titulo: "NF", largura: 120 },
  { id: "boleto", titulo: "Boleto", largura: 110 },
  { id: "erro", titulo: "Erro", largura: 240 },
];

/** "Medição · Aguardando" / "Na fila"… e o que esperar quando ainda não há execução */
function Situacao({ l }: { l: LinhaFaturamentoContrato }) {
  const e = l.execucao;
  if (!e) return <span className="text-ink-muted" data-previsto>{l.previsto ?? "—"}</span>;
  const fim = e.situacao === "CONCLUIDA" || e.situacao === "CANCELADA";
  return (
    <StatusPill tom={TOM_SITUACAO[e.situacao] ?? "previsto"} tamanho="sm" data-situacao={e.situacao}>
      {fim ? ROTULO_SITUACAO[e.situacao] : `${ROTULO_ETAPA[e.etapa] ?? e.etapa} · ${ROTULO_SITUACAO[e.situacao] ?? e.situacao}`}
    </StatusPill>
  );
}

function BotaoTentar({ id, ocupado, onTentar }: { id: string; ocupado: boolean; onTentar: (id: string) => void }) {
  return (
    <button type="button" onClick={() => onTentar(id)} disabled={ocupado}
      className="inline-flex items-center gap-1 text-xs font-semibold text-acento hover:underline disabled:opacity-50" data-tentar={id}>
      <RotateCw className={cn("w-3.5 h-3.5", ocupado && "animate-spin")} /> Tentar de novo
    </button>
  );
}

/**
 * "Faturamento de contratos": uma linha por contrato com faturamento automático no mês escolhido —
 * em que etapa está, a medição, a NF, o boleto e o erro (com "Tentar de novo").
 */
/**
 * QA-40: os contratos sem faturamento automático que cobram no mês, com o que já os cobra (fatura ou conta) ou
 * "Falta gerar". Ajustes do Faturar o mês: cobrar é pelo "Faturar o mês" do topo (o botão de gerar as medições saiu:
 * eram dois caminhos para a mesma coisa); a fatura e a conta no mesmo padrão, o documento e a situação (ponto 7).
 */
function ContratosManuais({ manuais }: { manuais: ContratoManualDoMes[] }) {
  const faltam = manuais.filter((m) => !m.medicao && !m.conta).length;
  return (
    <section className="card" data-contratos-manuais>
      <div className="flex items-center justify-between gap-3 flex-wrap px-4 py-3 border-b border-surface-border">
        <h2 className="text-sm font-semibold text-ink inline-flex items-center gap-1">
          Sem faturamento automático
          <Dica rotulo="Sem faturamento automático" texto="Estes contratos são cobrados pelo “Faturar o mês”: uma fatura por cliente, com os contratos dele." />
        </h2>
        <span className="text-xs text-ink-muted" data-faltam-gerar>
          {faltam === 0 ? "Todos já cobrados" : faltam === 1 ? "1 falta gerar" : `${faltam} faltam gerar`}
        </span>
      </div>
      <ul className="divide-y divide-surface-border">
        {manuais.map((m) => (
          <li key={m.contratoId} className="px-4 py-2.5 flex items-center justify-between gap-3 text-sm" data-contrato-manual={m.contratoId}>
            <span className="min-w-0">
              <span className="block font-medium text-ink truncate">{m.cliente}</span>
              <LinkSePode prefetch={false} href={`/contratos/${m.contratoId}`} className="text-[11px] text-ink-subtle hover:underline">{m.contratoNumero}</LinkSePode>
            </span>
            <span className="flex items-center gap-3 shrink-0">
              <span className="font-semibold text-ink tabular-nums">{formatarMoeda(m.valor)}</span>
              {m.medicao ? (
                <Link prefetch={false} href={`/financeiro/faturas/${m.medicao.id}`} className="text-xs text-acento hover:underline" data-manual-medicao={m.medicao.id}>
                  {rotuloFatura(m.medicao.numero)} · {m.medicao.situacao}
                </Link>
              ) : m.conta ? (
                <Link prefetch={false} href={hrefConta(m.conta.id)} className="text-xs text-acento hover:underline" data-manual-conta={m.conta.id}>{m.conta.numero} · {m.conta.situacao}</Link>
              ) : (
                <StatusPill tom="atencao" tamanho="sm" data-falta-gerar>Falta gerar</StatusPill>
              )}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function FaturamentoContratosView({ periodo, linhas, resumo, manuais = [], competencia, soAtencao }: {
  periodo: PeriodoTela; linhas: LinhaFaturamentoContrato[]; resumo: ResumoFaturamentoContratos; soAtencao: boolean;
  manuais?: ContratoManualDoMes[]; competencia?: { ano: number; mes: number };
}) {
  const { navegar } = useListagemUrl({ chave: "faturamento-contratos", qAtual: "" });
  const router = useRouter();
  const [ocupado, setOcupado] = useState<string | null>(null);
  const visiveis = soAtencao ? linhas.filter((l) => l.execucao && retentavel(l.execucao.situacao)) : linhas;

  async function tentar(id: string) {
    setOcupado(id);
    try {
      const r = await fetch(`/api/faturamento-contratos/${id}/tentar`, { method: "POST" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.erro ?? "Não foi possível repetir a cobrança. Tente de novo em instantes.", "erro"); return; }
      // Falhou de novo: volta para a fila (ou para FALHA/pendência) com o erro — mostra o erro
      const s = d.execucao?.situacao as string | undefined;
      if (d.execucao?.erro || (s && retentavel(s))) toast(textoDaPendencia(d.execucao?.erro) ?? "Ainda não deu certo.", "erro");
      else toast("Cobrança enviada.");
      router.refresh();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setOcupado(null); }
  }

  return (
    <div className="space-y-5" data-tela-faturamento-contratos>
      {/* É item do menu, como Inadimplentes: sem a volta para Relatórios */}
      <CabecalhoRelatorio id="faturamento-contratos" cartaoUnico={false} semVolta titulo="Faturamento de contratos"
        ajuda="No dia de faturamento, a rotina da manhã cria a fatura e segue para a aprovação; se falhar, tenta de novo por 2 dias e avisa no sino. Os contratos sem faturamento automático ficam no fim, para o “Faturar o mês”."
        acoes={<>
          <ExportarDaTela id="faturamento-contratos" />
          <Link href="/financeiro/contas-receber?fatura=1" className="btn-secondary" data-ver-medicoes>Ver faturas</Link>
          {/* Faturar o mês (docs/faturar-o-mes.md): na competência desta tela */}
          <Link prefetch={false} href={competencia ? `/financeiro/faturar?competencia=${chaveCompetencia(competencia)}` : "/financeiro/faturar"} className="btn-primary" data-faturar-mes>Faturar o mês</Link>
        </>} />

      <PainelDaLista>
      <div className="p-3"><BarraPeriodo atualizar rotulo="Competência" periodo={periodo} navegar={navegar} somenteMes dica="Pela competência: o mês de referência da cobrança." /></div>
      {/* Nenhum contrato automático: os 4 cards seriam zeros acima do vazio */}
      {resumo.contratos.q > 0 && (
        <FaixaResumo quantidadeNoRotulo unidade={["contrato", "contratos"]} ativo={soAtencao ? "atencao" : "contratos"} onEscolher={(id) => navegar({ atencao: id === "atencao" && !soAtencao ? "1" : null })}
          itens={[
            { id: "concluidas", rotulo: "Concluídas", cor: "text-ok-texto", ...resumo.concluidas },
            { id: "andamento", rotulo: "Em andamento", cor: "text-atencao-texto", ...resumo.andamento, dica: "Na fila para a próxima rodada ou esperando alguém (o cliente aprovar, o pedido de compra)." },
            { id: "atencao", rotulo: "Com pendência", cor: "text-atrasado-texto", ...resumo.atencao },
            { id: "contratos", rotulo: "Contratos automáticos", cor: "text-acento", ...resumo.contratos, dica: "O valor soma só os contratos que cobram no mês." },
          ]} />
      )}

      {/* Sem automático, mas com contratos manuais no mês: a lista deles basta (sem o vazio acima dela) */}
      {visiveis.length === 0 && !soAtencao && manuais.length > 0 ? null : visiveis.length === 0 ? (
        <div className="card">
          {soAtencao
            ? <SemResultado frase="Nada parado neste mês." />
            : <PrimeiraVez frase="Nenhum contrato com faturamento automático." texto="Ligue Faturamento automático no contrato, em Valores e faturamento."
                acao={<LinkSePode semAcesso={null} href="/contratos" className="btn-secondary" data-abrir-contratos>Abrir contratos</LinkSePode>} />}
        </div>
      ) : (
        <section className="card overflow-hidden" data-faturamento-lista>
          <TabelaPro
            tela="faturamento-contratos" colunasNoCabecalho colunas={COLUNAS}
            barra={<span data-contagem-faturamento>{visiveis.length === 1 ? "1 contrato" : `${visiveis.length} contratos`}</span>}
            cartoes={(
              <ul className="divide-y divide-surface-border">
                {visiveis.map((l) => {
                  const e = l.execucao;
                  return (
                    <li key={l.contratoId} className="px-4 py-3 space-y-1" data-linha-contrato={l.contratoId}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-medium text-ink truncate">{l.cliente}</p>
                          <p className="text-xs text-ink-muted truncate">{l.contratoNumero} · {l.frequencia}</p>
                        </div>
                        <p className="font-bold text-ink tabular-nums shrink-0">{formatarMoeda(l.valor)}</p>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                        <Situacao l={l} />
                        {e?.medicao && <Link prefetch={false} href={`/financeiro/faturas/${e.medicao.id}`} className="text-acento hover:underline">{rotuloFatura(e.medicao.numero)}</Link>}
                        {e?.nf && <span className="text-ink-muted" data-nf-cartao>NF <Nf e={e} /></span>}
                        {e && e.cobrancas.some((c) => c.boleto || c.pedido) && (
                          <span className="inline-flex flex-wrap gap-x-1 text-ink-muted" data-boleto-cartao>Boleto {e.cobrancas.filter((c) => c.boleto || c.pedido).map((c) => (
                            <Link prefetch={false} key={c.id} href={hrefConta(c.id)} className="text-acento hover:underline">{c.pedido ?? BOLETO[c.boleto!] ?? c.boleto}</Link>
                          ))}</span>
                        )}
                      </div>
                      {e?.erro && <p className="text-xs text-atrasado-texto" data-erro>{e.erro}</p>}
                      {e && retentavel(e.situacao) && <BotaoTentar id={e.id} ocupado={ocupado === e.id} onTentar={tentar} />}
                    </li>
                  );
                })}
              </ul>
            )}
            linhas={visiveis.map((l) => {
              const e = l.execucao;
              return {
                id: l.contratoId, atributos: { "data-linha-contrato": l.contratoId }, titulos: { cliente: l.cliente, erro: e?.erro ?? undefined },
                celulas: {
                  cliente: (
                    <span className="block min-w-0">
                      <span className="block font-medium text-ink truncate">{l.cliente}</span>
                      <span className="block text-[11px] text-ink-subtle truncate">
                        <LinkSePode prefetch={false} href={`/contratos/${l.contratoId}`} className="hover:underline">{l.contratoNumero}</LinkSePode> · {l.frequencia}{l.aprovacaoAutomatica ? " · aprova sozinho" : ""}
                      </span>
                    </span>
                  ),
                  valor: <span className="font-semibold text-ink" data-valor>{valorSemMoeda(l.valor)}</span>,
                  situacao: <Situacao l={l} />,
                  medicao: e?.medicao ? (
                    <span className="block min-w-0">
                      <Link prefetch={false} href={`/financeiro/faturas/${e.medicao.id}`} className="font-mono text-[11px] text-acento hover:underline" data-medicao={e.medicao.id}>{numeroFatura(e.medicao.numero)}</Link>
                      <span className="block text-[11px] text-ink-subtle truncate">{e.medicao.situacao}</span>
                    </span>
                  ) : "—",
                  nf: <span data-nf>{e ? <Nf e={e} /> : "—"}</span>,
                  boleto: <span data-boleto>{e ? <Boletos e={e} /> : "—"}</span>,
                  erro: (
                    <span className="block">
                      {e?.erro ? <span className="block text-atrasado-texto line-clamp-2" data-erro>{e.erro}</span> : <span className="text-ink-subtle">—</span>}
                      {e && e.tentativas > 0 && !retentavel(e.situacao) && <span className="block text-[11px] text-ink-subtle">{e.tentativas} de 3 tentativas</span>}
                      {e && retentavel(e.situacao) && <BotaoTentar id={e.id} ocupado={ocupado === e.id} onTentar={tentar} />}
                    </span>
                  ),
                },
              };
            })}
          />
        </section>
      )}
      {!soAtencao && manuais.length > 0 && <ContratosManuais manuais={manuais} />}
      </PainelDaLista>
    </div>
  );
}
