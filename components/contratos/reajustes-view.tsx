"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarClock, CheckCheck, Clock, FileText, TrendingUp } from "lucide-react";
import { CheckboxSelecao, CheckboxSelecaoPagina, SelecaoLinhasProvider, useSelecaoLinhas } from "@/components/listagem/selecao-linhas";
import { aplicavelNoLote, linhasDoLote, textoConfirmacaoLote, textoResultadoLote } from "@/lib/contratos/reajuste-lote";
import { formatarData, formatarMoeda } from "@/lib/utils";
import { CabecalhoLista, MaisAcoes } from "@/components/listagem/cabecalho-lista";
import { BarraDaLista, ContadoresLista, FiltrosAplicados, type Contador } from "@/components/listagem/filtros-lista";
import { TabelaPro, type ColunaPro } from "@/components/listagem/tabela-pro";
import { valorSemMoeda } from "@/lib/planilha";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { Dica } from "@/components/ui/dica";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { StatusPill, type TomStatus } from "@/components/ui/status-pill";
import { confirmar, toast } from "@/components/ui/avisos";
import { textoCompetencia, textoPercentual, textoSemReajusteParaDecidir, textoSugestao, type ResumoReajustesLigados } from "@/lib/contratos/reajuste";
import type { LinhaReajuste } from "@/lib/contratos/reajuste-server";

/** O "ocupado" do lote (o da linha é o id do contrato) */
const LOTE = "lote";
const ROTULO: Record<LinhaReajuste["situacao"], string> = { PENDENTE: "Para aplicar", ADIADO: "Adiado", EM_BREVE: "Em breve" };
const TOM: Record<LinhaReajuste["situacao"], TomStatus> = { PENDENTE: "atencao", ADIADO: "previsto", EM_BREVE: "acento" };

/** As colunas da planilha: a elástica é "Cliente · contrato"; o resto tem largura fixa. */
const COLUNAS: ColunaPro[] = [
  { id: "cliente", titulo: "Cliente · contrato", minimo: 160, obrigatoria: true, classe: "truncate" },
  { id: "aniversario", titulo: "Aniversário", largura: 112 },
  { id: "percentual", titulo: "%", largura: 72, alinhar: "direita" },
  { id: "valorAtual", titulo: "Hoje (R$)", largura: 112, alinhar: "direita" },
  { id: "valorNovo", titulo: "Novo (R$)", largura: 112, alinhar: "direita" },
  { id: "situacao", titulo: "Situação", largura: 128 },
  { id: "decidir", titulo: "Decidir", largura: 200, fixa: true },
];

/** O aniversário, com o "até" do adiamento */
function Situacao({ l }: { l: LinhaReajuste }) {
  return (
    <span className="inline-flex flex-col items-start gap-0.5">
      <StatusPill tom={TOM[l.situacao]} tamanho="sm" data-situacao={l.situacao}>{ROTULO[l.situacao]}</StatusPill>
      {l.situacao === "ADIADO" && l.adiadoAte && <span className="text-[11px] text-ink-subtle">até {formatarData(l.adiadoAte)}</span>}
    </span>
  );
}

/**
 * "Reajustes a aplicar" (PR4, D8): os contratos que fizeram aniversário com reajuste por percentual fixo.
 * Nada aplica sozinho: a pessoa confirma (e o valor novo vai só às previsões abertas daqui pra frente),
 * adia por 30 dias ou dispensa o reajuste do ano.
 */
export function ReajustesView({ linhas, ligados = null }: { linhas: LinhaReajuste[]; ligados?: ResumoReajustesLigados | null }) {
  // Aplicar/adiar/dispensar mexem no valor do contrato: POST /api/contratos/[id]/reajuste exige
  // "Contratos › editar". Sem a permissão a decisão não aparece — e o servidor recusa de todo modo.
  const { pode } = usePermissoes();
  const podeDecidir = pode("contratos", "editar");
  // O filtro dos cartões fica aqui: a seleção do lote é só do que está na tela (e só do que já pode ser aplicado)
  const [situacao, setSituacao] = useState<LinhaReajuste["situacao"] | null>(null);
  const mostradas = situacao ? linhas.filter((l) => l.situacao === situacao) : linhas;
  const marcaveis = podeDecidir ? mostradas.filter(aplicavelNoLote).map((l) => l.contratoId) : [];
  return (
    <SelecaoLinhasProvider idsPagina={marcaveis}>
      <ReajustesCorpo linhas={linhas} ligados={ligados} podeDecidir={podeDecidir} situacao={situacao} setSituacao={setSituacao} mostradas={mostradas} />
    </SelecaoLinhasProvider>
  );
}

