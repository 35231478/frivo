"use client";

import { useCallback, useEffect, useState } from "react";
import { CalendarClock, Check, Loader2, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { isoParaBr } from "@/components/ui/input-data";
import { toast } from "@/components/ui/avisos";
import type { DadosDoAceite } from "@/components/calendario/aceitar-na-gaveta";
import type { OpcaoDoChamado, SugestaoDoChamado as Sugestao } from "@/lib/despacho/sugestao-do-chamado";
import { chaveHojeBR, deLocalBR } from "@/lib/fuso";

const AJUDA = "Quem está livre e perto, com a habilidade do tipo de OS, no primeiro horário que cabe na jornada. Urgente fora do expediente: primeiro quem está de plantão, pela jornada cadastrada no colaborador. A agenda só muda depois de Aceitar e agendar.";
const SEM_CONEXAO = "Sem conexão. Tente de novo.";

const quando = (o: OpcaoDoChamado) => `${o.dia === chaveHojeBR() ? "Hoje, " : o.dia === chaveHojeBR(1) ? "Amanhã, " : ""}${isoParaBr(o.dia).slice(0, 5)} às ${o.hora}`;
const chave = (o: OpcaoDoChamado) => `${o.executor.tipo}:${o.executor.id}`;

/**
 * CHAMADO QUE SE RESOLVE: a solicitação já abre com quem vai e quando, e o motivo. "Aceitar e agendar" grava a opção marcada
 * pela rota de sempre; tocar numa alternativa só a marca. Horário tomado por outro aceite: a sugestão é lida de novo.
 */
export function SugestaoDoChamado({ id, onEscolher, onAceita, onTratada }: {
  id: string;
  /** Abre o agendamento completo; com a opção marcada, já preenchido por ela */
  onEscolher: (opcao: OpcaoDoChamado | null) => void;
  onAceita: () => void;
  /** Outra pessoa aceitou ou recusou antes */
  onTratada: () => void;
}) {
  const [lido, setLido] = useState<(DadosDoAceite & { sugestao: Sugestao }) | null>(null);
  const [marcada, setMarcada] = useState("");
  const [falha, setFalha] = useState("");
  const [aviso, setAviso] = useState("");
  const [salvando, setSalvando] = useState(false);

  const ler = useCallback(async (sinal?: AbortSignal) => {
    try {
      const r = await fetch(`/api/solicitacoes/${id}/aceite?sugestao=1`, { cache: "no-store", signal: sinal });
      const d = await r.json().catch(() => null);
      if (sinal?.aborted) return;
      if (!r.ok || !Array.isArray(d?.sugestao?.opcoes)) { setFalha(d?.erro ?? "Não foi possível montar a sugestão. Tente de novo."); return; }
      setLido(d); setFalha(""); setMarcada(d.sugestao.opcoes[0] ? chave(d.sugestao.opcoes[0]) : "");
    } catch { if (!sinal?.aborted) setFalha(SEM_CONEXAO); }
  }, [id]);
  useEffect(() => {
    const c = new AbortController();
    setLido(null); setFalha(""); setAviso("");
    void ler(c.signal);
    return () => c.abort();
  }, [ler]);

  const opcoes = lido?.sugestao.opcoes ?? [];
  const atual = opcoes.find((o) => chave(o) === marcada) ?? null;
  const contrato = lido?.contrato ?? null;
  // Mais de um contrato e nenhum sugerido: quem escolhe é a pessoa, no agendamento completo
  const faltaContrato = contrato?.modo === "escolher" && !contrato.contratoId;

  async function aceitar() {
    if (!lido || !atual || salvando) return;
    setSalvando(true); setAviso("");
    try {
      // A tela ficou aberta e a hora passou
      if ((deLocalBR(`${atual.dia}T${atual.hora}`)?.getTime() ?? 0) < Date.now() - 60_000) { await ler(); setAviso("O horário sugerido já passou. Confira a nova sugestão."); return; }
      const r = await fetch(`/api/solicitacoes/${id}/aceitar`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dataHora: `${atual.dia}T${atual.hora}`, descricao: lido.descricaoOriginal, prioridade: lido.prioridade, observacoes: lido.observacoes,
          unidadeId: lido.unidadeId, contratoId: contrato?.contratoId ?? null, equipamentoId: lido.equipamentoId, tipoOsId: lido.tipoOsSugeridoId,
          tecnicoIds: atual.tecnicoIds, responsavelId: atual.tecnicoIds[0], equipeId: atual.executor.tipo === "equipe" ? atual.executor.id : null,
        }),
      });
      const d = await r.json().catch(() => null);
      if (r.ok) { toast(`Solicitação ${lido.numero} aceita: ${isoParaBr(atual.dia)} às ${atual.hora}, com ${atual.executor.nome}.`); onAceita(); return; }
      if (r.status === 409 && d?.codigo !== "CONFLITO") { toast(d?.erro ?? "Esta solicitação já foi tratada."); onTratada(); return; }
      if (r.status === 409) { await ler(); setAviso("O horário acabou de ser ocupado. Confira a nova sugestão."); return; }
      setAviso(d?.erro ?? "Não foi possível aceitar a solicitação. Tente de novo.");
    } catch { setAviso(SEM_CONEXAO); } finally { setSalvando(false); }
  }

  const numeroDoContrato = contrato?.contratoId ? contrato.opcoes.find((o) => o.id === contrato.contratoId)?.numero : null;
  return (
    <section className="rounded-card border border-acento/40 bg-acento-claro/30 p-4 space-y-3" aria-label="Sugestão de agendamento" data-sugestao-chamado={id} data-carregando={(!lido && !falha) || undefined}>
      <h3 className="flex items-center gap-1.5 text-sm font-semibold text-ink"><CalendarClock className="w-4 h-4 text-acento" aria-hidden /> Sugestão de agendamento <Dica texto={AJUDA} rotulo="Sugestão de agendamento" /></h3>
      {falha ? (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-ink" role="alert" data-falha-sugestao>
          <span>{falha}</span><Button variant="secondary" onClick={() => { setFalha(""); void ler(); }}>Tentar de novo</Button>
        </div>
      ) : !lido ? <p className="flex items-center gap-2 text-sm text-ink-muted"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Carregando…</p>
        : !atual ? (
          <div className="flex flex-wrap items-center justify-between gap-2" data-sem-sugestao>
            <p className="text-sm text-ink">Nenhum colaborador livre com a habilidade deste tipo de OS.</p>
            <Button onClick={() => onEscolher(null)} data-escolher-horario>Escolher horário</Button>
          </div>
        ) : (
          <>
            {aviso && <p className="rounded-lg bg-atencao-claro px-3 py-2 text-sm text-atencao-texto" role="alert" data-aviso-sugestao>{aviso}</p>}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0" data-opcao-principal={chave(atual)}>
                <p className="text-base font-semibold text-ink break-words">{quando(atual)}, com {atual.executor.nome}</p>
                <p className="mt-0.5 text-sm text-ink-muted" data-motivo-sugestao>{atual.motivo}</p>
                {numeroDoContrato && <p className="mt-0.5 text-xs text-ink-muted" data-contrato-sugestao>Contrato {numeroDoContrato}</p>}
              </div>
              {faltaContrato
                ? <Button onClick={() => onEscolher(atual)} className="shrink-0" data-escolher-contrato>Escolher o contrato</Button>
                : <Button onClick={aceitar} loading={salvando} className="shrink-0" data-aceitar-sugestao><Check className="w-4 h-4" aria-hidden /> Aceitar e agendar</Button>}
            </div>
            {atual.noPrazo === false && lido.sugestao.prazo && (
              <p className="flex items-start gap-2 text-sm text-atencao-texto" data-fora-do-prazo><TriangleAlert className="w-4 h-4 mt-0.5 shrink-0" aria-hidden /> Depois do prazo do contrato: {lido.sugestao.prazo}.</p>
            )}
            {opcoes.length > 1 && (
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-ink-muted">Outras opções</p>
                <div className="grid gap-2 xl:grid-cols-2">
                  {opcoes.filter((o) => o !== atual).map((o) => (
                    <button key={chave(o)} type="button" disabled={salvando} onClick={() => { setMarcada(chave(o)); setAviso(""); }} data-alternativa={chave(o)}
                      className="min-h-11 rounded-lg border border-surface-border bg-white px-3 py-2 text-left hover:border-acento/40">
                      <span className="block text-sm font-medium text-ink break-words">{quando(o)}, com {o.executor.nome}</span>
                      <span className="block text-xs text-ink-muted">{o.motivo}{o.noPrazo === false ? ", depois do prazo do contrato" : ""}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
    </section>
  );
}
