"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, CircleDashed, Clock, ExternalLink, XCircle } from "lucide-react";
import { AvatarTecnico } from "@/components/ui/avatar-tecnico";
import { cn, formatarData } from "@/lib/utils";
import { porDia, ROTULO_SITUACAO, type AtividadeDoCliente, type SituacaoAtendimento } from "@/lib/clientes/atendimentos";

const COR: Record<SituacaoAtendimento, string> = {
  CONCLUIDA: "text-ok-texto", AGENDADA: "text-acento", EM_ANDAMENTO: "text-atencao-texto", CANCELADA: "text-atrasado-texto",
};
const ICONE: Record<SituacaoAtendimento, typeof CheckCircle2> = {
  CONCLUIDA: CheckCircle2, AGENDADA: Clock, EM_ANDAMENTO: CircleDashed, CANCELADA: XCircle,
};

/**
 * A linha do tempo das atividades do cliente, como a aba Atendimento do Field: por dia, com o responsável, o tipo de
 * atendimento e a OS (que abre por cima da lista de OS). IN-20: no Frivo ela é a vista "Atividades" da aba Histórico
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
    <p className="text-sm text-perigo-texto" data-atendimento-erro>
      Não foi possível carregar o atendimento. <button type="button" className="underline" onClick={() => setTentativa((t) => t + 1)}>Tentar de novo</button>
    </p>
  );
  if (!dados) return <p className="text-sm text-ink-muted">Carregando o atendimento…</p>;
  if (dados.semPermissao) return <p className="text-sm text-ink-muted">Sem permissão para ver as ordens de serviço.</p>;
  const atividades = dados.atividades ?? [];
  if (!atividades.length) return <p className="text-sm text-ink-muted" data-atendimento-vazio>Nenhuma atividade para este {unidadeId ? "local" : "cliente"}.</p>;

  const dias = porDia(atividades, (iso) => formatarData(iso));
  return (
    <div className="space-y-5" data-linha-do-tempo>
      {dias.map((d) => (
        <section key={d.dia} data-dia-atendimento={d.dia}>
          <h3 className="text-sm font-medium text-ink-muted mb-2 tabular-nums">{d.dia}</h3>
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
                      title={`Abrir a OS ${a.os.numero}`} aria-label={`Abrir a OS ${a.os.numero}`} data-abrir-os={a.os.numero}>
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
      {dados.cortada && <p className="text-xs text-ink-muted">Mostrando as atividades mais recentes. As outras estão em “Ordens de serviço”.</p>}
    </div>
  );
}
