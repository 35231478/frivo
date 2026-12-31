"use client";

import { rotuloDaOs } from "@/lib/os/rotulo";
import { useEffect, useState } from "react";
import { LinkSePode } from "@/components/ui/link-se-pode";
import { ArrowRight, Pencil, Plus, Replace, Wrench } from "lucide-react";
import { cn, formatarData } from "@/lib/utils";
import { porDia } from "@/lib/clientes/atendimentos";
import { fraseDaAlteracaoEquipamento, type AcaoEquipamento, type AlteracaoCampo } from "@/lib/equipamento/historico-cadastro";
import { PrimeiraVez, ErroAoCarregar } from "@/components/ui/sem-dado";

interface Registro { id: string; acao: AcaoEquipamento; quem: string | null; em: string; alteracoes: AlteracaoCampo[]; os?: { id: string; numero: string } | null }

/**
 * A aba Histórico do equipamento, como no Field: por dia, quem mudou o cadastro, com cada campo de e para, e
 * "Equipamento cadastrado por". As correções feitas em campo entram na mesma linha do tempo, com a OS. Só leitura:
 * busca uma vez, quando a aba abre.
 */
export function HistoricoCadastroEquipamento({ equipamentoId, ativo }: { equipamentoId: string; ativo: boolean }) {
  const [registros, setRegistros] = useState<Registro[] | null>(null);
  const [erro, setErro] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  useEffect(() => {
    if (!ativo || registros) return;
    let vivo = true;
    setErro(false);
    fetch(`/api/equipamentos/${equipamentoId}/historico-cadastro`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(r)))
      .then((j: { registros?: Registro[] }) => { if (vivo) setRegistros(Array.isArray(j?.registros) ? j.registros : []); })
      .catch(() => { if (vivo) setErro(true); });
    return () => { vivo = false; };
  }, [ativo, registros, equipamentoId, tentativa]);

  if (erro) return (
    <ErroAoCarregar compacto oque="o histórico" onTentar={() => setTentativa((t) => t + 1)} data-historico-erro />
  );
  if (!registros) return <p className="text-sm text-ink-muted">Carregando o histórico…</p>;
  if (!registros.length) return <PrimeiraVez compacto frase="Nenhuma alteração registrada." />;
  return (
    <div className="space-y-5" data-historico-equipamento>
      {porDia(registros.map((r) => ({ ...r, quando: r.em })), (iso) => formatarData(iso)).map((d) => (
        <section key={d.dia}>
          <h3 className="text-sm font-medium text-ink-muted mb-2 tabular-nums">{d.dia}</h3>
          <ul className="space-y-3">
            {d.itens.map((r) => (
              <li key={r.id} className="rounded-card border border-surface-border bg-white px-4 py-3" data-registro-cadastro={r.acao}>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-surface-alt text-ink-muted">
                    {r.acao === "CRIADO" ? <Plus className="w-3.5 h-3.5" aria-hidden /> : r.acao === "CAMPO" ? <Wrench className="w-3.5 h-3.5" aria-hidden /> : r.acao === "TROCADO" ? <Replace className="w-3.5 h-3.5" aria-hidden /> : <Pencil className="w-3.5 h-3.5" aria-hidden />}
                  </span>
                  <span className="text-sm font-medium text-ink">{fraseDaAlteracaoEquipamento(r.acao, r.quem)}</span>
                  {r.os && <LinkSePode href={`/ordens/${r.os.id}`} className="text-sm text-primary-600 hover:underline" data-os-do-registro>{rotuloDaOs(r.os.numero)}</LinkSePode>}
                  <span className="ml-auto text-sm text-ink-muted tabular-nums">{formatarData(r.em, "dd/MM/yyyy HH:mm")}</span>
                </div>
                {r.alteracoes.length > 0 && (
                  <ul className="mt-3 space-y-2">
                    {r.alteracoes.map((a) => (
                      <li key={a.campo} className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2" data-campo-alterado={a.campo}>
                        <Valor rotulo={a.rotulo} valor={a.de} selo="De" tom="perigo" />
                        <ArrowRight className="w-4 h-4 text-ink-muted" aria-hidden />
                        <Valor rotulo={a.rotulo} valor={a.para} selo="Para" tom="ok" />
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function Valor({ rotulo, valor, selo, tom }: { rotulo: string; valor: string | null; selo: string; tom: "perigo" | "ok" }) {
  return (
    <div className="rounded-lg border border-surface-border bg-surface-page px-3 py-2 min-w-0 flex items-start gap-2">
      <div className="min-w-0 flex-1">
        <p className="text-xs text-ink-muted">{rotulo}</p>
        <p className="text-sm text-ink break-words whitespace-pre-wrap">{valor ?? "-"}</p>
      </div>
      <span className={cn("text-[11px] font-semibold px-2 py-0.5 rounded-full", tom === "perigo" ? "bg-atrasado-claro text-atrasado-texto" : "bg-ok-claro text-ok-texto")}>{selo}</span>
    </div>
  );
}
