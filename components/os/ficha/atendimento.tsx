"use client";

import { ABAIXO_DO_CABECALHO } from "@/components/os/ficha/ancora";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { forwardRef, useMemo, useState, type ReactNode } from "react";
import { ATIVIDADES_MAX, OsAtividades } from "@/components/os/os-atividades";
import { tituloAtividades } from "@/lib/os/ficha/geral-field";
import { OsVisitas } from "@/components/os/os-visitas";
import { useEnviosRelatorio } from "@/components/os/envio-relatorio-atividade";
import { AtendimentoDaVisita, useAtendimentoDasVisitas } from "@/components/os/ficha/atendimento-visita";
import { PrecisaDeVoce } from "@/components/os/ficha/precisa-de-voce";
import { ehOsGrande, feitosDaVisita, pendentesDaOs } from "@/lib/os/ficha/os-grande";
import { numerarVisitas } from "@/lib/os/visitas";
import { ordenarParaPainel, resumoDoPainel } from "@/lib/os/painel-atividades";
import type { AdicionalOs } from "@/components/os/os-adicionais";
import type { FotoGaleria } from "@/lib/os/galeria";
import { cn } from "@/lib/utils";

/** As visitas que abrem sozinhas e trazem o atendimento (os adicionais delas aparecem nelas, não no bloco da OS) */
export const visitaComAtendimento = (a: { status: string }) => a.status === "EM_ANDAMENTO" || a.status === "CONCLUIDA";

/**
 * FICHA DA OS (parte 2): O ATENDIMENTO NA FRENTE. As visitas saem da coluna lateral e vêm para o alto da tela, antes
 * das abas. É a mesma lista de antes (nova atividade, editar, excluir, status, executar, presentes, recado, plano de
 * visitas, lista de equipamentos) e, em cada visita que já começou, o atendimento: equipamento por equipamento, com o
 * relato, o checklist, as fotos e os adicionais, e o relatório no rodapé. A confirmação do cliente fecha o bloco.
 *
 * Guarda `data-painel-atividades` e a ref: os links antigos (?aba=atividades) e a próxima ação "Acompanhar" rolam até
 * aqui, como rolavam até o painel.
 */
