"use client";

/**
 * ASSUMIR VISITA (24/12) no Hoje: "Visitas da equipe", fechada, no fim da lista. Um toque em "Assumir" passa a visita;
 * assumida, ela entra no dia com o "Desfazer" no próprio cartão (LinhaDaAssumida), enquanto ninguém começou, e sai daqui: uma
 * linha só por visita. Sem sinal, o pedido espera aqui, à vista, e o servidor confere na volta.
 * A empresa que não ligou não recebe a lista, e nada aparece (lib/tecnico/assumir-visita-server).
 */
import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { CARTAO } from "@/components/tecnico/grade";
import { useTecnico } from "@/components/tecnico/contexto";
import { houveResposta, pedidoDaVisita, situacaoDosPedidos, type VisitaDaEquipe } from "@/lib/tecnico/assumir-visita";
import type { OperacaoFila } from "@/lib/tecnico/offline/tipos";

const ACAO = "shrink-0 -my-1.5 min-h-[44px] px-3 text-sm font-semibold text-primary-700 touch-target disabled:opacity-60";

/** O toque em Assumir ou Desfazer: grava o pedido no aparelho (sobe com sinal) */
function useTrocaDaVisita() {
  const { motor } = useTecnico();
  const [ocupada, setOcupada] = useState<string | null>(null);
  async function tocar(v: VisitaDaEquipe, tipo: "assumirVisita" | "devolverVisita") {
    if (!motor || ocupada) return;
    setOcupada(v.atividadeId);
    try {
      // O pedido contrário ainda no aparelho sai da fila; se já subiu, vai o inverso
      const p = (await motor.banco.filaDaAtividade(v.atividadeId)).filter((o) => o.tipo === "assumirVisita" || o.tipo === "devolverVisita").pop();
      if (p?.seq !== undefined && p.estado === "pendente" && p.tipo !== tipo && (await motor.retirarPendentes([p.seq]))) return;
      if (p?.seq !== undefined && p.estado === "erro") await motor.descartar(p.seq);
      await motor.registrar([tipo === "assumirVisita"
        ? { tipo, atividadeId: v.atividadeId, osNumero: v.osNumero, dados: { deTecnicoId: v.colega.id } }
        : { tipo, atividadeId: v.atividadeId, osNumero: v.osNumero, dados: {} }]);
    } finally { setOcupada(null); }
  }
  return { ocupada, tocar };
}

/** No cartão do dia da visita assumida: de quem veio e o Desfazer. */
export function LinhaDaAssumida({ v, className }: { v: VisitaDaEquipe; className?: string }) {
  const { motor, usuario } = useTecnico();
  const { ocupada, tocar } = useTrocaDaVisita();
  return (
    <div className={cn("min-h-[44px] py-1.5 flex items-center gap-2", className)} data-assumida={v.atividadeId}>
      <span className="min-w-0 flex-1 text-sm text-ink-muted break-words" data-com-quem>Assumida de {v.colega.nome}</span>
      {motor && usuario.podeGravar && (
        <button type="button" disabled={!!ocupada} className={ACAO} onClick={() => void tocar(v, "devolverVisita")} aria-label={`Desfazer ${v.osNumero}`} data-acao-visita="desfazer">Desfazer</button>
      )}
    </div>
  );
}

