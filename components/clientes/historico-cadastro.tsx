"use client";

import { useEffect, useState } from "react";
import { ArrowRight, Pencil, Plus } from "lucide-react";
import { HistoricoCliente } from "@/components/clientes/historico-cliente";
import { AtividadesDoCliente } from "@/components/clientes/atividades-cliente";
import { AtendimentoCliente } from "@/components/forms/atendimento-cliente";
import { cn, formatarData } from "@/lib/utils";
import { porDia } from "@/lib/clientes/atendimentos";
import { fraseDaAlteracao, type AcaoCliente, type AlteracaoCampo } from "@/lib/clientes/alteracoes";
import { PrimeiraVez, ErroAoCarregar } from "@/components/ui/sem-dado";

interface Registro { id: string; acao: AcaoCliente; quem: string | null; em: string; alteracoes: AlteracaoCampo[] }

/** As vistas da aba Histórico, na ordem da tela */
export const VISTAS_HISTORICO = [
  ["atividades", "Atividades"], ["os", "Ordens de serviço"], ["cadastro", "Cadastro"], ["tudo", "Tudo o que aconteceu"],
] as const;
export type VistaHistorico = (typeof VISTAS_HISTORICO)[number][0];

/**
 * A aba Histórico do cliente. IN-20 (decisão do Edione, 17/12): a antiga aba "Atendimento" (que se confundia com a tela
 * Atendimento) entrou aqui, e a ficha tem um Histórico só:
 *  - "Atividades": a linha do tempo das atividades, como o Atendimento do Field;
 *  - "Ordens de serviço": as OS do cliente, com período, busca e Nova OS;
 *  - "Cadastro": como no Field, por dia, quem atualizou o cliente, com cada campo de e para;
 *  - "Tudo o que aconteceu": OS, orçamentos, cobranças, portal, e-mails...
 * Cada vista só busca quando é aberta pela primeira vez, e fica guardada ao trocar. Só leitura.
 */
export function HistoricoCadastroCliente({ clienteId, ativo }: { clienteId: string; ativo: boolean }) {
  const [vista, setVista] = useState<VistaHistorico>("atividades");
  const [abertas, setAbertas] = useState<Set<VistaHistorico>>(() => new Set(["atividades"]));
  const abrir = (v: VistaHistorico) => { setVista(v); setAbertas((a) => (a.has(v) ? a : new Set(a).add(v))); };
  const ve = (v: VistaHistorico) => ativo && vista === v;
  return (
    <div className="space-y-4" data-historico-field>
      <div className="inline-flex flex-wrap rounded-lg border border-surface-border bg-white p-0.5" role="tablist" aria-label="O que ver no histórico">
        {VISTAS_HISTORICO.map(([id, rotulo]) => (
          <button key={id} type="button" role="tab" aria-selected={vista === id} onClick={() => abrir(id)} data-vista-historico={id}
            className={cn("px-3 h-8 rounded-md text-sm font-medium", vista === id ? "bg-primary-500 text-white" : "text-ink-muted hover:text-ink")}>
            {rotulo}
          </button>
        ))}
      </div>
      {abertas.has("atividades") && <div hidden={vista !== "atividades"}><AtividadesDoCliente clienteId={clienteId} ativo={ve("atividades")} /></div>}
      {abertas.has("os") && <div hidden={vista !== "os"}><AtendimentoCliente clienteId={clienteId} ativo={ve("os")} /></div>}
      {abertas.has("cadastro") && <div hidden={vista !== "cadastro"}><HistoricoDoCadastro url={`/api/clientes/${clienteId}/alteracoes`} ativo={ve("cadastro")} /></div>}
      {abertas.has("tudo") && <div hidden={vista !== "tudo"}><HistoricoCliente clienteId={clienteId} ativo={ve("tudo")} /></div>}
    </div>
  );
}

/** Por dia, quem mudou o cadastro e cada campo de e para. Serve ao cliente e ao local (`alvo`) */
export function HistoricoDoCadastro({ url, ativo, alvo }: { url: string; ativo: boolean; alvo?: string }) {
  const [registros, setRegistros] = useState<Registro[] | null>(null);
  const [erro, setErro] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  useEffect(() => {
    if (!ativo || registros) return;
    let vivo = true;
    setErro(false);
    fetch(url, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(r)))
      .then((j: { registros: Registro[] }) => { if (vivo) setRegistros(Array.isArray(j?.registros) ? j.registros : []); })
      .catch(() => { if (vivo) setErro(true); });
    return () => { vivo = false; };
  }, [ativo, registros, url, tentativa]);

  if (erro) return (
    <ErroAoCarregar compacto oque="o histórico" onTentar={() => setTentativa((t) => t + 1)} />
  );
  if (!registros) return <p className="text-sm text-ink-muted">Carregando o histórico…</p>;
  if (!registros.length) return <PrimeiraVez compacto frase="Nenhuma alteração registrada." />;
  return (
    <div className="space-y-5" data-historico-cadastro>
      {porDia(registros.map((r) => ({ ...r, quando: r.em })), (iso) => formatarData(iso)).map((d) => (
        <section key={d.dia}>
          <h3 className="text-sm font-medium text-ink-muted mb-2 tabular-nums">{d.dia}</h3>
          <ul className="space-y-3">
            {d.itens.map((r) => (
              <li key={r.id} className="rounded-card border border-surface-border bg-white px-4 py-3" data-registro-cadastro={r.acao}>
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-surface-alt text-ink-muted">
                    {r.acao === "CRIADO" ? <Plus className="w-3.5 h-3.5" aria-hidden /> : <Pencil className="w-3.5 h-3.5" aria-hidden />}
                  </span>
                  <span className="text-sm font-medium text-ink">{fraseDaAlteracao(r.acao, r.quem, alvo)}</span>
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
