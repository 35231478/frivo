"use client";

import { rotuloDaOs } from "@/lib/os/rotulo";
import { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, CircleDashed, Clock, ExternalLink, XCircle } from "lucide-react";
import { AvatarTecnico } from "@/components/ui/avatar-tecnico";
import { cn, formatarData } from "@/lib/utils";
import { hojeBR } from "@/lib/periodo";
import { porDia, ROTULO_SITUACAO, separarAtividades, type AtividadeDoCliente, type SituacaoAtendimento } from "@/lib/clientes/atendimentos";
import { PrimeiraVez, SemPermissao, ErroAoCarregar } from "@/components/ui/sem-dado";

const COR: Record<SituacaoAtendimento, string> = {
  CONCLUIDA: "text-ok-texto", AGENDADA: "text-acento", EM_ANDAMENTO: "text-atencao-texto", CANCELADA: "text-atrasado-texto",
};
const ICONE: Record<SituacaoAtendimento, typeof CheckCircle2> = {
  CONCLUIDA: CheckCircle2, AGENDADA: Clock, EM_ANDAMENTO: CircleDashed, CANCELADA: XCircle,
};

/**
 * As atividades do cliente, como a aba Atendimento do Field: as Próximas em linhas curtas e, logo abaixo, as Feitas em
 * cartões por dia (24/12), com o responsável, o tipo de atendimento e a OS (que abre por cima da lista de OS). IN-20: no
 * Frivo ela é a vista "Atividades" da aba Histórico
 * (components/clientes/historico-cadastro.tsx). Só leitura (vem dos registros).
 */