export const AtendimentoOs = forwardRef<HTMLElement, {
  os: any;
  /** A versão da OS (lib/os/versao-server): ao mudar, o atendimento das visitas é lido de novo */
  versao?: string;
  destacado?: boolean;
  onMudou: () => void;
  onVerRelatorio: () => void;
  /** A confirmação do cliente, no fim do atendimento */
  rodape?: ReactNode;
  /** Abrir uma visita de fora (o "Decidir adicionais" da próxima ação): os cartões vêm fechados, como no Field */
  abrirVisita?: { id: string; vez: number } | null;
  /** Parte 2: o lápis do cartão abre a página "Editar atividade" */
  onEditarAtividade?: (a: any) => void;
  /** "Agendar visita" da OS sem atividade: abre o formulário da nova (o número muda a cada pedido) */
  abrirNova?: number;
}>(function AtendimentoOs({ os, versao = "", destacado, onMudou, onVerRelatorio, rodape, abrirVisita, onEditarAtividade, abrirNova }, ref) {
  const { pode } = usePermissoes();
  const resumo = resumoDoPainel(os.atividades ?? []);
  const { dados: envios, recarregar } = useEnviosRelatorio(os.id);
  const adicionais: AdicionalOs[] = os.servicosAdicionais ?? [];
  const fotos: FotoGaleria[] = os.galeria?.fotos ?? [];
  const atividades: any[] = os.atividades ?? [];
  // Parte 6: o atendimento de todas as visitas que começaram (o Precisa de você e o "N de M feitos" das recolhidas)
  const comecadas = useMemo(() => ordenarParaPainel(atividades).filter(visitaComAtendimento), [atividades]);
  const [tentativa, setTentativa] = useState(0);
  const atendimentos = useAtendimentoDasVisitas(os.id, comecadas, `${tentativa}:${versao}`);
  const grande = ehOsGrande(atividades);
  const pendentes = grande
    ? pendentesDaOs(comecadas.flatMap((a) => { const l = atendimentos[a.id]; return Array.isArray(l) ? [{ atividadeId: a.id, linhas: l }] : []; }), adicionais)
    : [];
  const numeros = numerarVisitas(atividades.filter((a) => a.planoVisitasId));
  const nomeDaVisita = (id: string) => {
    const n = numeros.get(id);
    return n ? `Visita ${n.numero} de ${n.total}` : atividades.find((a) => a.id === id)?.titulo ?? "";
  };
  // "Ver na visita": abre a visita (se recolhida) e leva até o equipamento
  const [lugarDoConvite, setLugarDoConvite] = useState<HTMLElement | null>(null);
  const [foco, setFoco] = useState<{ atividadeId: string; equipamentoId: string; vez: number } | null>(null);
  const abrir = useMemo(() => {
    const deFora = abrirVisita ? { id: abrirVisita.id, vez: abrirVisita.vez * 2 + 1 } : null;
    const daqui = foco ? { id: foco.atividadeId, vez: foco.vez * 2 } : null;
    return daqui && (!deFora || foco!.vez >= abrirVisita!.vez) ? daqui : deFora;
  }, [foco, abrirVisita]);
  const focoDa = useMemo(() => (id: string) => (foco?.atividadeId === id ? { equipamentoId: foco.equipamentoId, vez: foco.vez } : null), [foco]);
  return (
    <section
      ref={ref} data-painel-atividades data-atendimento-os data-destacado={destacado ? "" : undefined} aria-labelledby="titulo-atendimento-os" tabIndex={-1}
      className={cn("bg-surface-page rounded-card border shadow-card transition-shadow outline-none", ABAIXO_DO_CABECALHO,
        destacado ? "border-acento ring-4 ring-acento/15" : "border-surface-border")}
    >
      <OsAtividades
        abrirNova={abrirNova}
        key={(os.atividades ?? []).map((a: any) => `${a.id}:${a.planoVisitasId ?? ""}:${a.dataAgendada ?? ""}`).join("|")}
        osId={os.id} atividades={os.atividades ?? []} clienteId={os.cliente?.id} unidadeId={os.unidadeId} onMudou={onMudou}
        tipoOsPadrao={os.tipoOsId ?? ""}
        semNova={os.status === "CONCLUIDA" && !os.statusManual && !pode("ordens", "reabrir")}
        osCancelada={os.status === "CANCELADA"}
        novaNoTopo
        field
        onCompartilhar={() => onVerRelatorio()}
        onEditarAtividade={onEditarAtividade}
        cabecalho={(botaoNova) => (
          <div className="flex items-center justify-between gap-3 px-4 pt-4 pb-3 border-b border-surface-linha">
            <div className="min-w-0">
              <h2 id="titulo-atendimento-os" className="text-base font-semibold text-ink" data-titulo-atividades>
                {tituloAtividades(atividades.length, ATIVIDADES_MAX)}
              </h2>
              {/* Como no Field, só "Atividades (n/20)": a linha de baixo aparece quando diz algo a mais (concluídas ou canceladas) */}
              {(resumo.concluidas > 0 || resumo.total !== atividades.length) && (
                <p className="text-xs font-medium text-ink-muted mt-0.5 truncate" data-resumo-painel>{resumo.texto}</p>
              )}
            </div>
            {botaoNova}
          </div>
        )}
        antesDaLista={<>
          <PrecisaDeVoce pendentes={pendentes} nomeDaVisita={nomeDaVisita}
            onVer={(atividadeId, equipamentoId) => setFoco((f) => ({ atividadeId, equipamentoId, vez: (f?.vez ?? 0) + 1 }))} />
          <OsVisitas osId={os.id} onMudou={onMudou} lugarDoConvite={lugarDoConvite} />
        </>}
        depoisDaLista={<div ref={setLugarDoConvite} className="empty:hidden" data-lugar-do-convite />}
        abrir={abrir}
        noCabecalho={(a) => {
          const l = visitaComAtendimento(a) ? atendimentos[a.id] : null;
          const f = Array.isArray(l) ? feitosDaVisita(l) : null;
          return f ? (
            <span data-feitos-visita={`${f.feitos}/${f.total}`}
              className={cn("text-[10px] font-medium px-1.5 py-0.5 rounded-full border", f.feitos === f.total ? "bg-ok-claro border-ok/20 text-ok-texto" : "bg-surface-page border-surface-border text-ink-muted")}>
              {f.texto}
            </span>
          ) : null;
        }}
        atendimento={(a) => (visitaComAtendimento(a) ? (
          <AtendimentoDaVisita
            osId={os.id}
            atividade={a}
            atendimento={atendimentos[a.id]} onTentar={() => setTentativa((n) => n + 1)}
            foco={focoDa(a.id)}
            adicionais={adicionais.filter((x) => x.atividadeId === a.id)}
            fotos={fotos.filter((f) => f.atividade?.id === a.id && f.origem === "EXECUCAO")}
            envio={envios ? { envios: envios.atividades[a.id]?.envios ?? [], onMudou: recarregar } : null}
            onVerRelatorio={onVerRelatorio}
          />
        ) : null)}
      />
      {rodape && <div className="px-4 pb-4 empty:hidden" data-rodape-atendimento>{rodape}</div>}
    </section>
  );
});
