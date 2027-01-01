"use client";

import { valorDoOrcamentoNaOs } from "@/lib/os/valor-do-orcamento-na-os";
import { rotuloDaOs } from "@/lib/os/rotulo";
import { semAcento } from "@/lib/listagem";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ClipboardList, FileSignature, FileText, HardHat, Link2, Plus, Search, Unlink, X, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatarMoeda, LABELS_STATUS_ORCAMENTO } from "@/lib/utils";
import { useModulos } from "@/components/providers/modulos-provider";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { confirmar, toast } from "@/components/ui/avisos";
import {
  ROTULO_TIPO_VINCULO, filtrarVinculos, nomeDaOs, tiposDeVinculo, vinculosDaOs,
  type OsLigada, type OsParaVinculos, type TipoVinculo,
} from "@/lib/os/ficha/vinculos-field";
import { PrimeiraVez, SemResultado, ErroAoCarregar } from "@/components/ui/sem-dado";

/**
 * OS IGUAL AO FIELD, PARTE 4: a aba Vínculos. No topo, "Filtrar por" e "Adicionar vínculo"; embaixo, uma linha por
 * vínculo, com o ícone do tipo, o nome e o detalhe, que abre o que está ligado. O contrato, o PMOC, a obra e os
 * orçamentos vêm da própria OS; "Adicionar vínculo" liga outra OS (vale nas duas) ou um orçamento do mesmo cliente. O
 * contrato e a obra mudam a cobrança: seguem na edição da OS e no projeto, com as regras deles.
 */

const ICONE: Record<TipoVinculo, LucideIcon> = { contrato: FileSignature, pmoc: ClipboardList, obra: HardHat, orcamento: FileText, os: Link2 };

type OsAchada = Omit<OsLigada, "vinculoId">;
interface OrcamentoLivre { id: string; codigo: string; nome: string; status: string; tipo: string; totalGeral: unknown; valorMensal: unknown }