export function AtividadesDoCliente({ clienteId, unidadeId, ativo }: { clienteId: string; /** Só as deste local */ unidadeId?: string; ativo: boolean }) {
  const [dados, setDados] = useState<{ atividades: AtividadeDoCliente[]; cortada?: boolean; semPermissao?: boolean } | null>(null);
  const [erro, setErro] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  useEffect(() => {
    if (!ativo || dados) return;
    let vivo = true;
    setErro(false);
    fetch(`/api/clientes/${clienteId}/atendimentos${unidadeId ? `?unidade=${encodeURIComponent(unidadeId)}` : ""}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(r)))
      .then((j) => { if (vivo) setDados(j); })
      .catch(() => { if (vivo) setErro(true); });
    return () => { vivo = false; };
  }, [ativo, dados, clienteId, unidadeId, tentativa]);

  if (erro) return (
    <ErroAoCarregar compacto oque="o atendimento" onTentar={() => setTentativa((t) => t + 1)} data-atendimento-erro />
  );
  if (!dados) return <p className="text-sm text-ink-muted">Carregando o atendimento…</p>;
  if (dados.semPermissao) return <SemPermissao compacto oque="as ordens de serviço" />;
  const atividades = dados.atividades ?? [];
  if (!atividades.length) return <PrimeiraVez compacto frase={`Nenhuma atividade para este ${unidadeId ? "local" : "cliente"}.`} data-atendimento-vazio />;

  const { proximas, feitas, canceladas } = separarAtividades(atividades);
  return (
    <div className="space-y-6" data-linha-do-tempo>
      {proximas.length > 0 && <Proximas itens={proximas} />}
      <section aria-labelledby="atividades-feitas" data-atividades-feitas>
        <Titulo id="atividades-feitas" texto="Feitas" total={feitas.length} />
        {feitas.length > 0 ? <PorDia itens={feitas} /> : <p className="text-sm text-ink-muted">Nenhuma visita concluída ainda.</p>}
      </section>
      {canceladas.length > 0 && (
        <details data-atividades-canceladas>
          <summary className="cursor-pointer text-sm text-acento max-md:py-3">Canceladas ({canceladas.length})</summary>
          <div className="mt-3"><PorDia itens={canceladas} /></div>
        </details>
      )}
      {dados.cortada && <p className="text-xs text-ink-muted">Mostrando as próximas mais perto e as feitas mais recentes. As outras estão em “Ordens de serviço”.</p>}
    </div>
  );
}

const Titulo = ({ id, texto, total }: { id: string; texto: string; total: number }) => (
  <h3 id={id} className="mb-3 text-base font-medium text-ink">{texto} <span className="text-sm font-normal text-ink-muted tabular-nums">{total}</span></h3>
);

/** Quantas próximas aparecem de saída: o ano do contrato fica recolhido, para as feitas estarem à vista */
const PROXIMAS_A_VISTA = 3;

/** As que vêm, em linhas curtas (dia, hora, tipo, quem vai e a OS); a linha toda abre a OS */
function Proximas({ itens }: { itens: AtividadeDoCliente[] }) {
  const [todas, setTodas] = useState(false);
  const hoje = hojeBR();
  return (
    <section aria-labelledby="atividades-proximas" data-atividades-proximas>
      <Titulo id="atividades-proximas" texto="Próximas" total={itens.length} />
      <ul className="divide-y divide-surface-border rounded-card border border-surface-border bg-white">
        {(todas ? itens : itens.slice(0, PROXIMAS_A_VISTA)).map((a) => {
          const atrasada = a.status === "AGENDADA" && !a.semData && formatarData(a.quando, "yyyy-MM-dd") < hoje;
          return (
            <li key={a.id} data-atividade-cliente={a.id}>
              <Link href={`/ordens/${a.os.id}`} title={`Abrir a ${rotuloDaOs(a.os.numero)}`} data-abrir-os={a.os.numero}
                className="flex min-h-[44px] flex-wrap items-center gap-x-3 gap-y-0.5 px-4 py-2 text-sm hover:bg-surface-alt">
                <span className="font-medium text-ink tabular-nums sm:w-40">{a.semData ? "Sem data" : `${formatarData(a.quando)}${a.semHorario ? "" : ` às ${formatarData(a.quando, "HH:mm")}`}`}</span>
                {a.status === "EM_ANDAMENTO" ? <span className={cn("font-medium", COR.EM_ANDAMENTO)}>Em andamento</span> : atrasada && <span className={cn("font-medium", COR.CANCELADA)}>Atrasada</span>}
                <span className="text-ink max-sm:order-last max-sm:basis-full sm:flex-1">{[a.tipo, a.responsavel?.nome ?? "Sem responsável"].filter(Boolean).join(" · ")}</span>
                <span className="ml-auto text-acento tabular-nums">{a.os.numero}</span>
              </Link>
            </li>
          );
        })}
      </ul>
      {itens.length > PROXIMAS_A_VISTA && (
        <button type="button" onClick={() => setTodas(!todas)} aria-expanded={todas} className="mt-2 text-sm text-acento hover:underline max-md:min-h-[44px]" data-ver-proximas>
          {todas ? "Mostrar menos" : `Ver todas (${itens.length})`}
        </button>
      )}
    </section>
  );
}

/** Os cartões por dia, como no Field */
function PorDia({ itens }: { itens: AtividadeDoCliente[] }) {
  return (
    <div className="space-y-5">
      {porDia(itens, (iso) => formatarData(iso)).map((d) => (
        <section key={d.dia} data-dia-atendimento={d.dia}>
          <h4 className="text-sm font-medium text-ink-muted mb-2 tabular-nums">{d.dia}</h4>
          <ul className="space-y-3">
            {d.itens.map((a) => {
              const Icone = ICONE[a.status];
              return (
                <li key={a.id} className="rounded-card border border-surface-border bg-white" data-atividade-cliente={a.id}>
                  <div className="flex items-center gap-2 px-4 py-2.5">
                    {a.responsavel && <AvatarTecnico nome={a.responsavel.nome} fotoUrl={a.responsavel.avatar} size={28} />}
                    <Icone className={cn("w-4 h-4", COR[a.status])} aria-hidden />
                    <span className="text-sm text-ink-muted">Atividade <span className={cn("font-medium", COR[a.status])}>{ROTULO_SITUACAO[a.status]}</span></span>
                    <span className="ml-auto text-sm text-ink-muted tabular-nums">{a.semHorario ? "sem horário" : formatarData(a.quando, "HH:mm")}</span>
                    <Link href={`/ordens/${a.os.id}`} className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-surface-border text-ink-muted hover:text-primary-700 hover:bg-primary-50"
                      title={`Abrir a ${rotuloDaOs(a.os.numero)}`} aria-label={`Abrir a ${rotuloDaOs(a.os.numero)}`} data-abrir-os={a.os.numero}>
                      <ExternalLink className="w-4 h-4" aria-hidden />
                    </Link>
                  </div>
                  <dl className="grid grid-cols-1 sm:grid-cols-3 gap-3 mx-3 mb-3 rounded-lg border border-surface-border px-3 py-2.5 text-sm">
                    <div><dt className="text-ink-muted">Responsável</dt><dd className="font-semibold text-ink">{a.responsavel?.nome ?? "—"}</dd></div>
                    <div><dt className="text-ink-muted">Tipo de atendimento</dt><dd className="font-semibold text-ink">{a.tipo ?? "—"}</dd></div>
                    <div><dt className="text-ink-muted">Ordem de serviço</dt><dd className="font-semibold text-ink tabular-nums">{a.os.numero}</dd></div>
                  </dl>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