export function VisitasDaEquipe({ visitas, noDia, fila, listaEm, onMudou }: {
  visitas?: VisitaDaEquipe[]; /** As visitas que já têm cartão no dia: a assumida aparece só lá */ noDia?: ReadonlySet<string>;
  fila: OperacaoFila[]; listaEm?: number | null; onMudou: () => void;
}) {
  const { motor, usuario } = useTecnico();
  const [aberta, setAberta] = useState(false);
  const { ocupada, tocar } = useTrocaDaVisita();
  // O servidor respondeu: a visita entra (ou sai) do dia sem precisar puxar a tela
  const pedidos = situacaoDosPedidos(fila);
  const antes = useRef(pedidos);
  useEffect(() => { if (houveResposta(antes.current, pedidos)) onMudou(); antes.current = pedidos; }, [pedidos, onMudou]);

  const recusadas = fila.filter((o) => (o.tipo === "assumirVisita" || o.tipo === "devolverVisita") && o.estado === "erro");
  if (!visitas || !motor || !usuario.podeGravar) return null;
  const linhas = visitas.map((v) => {
    const p = pedidoDaVisita(fila, v.atividadeId, listaEm);
    const vale = p && p.estado !== "erro" ? p : null;
    return { v, minha: vale ? vale.tipo === "assumirVisita" : v.assumida, semSinal: vale?.estado === "pendente" };
  });
  const minhas = linhas.filter((l) => l.minha && !noDia?.has(l.v.atividadeId));
  const livres = linhas.filter((l) => !l.minha);
  if (!minhas.length && !livres.length && !recusadas.length) return null;

  const linha = ({ v, minha, semSinal }: (typeof linhas)[number]) => (
    <li key={v.atividadeId} className={cn(CARTAO, "flex items-start gap-3 pl-4 pr-1 pt-3")} data-visita-equipe={v.atividadeId} data-assumida={minha || undefined}>
      <span className="w-[4.5rem] shrink-0 tabular-nums leading-tight text-ink">
        <span className={cn("block font-bold", v.hora ? "text-base" : "text-xs")}>{v.hora ?? "Sem hora"}</span>
        <span className="block text-xs text-ink-subtle whitespace-nowrap">{v.osNumero}</span>
      </span>
      {/* O tipo e o cliente com a largura toda; o botão embaixo, ao lado de quem está com a visita */}
      <div className="min-w-0 flex-1 leading-snug">
        {v.tipoOs && <span className="block pr-3 font-semibold text-ink break-words" data-tipo-os-texto>{v.tipoOs}</span>}
        {(v.cliente || v.cidade) && <span className="block pr-3 text-sm text-ink-muted break-words">{[v.cliente, v.cidade].filter(Boolean).join(", ")}</span>}
        <div className="min-h-[44px] py-1.5 flex items-center gap-2">
          <span className="min-w-0 flex-1 text-sm text-ink-muted break-words" data-com-quem>{minha ? (semSinal ? "Assumida, aguardando sinal" : `Assumida de ${v.colega.nome}`) : `Com ${v.colega.nome}`}</span>
          <button type="button" disabled={ocupada === v.atividadeId} className={ACAO} onClick={() => void tocar(v, minha ? "devolverVisita" : "assumirVisita")}
            aria-label={`${minha ? "Desfazer" : "Assumir"} ${v.osNumero}`} data-acao-visita={minha ? "desfazer" : "assumir"}>{minha ? "Desfazer" : "Assumir"}</button>
        </div>
      </div>
    </li>
  );
  return (
    <section className="space-y-2" data-visitas-da-equipe>
      {recusadas.map((o) => (
        <div key={o.seq} role="alert" className={cn(CARTAO, "flex items-center gap-2 pl-4 pr-1 py-1 text-sm text-ink")} data-visita-recusada={o.atividadeId}>
          <span className="min-w-0 flex-1">{o.osNumero ? `${o.osNumero}: ` : ""}{o.erro}</span>
          <button type="button" className={ACAO} onClick={() => void motor.descartar(o.seq!)}>Fechar</button>
        </div>
      ))}
      {minhas.length > 0 && <ul className="space-y-2">{minhas.map(linha)}</ul>}
      {livres.length > 0 && (
        <button type="button" onClick={() => setAberta((x) => !x)} aria-expanded={aberta} data-abrir-equipe
          className="w-full min-h-[44px] px-1 flex items-center gap-2 text-sm font-semibold text-ink-muted touch-target">
          Visitas da equipe <span className="tabular-nums">({livres.length})</span>
          <ChevronDown className={cn("w-4 h-4 ml-auto", aberta && "rotate-180")} aria-hidden />
        </button>
      )}
      {aberta && livres.length > 0 && <ul className="space-y-2">{livres.map(linha)}</ul>}
    </section>
  );
}