function ReajustesCorpo({ linhas, ligados, podeDecidir, situacao, setSituacao, mostradas }: {
  linhas: LinhaReajuste[]; ligados: ResumoReajustesLigados | null; podeDecidir: boolean;
  situacao: LinhaReajuste["situacao"] | null; setSituacao: (s: LinhaReajuste["situacao"] | null) => void; mostradas: LinhaReajuste[];
}) {
  const router = useRouter();
  const { selecionados, limpar, idsPagina } = useSelecaoLinhas();
  const comLote = podeDecidir && idsPagina.length > 0;
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [dispensar, setDispensar] = useState<LinhaReajuste | null>(null);
  const [motivo, setMotivo] = useState("");

  const soma = (s: LinhaReajuste["situacao"]) => {
    const ls = linhas.filter((l) => l.situacao === s);
    return { q: ls.length, v: ls.reduce((t, l) => t + (l.valorNovo - l.valorAtual), 0) };
  };
  // Os cartões de resumo viram contadores (quantidade e o aumento por mês somado); o clique mostra só aquela situação
  const CONTADORES: { id: string; s: LinhaReajuste["situacao"]; rotulo: string; icone: Contador["icone"]; cor: string; dica?: string }[] = [
    { id: "pendentes", s: "PENDENTE", rotulo: "Para aplicar", icone: TrendingUp, cor: "text-atencao", dica: "O aumento por mês, somado, se todos forem aplicados." },
    { id: "adiados", s: "ADIADO", rotulo: "Adiados", icone: Clock, cor: "text-ink-muted" },
    { id: "em-breve", s: "EM_BREVE", rotulo: "Em breve", icone: CalendarClock, cor: "text-acento", dica: "Aniversários próximos dos contratos com “Avisar antes” ligado." },
  ];
  const contadores: Contador[] = CONTADORES.map((c, i) => {
    const { q, v } = soma(c.s);
    return {
      id: c.id, rotulo: `${c.rotulo} · ${formatarMoeda(v)}`, valor: q, icone: c.icone, cor: c.cor, dica: c.dica, principal: i === 0,
      ativo: situacao === c.s, onClick: () => setSituacao(situacao === c.s ? null : c.s),
    };
  });
  const lote = linhasDoLote(mostradas, selecionados);
  const contadoresUi = (
    <span className="flex flex-wrap items-center gap-3">
      <ContadoresLista contadores={contadores} />
      {lote.length > 0 && (
        <Button type="button" variant="primary" size="sm" onClick={aplicarLote} loading={ocupado === LOTE} data-aplicar-lote={lote.length}>
          <CheckCheck className="w-4 h-4" aria-hidden /> Aplicar {lote.length === 1 ? "1 selecionado" : `${lote.length} selecionados`}
        </Button>
      )}
    </span>
  );
  const rotuloSituacao = CONTADORES.find((c) => c.s === situacao)?.rotulo;

  async function decidir(l: LinhaReajuste, corpo: Record<string, unknown>, sucesso: string) {
    setOcupado(l.contratoId);
    try {
      const r = await fetch(`/api/contratos/${l.contratoId}/reajuste`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ano: l.aniversario.ano, ...corpo }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.erro ?? "Não foi possível concluir. Tente de novo.", "erro"); return false; }
      toast(d.texto ?? sucesso);
      router.refresh();
      return true;
    } catch { toast("Erro de conexão.", "erro"); return false; } finally { setOcupado(null); }
  }

  async function aplicar(l: LinhaReajuste) {
    const ok = await confirmar({
      titulo: "Aplicar reajuste",
      mensagem: `${textoSugestao(l.numero, l)} O valor novo vale só para as cobranças futuras; o já cobrado não muda.`,
      confirmarTexto: "Aplicar",
    });
    if (ok) await decidir(l, { acao: "APLICAR", valorEsperado: l.valorAtual }, "Reajuste aplicado.");
  }
  // O lote: um contrato por vez, pela mesma rota do "Aplicar" da linha; o que falhar fica marcado, com o motivo
  async function aplicarLote() {
    const alvo = lote;
    if (!alvo.length) return;
    const ok = await confirmar({ titulo: "Aplicar os reajustes selecionados", mensagem: textoConfirmacaoLote(alvo), confirmarTexto: "Aplicar todos" });
    if (!ok) return;
    setOcupado(LOTE);
    let aplicados = 0;
    const falhas: string[] = [];
    try {
      for (const l of alvo) {
        try {
          const r = await fetch(`/api/contratos/${l.contratoId}/reajuste`, {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ano: l.aniversario.ano, acao: "APLICAR", valorEsperado: l.valorAtual }),
          });
          const d = await r.json().catch(() => ({}));
          if (r.ok) aplicados++;
          else falhas.push(`${l.numero}: ${d.erro ?? "não foi possível aplicar"}`);
        } catch { falhas.push(`${l.numero}: erro de conexão`); }
      }
    } finally { setOcupado(null); }
    toast(textoResultadoLote(aplicados, falhas.length), falhas.length && !aplicados ? "erro" : undefined);
    for (const f of falhas.slice(0, 3)) toast(f, "erro");
    limpar();
    router.refresh();
  }
  const adiar = (l: LinhaReajuste) => decidir(l, { acao: "ADIAR", dias: 30 }, "Reajuste adiado por 30 dias.");
  async function confirmarDispensa() {
    if (!dispensar) return;
    if (await decidir(dispensar, { acao: "DISPENSAR", motivo }, `Reajuste de ${dispensar.aniversario.ano} dispensado.`)) { setDispensar(null); setMotivo(""); }
  }

  const Acoes = ({ l }: { l: LinhaReajuste }) => l.situacao === "EM_BREVE" ? (
    <span className="text-[11px] text-ink-subtle">Aplica a partir de {textoCompetencia(l.aniversario)}</span>
  ) : !podeDecidir ? (
    <span className="text-[11px] text-ink-subtle" data-sem-permissao={l.contratoId}>Só quem edita contratos decide</span>
  ) : (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1" data-acoes={l.contratoId}>
      <button type="button" onClick={() => aplicar(l)} disabled={ocupado === l.contratoId} className="text-xs font-semibold text-acento hover:underline disabled:opacity-50" data-aplicar={l.contratoId}>Aplicar</button>
      {l.situacao === "PENDENTE" && <button type="button" onClick={() => adiar(l)} disabled={ocupado === l.contratoId} className="text-xs text-ink-muted hover:text-ink hover:underline disabled:opacity-50" data-adiar={l.contratoId}>Adiar 30 dias</button>}
      <button type="button" onClick={() => { setMotivo(""); setDispensar(l); }} disabled={ocupado === l.contratoId} className="text-xs text-ink-muted hover:text-atrasado-texto hover:underline disabled:opacity-50" data-dispensar={l.contratoId}>Dispensar</button>
    </span>
  );

  return (
    <div className="space-y-3" data-tela-reajustes>
      <CabecalhoLista
        titulo="Reajustes a aplicar" total={linhas.length}
        ajuda={<Dica rotulo="Reajustes a aplicar" texto="Contratos com reajuste anual por percentual fixo que fizeram aniversário. O sistema só sugere: aplicar, adiar ou dispensar é manual. Aplicado, vale só para as cobranças futuras; o já cobrado não muda." />}
        maisAcoes={<MaisAcoes acoes={[{ id: "contratos", rotulo: "Ver contratos", icone: FileText, href: "/contratos", dados: { "data-ir-contratos": "" } }]} />}
      />
      {rotuloSituacao && (
        <FiltrosAplicados filtros={[]} navegar={() => {}} extras={[{ id: "situacao", texto: `Situação: ${rotuloSituacao}`, remover: () => setSituacao(null) }]} />
      )}

      {linhas.length === 0 ? (
        <div className="card overflow-hidden">
        <BarraDaLista esquerda={contadoresUi} />
        <div className="flex flex-col items-center gap-2 py-10 px-4 text-center" data-lista-vazia>
          <TrendingUp className="w-6 h-6 text-ink-subtle" />
          <p className="text-sm font-medium text-ink">Nenhum reajuste para decidir</p>
          <p className="text-xs text-ink-muted max-w-sm" data-reajustes-ligados={ligados?.ligados ?? 0}>{textoSemReajusteParaDecidir(ligados ?? { ligados: 0, proximo: null })}</p>
        </div>
        </div>
      ) : (
        <TabelaPro
          tela="contratos-reajustes"
          atributos={{ "data-reajustes-lista": true }}
          colunas={comLote ? [{ id: "sel", titulo: "Selecionar a página", fixa: true, largura: 36, cabecalho: <CheckboxSelecaoPagina />, classe: "pl-3" }, ...COLUNAS] : COLUNAS}
          linhas={mostradas.map((l) => ({
            id: l.contratoId,
            atributos: { "data-linha-reajuste": l.contratoId },
            titulos: { cliente: l.cliente },
            classe: "align-top",
            celulas: {
              sel: aplicavelNoLote(l) ? <CheckboxSelecao id={l.contratoId} rotulo={l.numero} /> : null,
              cliente: (
                <>
                  <p className="font-medium text-ink truncate">{l.cliente}</p>
                  <p className="text-[11px] text-ink-subtle truncate"><Link prefetch={false} href={`/contratos/${l.contratoId}`} className="hover:underline">{l.numero}</Link></p>
                </>
              ),
              aniversario: <span data-aniversario>{textoCompetencia(l.aniversario)}</span>,
              percentual: <span data-percentual>{textoPercentual(l.percentual)}</span>,
              valorAtual: <span className="text-ink-muted" data-valor-atual>{valorSemMoeda(l.valorAtual)}</span>,
              valorNovo: <span className="font-semibold text-ink" data-valor-novo>{valorSemMoeda(l.valorNovo)}</span>,
              situacao: <Situacao l={l} />,
              decidir: <Acoes l={l} />,
            },
          }))}
          cartoes={
            <ul className="divide-y divide-surface-border">
              <li><BarraDaLista esquerda={contadoresUi} /></li>
              {mostradas.map((l) => (
                <li key={l.contratoId} className="px-4 py-3 space-y-1.5" data-linha-reajuste={l.contratoId}>
                  <div className="flex items-start justify-between gap-2">
                    {comLote && aplicavelNoLote(l) && <span className="pt-0.5"><CheckboxSelecao id={l.contratoId} rotulo={l.numero} /></span>}
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-ink truncate">{l.cliente}</p>
                      <p className="text-xs text-ink-muted truncate"><Link prefetch={false} href={`/contratos/${l.contratoId}`} className="hover:underline">{l.numero}</Link> · aniversário {textoCompetencia(l.aniversario)}</p>
                    </div>
                    <Situacao l={l} />
                  </div>
                  <p className="text-sm text-ink tabular-nums" data-de-para>
                    {formatarMoeda(l.valorAtual)} → <span className="font-semibold">{formatarMoeda(l.valorNovo)}</span>
                    <span className="text-ink-muted"> · {textoPercentual(l.percentual)}</span>
                  </p>
                  <Acoes l={l} />
                </li>
              ))}
            </ul>
          }
          barra={contadoresUi}
        />
      )}

      <Modal aberto={!!dispensar} onFechar={() => setDispensar(null)} titulo="Dispensar o reajuste" tamanho="sm">
        {dispensar && (
          <div className="space-y-3" data-modal-dispensar>
            <p className="text-sm text-ink">
              O contrato {dispensar.numero} fica em {formatarMoeda(dispensar.valorAtual)} até o aniversário de {dispensar.aniversario.ano + 1}.
            </p>
            <label className="block text-sm font-medium text-ink" htmlFor="motivo-dispensa">Motivo (opcional)</label>
            <Textarea id="motivo-dispensa" rows={2} maxLength={300} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: cliente negociou manter o valor" />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setDispensar(null)}>Voltar</Button>
              <Button variant="danger" loading={ocupado === dispensar.contratoId} onClick={confirmarDispensa} data-confirmar-dispensa>Dispensar</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