export function VinculosAba({ osId, os, ligadasIniciais = null, podeEditar, onContagem }: {
  osId: string;
  os: OsParaVinculos;
  /** Para os testes: a lista já pronta (sem ir ao servidor) */
  ligadasIniciais?: OsLigada[] | null;
  podeEditar: boolean;
  /** O número da aba (o que a OS já tem mais as OS ligadas) */
  onContagem?: (n: number) => void;
}) {
  const [ligadas, setLigadas] = useState<OsLigada[]>(ligadasIniciais ?? []);
  const [carregando, setCarregando] = useState(!ligadasIniciais);
  const [filtro, setFiltro] = useState<TipoVinculo | "todos">("todos");
  const [adicionando, setAdicionando] = useState(false);
  const router = useRouter();
  const { pode } = usePermissoes();
  const temOrcamentos = useModulos().tem("orcamentos");
  // O orçamento tem valor: a mesma regra do cartão Orçamentos (e a rota confere)
  const podeOrcamento = podeEditar && pode("orcamentos", "visualizar") && temOrcamentos;
  const [falhou, setFalhou] = useState(false);
  const [tentativa, setTentativa] = useState(0);

  useEffect(() => {
    if (ligadasIniciais) return;
    let vivo = true;
    fetch(`/api/ordens/${osId}/vinculos`).then((r) => (r.ok ? r.json() : Promise.reject())).then((d) => {
      if (vivo && d?.ligadas) setLigadas(d.ligadas);
    }).catch(() => { if (vivo) setFalhou(true); }).finally(() => vivo && setCarregando(false));
    return () => { vivo = false; };
  }, [osId, ligadasIniciais, tentativa]);

  const lista = useMemo(() => vinculosDaOs(os, ligadas), [os, ligadas]);
  const tipos = useMemo(() => tiposDeVinculo(lista), [lista]);
  const visiveis = filtrarVinculos(lista, tipos.includes(filtro as TipoVinculo) ? filtro : "todos");
  // Sem nenhum vínculo, o botão fica no meio, com o vazio, como no Field
  const vazia = !carregando && lista.length === 0;
  useEffect(() => { if (!carregando) onContagem?.(lista.length); }, [carregando, lista.length, onContagem]);

  async function ligar(outra: OsAchada) {
    const r = await fetch(`/api/ordens/${osId}/vinculos`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ vinculadaId: outra.id }) });
    const d = await r.json().catch(() => null);
    if (!r.ok) { toast(d?.erro ?? "Não foi possível vincular. Tente de novo.", "erro"); return; }
    setLigadas((l) => [...l, d.ligada]);
    setAdicionando(false);
    toast(`${rotuloDaOs(outra.numero)} vinculada.`);
  }

  async function ligarOrcamento(o: OrcamentoLivre) {
    const r = await fetch(`/api/ordens/${osId}/orcamentos`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ orcamentoId: o.id }) }).catch(() => null);
    if (!r?.ok) { toast((await r?.json().catch(() => null))?.erro ?? "Não foi possível vincular o orçamento. Tente de novo.", "erro"); return; }
    setAdicionando(false);
    toast(`Orçamento ${o.codigo} vinculado.`);
    router.refresh();
  }

  async function desfazer(vinculoId: string, nome: string) {
    const ok = await confirmar({ titulo: "Remover vínculo?", mensagem: `${nome} deixa de aparecer nos vínculos desta OS (e esta OS, nos dela).`, confirmarTexto: "Remover", perigo: true });
    if (!ok) return;
    const r = await fetch(`/api/ordens/${osId}/vinculos?vinculoId=${encodeURIComponent(vinculoId)}`, { method: "DELETE" });
    if (!r.ok) { toast("Não foi possível remover o vínculo. Tente de novo.", "erro"); return; }
    setLigadas((l) => l.filter((x) => x.vinculoId !== vinculoId));
  }

  return (
    <section className="space-y-4" data-aba-vinculos>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex items-center gap-2 text-sm text-ink-muted min-w-0">
          <span className="shrink-0">Filtrar por:</span>
          <select value={filtro} onChange={(e) => setFiltro(e.target.value as TipoVinculo | "todos")} aria-label="Filtrar vínculos" data-filtro-vinculos
            className="min-w-0 max-w-[14rem] truncate bg-transparent text-sm font-semibold text-acento rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-acento cursor-pointer">
            <option value="todos">Todos os vínculos</option>
            {tipos.map((t) => <option key={t} value={t}>{ROTULO_TIPO_VINCULO[t]}</option>)}
          </select>
        </label>
        {podeEditar && !adicionando && !vazia && (
          <Button type="button" size="sm" onClick={() => setAdicionando(true)} data-adicionar-vinculo>Adicionar vínculo <Plus className="w-4 h-4" /></Button>
        )}
      </div>

      {adicionando && <AdicionarVinculo osId={osId} jaLigadas={ligadas.map((l) => l.id)} comOrcamento={podeOrcamento} onOs={ligar} onOrcamento={ligarOrcamento} onFechar={() => setAdicionando(false)} />}

      {carregando ? (
        <p className="text-sm text-ink-muted py-6 text-center">Carregando…</p>
      ) : falhou ? (
        <ErroAoCarregar oque="os vínculos" onTentar={() => { setFalhou(false); setCarregando(true); setTentativa((n) => n + 1); }} />
      ) : visiveis.length === 0 ? (
        <PrimeiraVez zero frase="Nenhum vínculo nesta OS." texto="As OS e os orçamentos ligados a esta OS aparecem aqui."
          acao={podeEditar && !adicionando && <Button type="button" size="sm" onClick={() => setAdicionando(true)} data-adicionar-vinculo>Adicionar vínculo <Plus className="w-4 h-4" /></Button>} data-vinculos-vazio />
      ) : (
        <ul className="divide-y divide-surface-linha border border-surface-border rounded-lg overflow-hidden" data-lista-vinculos>
          {visiveis.map((v) => {
            const Icone = ICONE[v.tipo];
            return (
              <li key={v.chave} className="flex items-center gap-3 px-3 py-2.5 bg-white" data-vinculo={v.tipo}>
                <span className="w-9 h-9 rounded-full bg-surface-page border border-surface-border flex items-center justify-center shrink-0" aria-hidden>
                  <Icone className="w-4 h-4 text-ink-muted" />
                </span>
                <Link href={v.href} className="min-w-0 flex-1 group">
                  <span className="block text-sm font-medium text-ink group-hover:text-acento truncate">{v.nome}</span>
                  <span className="block text-xs text-ink-muted truncate">{ROTULO_TIPO_VINCULO[v.tipo]}{v.detalhe ? ` · ${v.detalhe}` : ""}</span>
                </Link>
                {podeEditar && v.vinculoId && (
                  <Button type="button" variant="ghost" size="sm" onClick={() => desfazer(v.vinculoId!, v.nome)} aria-label={`Remover o vínculo com ${v.nome}`} data-remover-vinculo>
                    <Unlink className="w-4 h-4" />
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** "Adicionar vínculo": primeiro o tipo (ordem de serviço ou orçamento), depois a busca */
function AdicionarVinculo({ osId, jaLigadas, comOrcamento, onOs, onOrcamento, onFechar }: {
  osId: string; jaLigadas: string[]; comOrcamento: boolean; onOs: (o: OsAchada) => void; onOrcamento: (o: OrcamentoLivre) => void; onFechar: () => void;
}) {
  const [tipo, setTipo] = useState<"os" | "orcamento">("os");
  return (
    <div className="border border-surface-border rounded-lg p-3 space-y-3 bg-surface-page" data-adicionando-vinculo={tipo}>
      <div className="flex items-center justify-between gap-2">
        <div role="radiogroup" aria-label="Tipo do vínculo" className="flex flex-wrap gap-2">
          {([["os", "Ordem de serviço"], ...(comOrcamento ? [["orcamento", "Orçamento"]] : [])] as ["os" | "orcamento", string][]).map(([v, r]) => (
            <button key={v} type="button" role="radio" aria-checked={tipo === v} onClick={() => setTipo(v)} data-tipo-vinculo={v}
              className={tipo === v ? "h-9 rounded-full border border-acento bg-acento-claro px-3 text-sm font-semibold text-acento" : "h-9 rounded-full border border-surface-border bg-white px-3 text-sm text-ink hover:bg-surface-page"}>{r}</button>
          ))}
        </div>
        <Button type="button" variant="ghost" size="sm" onClick={onFechar} aria-label="Fechar"><X className="w-4 h-4" /></Button>
      </div>
      {tipo === "os" ? <BuscarOs osId={osId} jaLigadas={jaLigadas} onEscolher={onOs} /> : <EscolherOrcamento osId={osId} onEscolher={onOrcamento} />}
    </div>
  );
}

/** Os orçamentos do mesmo cliente, em rascunho ou enviados, que ainda não estão nesta OS */
function EscolherOrcamento({ osId, onEscolher }: { osId: string; onEscolher: (o: OrcamentoLivre) => void }) {
  const [livres, setLivres] = useState<OrcamentoLivre[] | null>(null);
  const [busca, setBusca] = useState("");
  useEffect(() => {
    let vivo = true;
    fetch(`/api/ordens/${osId}/orcamentos`).then((r) => (r.ok ? r.json() : [])).then((l) => vivo && setLivres(Array.isArray(l) ? l : [])).catch(() => vivo && setLivres([]));
    return () => { vivo = false; };
  }, [osId]);
  const q = semAcento(busca);
  const lista = (livres ?? []).filter((o) => !q || semAcento(`${o.codigo} ${o.nome}`).includes(q));
  return (
    <div className="space-y-2" data-escolher-orcamento-vinculo>
      <div className="relative">
        <Search className="w-4 h-4 text-ink-subtle absolute left-3 top-1/2 -translate-y-1/2" aria-hidden />
        <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Número ou nome do orçamento" aria-label="Pesquisar o orçamento para vincular" className="pl-9" />
      </div>
      {livres === null ? <p className="text-xs text-ink-muted px-1">Carregando…</p>
        : lista.length === 0 ? <p className="text-xs text-ink-muted px-1">{livres.length ? "Nenhum orçamento encontrado." : "Nenhum orçamento em rascunho ou enviado deste cliente."}</p> : (
          <ul className="max-h-64 overflow-y-auto divide-y divide-surface-linha border border-surface-border rounded-lg bg-white">
            {lista.map((o) => (
              <li key={o.id}>
                <button type="button" onClick={() => onEscolher(o)} className="w-full flex items-center justify-between gap-3 text-left px-3 py-2 hover:bg-surface-page focus:outline-none focus-visible:bg-surface-page" data-opcao-orcamento-vinculo={o.codigo}>
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-ink">{o.codigo}</span>
                    <span className="block text-xs text-ink-muted truncate">{[o.nome, LABELS_STATUS_ORCAMENTO[o.status]].filter(Boolean).join(" · ")}</span>
                  </span>
                  <span className="shrink-0 text-sm font-semibold text-ink tabular-nums">{formatarMoeda(valorDoOrcamentoNaOs(o).valor)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
    </div>
  );
}

/** A busca da OS pelo número, pelo cliente, pelo local ou pela descrição */
function BuscarOs({ osId, jaLigadas, onEscolher }: { osId: string; jaLigadas: string[]; onEscolher: (o: OsAchada) => void }) {
  const [busca, setBusca] = useState("");
  const [opcoes, setOpcoes] = useState<OsAchada[] | null>(null);
  const [falhouBusca, setFalhouBusca] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  useEffect(() => {
    const q = busca.trim();
    if (q.length < 2) { setOpcoes(null); return; }
    let vivo = true;
    const t = setTimeout(() => {
      fetch(`/api/ordens/${osId}/vinculos?buscar=${encodeURIComponent(q)}`).then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((d) => { if (vivo) { setOpcoes(d?.opcoes ?? []); setFalhouBusca(false); } }).catch(() => { if (vivo) { setOpcoes([]); setFalhouBusca(true); } });
    }, 250);
    return () => { vivo = false; clearTimeout(t); };
  }, [busca, osId, tentativa]);
  const livres = (opcoes ?? []).filter((o) => !jaLigadas.includes(o.id));

  return (
    <div className="space-y-2" data-buscar-os-vinculo>
        <div className="relative">
          <Search className="w-4 h-4 text-ink-subtle absolute left-3 top-1/2 -translate-y-1/2" aria-hidden />
          <Input autoFocus value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Número da OS, cliente, local ou descrição" aria-label="Pesquisar a OS para vincular" className="pl-9" />
        </div>
      {opcoes && livres.length === 0 && (falhouBusca ? <ErroAoCarregar compacto oque="as OS" onTentar={() => setTentativa((n) => n + 1)} /> : <SemResultado compacto busca={busca.trim()} onLimpar={() => setBusca("")} />)}
      {livres.length > 0 && (
        <ul className="divide-y divide-surface-linha border border-surface-border rounded-lg overflow-hidden bg-white">
          {livres.map((o) => (
            <li key={o.id}>
              <button type="button" onClick={() => onEscolher(o)} className="w-full text-left px-3 py-2 hover:bg-surface-page focus:outline-none focus-visible:bg-surface-page" data-opcao-os-vinculo={o.numero}>
                <span className="block text-sm font-medium text-ink">{nomeDaOs(o.numero)}</span>
                <span className="block text-xs text-ink-muted truncate">{[o.titulo, o.cliente].filter(Boolean).join(" · ")}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
