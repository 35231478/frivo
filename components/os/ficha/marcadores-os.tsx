"use client";

/**
 * MARCADORES DA OS (OS igual ao Field, parte 7), no alto de Dados da OS: os marcadores da OS (a bolinha na cor e o
 * nome) e "+ Adicionar", que abre a lista da empresa com "Pesquisar" para marcar ou desmarcar, e cria um marcador
 * novo (nome e cor) quando a pesquisa não acha. Cada mudança grava na hora e fica no Histórico. Na Nova OS (sem `osId`),
 * a escolha só vai para a tela (`onMudar`) e é gravada com a OS. O cadastro do cliente usa o mesmo componente (`rota`).
 */
import { useEffect, useRef, useState } from "react";
import { Check, Plus, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { PALETA_MARCADOR, pesquisarPorNome, nomeDoCadastro } from "@/lib/os/ficha/dados-novos-field";
import { cn } from "@/lib/utils";
import { PrimeiraVez, SemResultado, ErroAoCarregar } from "@/components/ui/sem-dado";

export interface Marcador { id: string; nome: string; cor: string }

function Pilula({ m, onRemover }: { m: Marcador; onRemover?: () => void }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-surface-border bg-white pl-2 pr-1 py-0.5 text-xs font-medium text-ink" data-marcador-os={m.id}>
      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: m.cor }} aria-hidden />
      <span className="truncate max-w-[12rem]">{m.nome}</span>
      {onRemover
        ? <button type="button" onClick={onRemover} aria-label={`Remover o marcador ${m.nome}`} title="Remover" data-remover-marcador={m.id}
            className="w-5 h-5 rounded-full inline-flex items-center justify-center text-ink-subtle hover:bg-surface-page hover:text-ink"><X className="w-3 h-3" aria-hidden /></button>
        : <span className="w-1" />}
    </span>
  );
}

export function MarcadoresOs({ osId, rota = osId ? `/api/ordens/${osId}/marcadores` : null, iniciais, podeEditar, onMudar, podeCadastrar = true, className = "mb-4", classeRotulo = "text-ink-muted" }: {
  osId: string | null; /** Onde grava (PUT { ids }); sem ela, a da OS */ rota?: string | null; iniciais: Marcador[]; podeEditar: boolean; onMudar?: (m: Marcador[]) => void;
  /** Sem a permissão de editar a OS, só escolhe entre os que já existem */ podeCadastrar?: boolean;
  className?: string;
  /** No formulário, o rótulo tem o desenho dos campos vizinhos */
  classeRotulo?: string;
}) {
  const [marcados, setMarcados] = useState<Marcador[]>(iniciais);
  const [aberto, setAberto] = useState(false);
  const [lista, setLista] = useState<Marcador[] | null>(null);
  const [busca, setBusca] = useState("");
  const [cor, setCor] = useState(PALETA_MARCADOR[0]);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const [falhou, setFalhou] = useState(false);
  const caixa = useRef<HTMLDivElement>(null);
  const botao = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!aberto || lista) return;
    fetch("/api/os-marcadores").then((r) => (r.ok ? r.json() : Promise.reject())).then((l) => setLista(Array.isArray(l) ? l : [])).catch(() => { setLista([]); setFalhou(true); });
  }, [aberto, lista]);
  // Fecha ao clicar fora ou com Esc
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => { if (caixa.current && !caixa.current.contains(e.target as Node)) setAberto(false); };
    // ROBO-36: o Esc fecha a lista e devolve o foco ao "Adicionar" (ia para o início da página)
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { setAberto(false); botao.current?.focus(); } };
    document.addEventListener("mousedown", fora); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", fora); document.removeEventListener("keydown", esc); };
  }, [aberto]);

  async function gravar(novos: Marcador[]) {
    if (!rota) { setMarcados(novos); onMudar?.(novos); setOcupado(false); return; }
    setOcupado(true); setErro("");
    try {
      const r = await fetch(rota, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: novos.map((m) => m.id) }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(d.erro ?? "Não foi possível salvar os marcadores. Tente de novo."); return; }
      setMarcados(Array.isArray(d.marcadores) ? d.marcadores : novos);
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setOcupado(false); }
  }

  async function criar() {
    const nome = nomeDoCadastro(busca);
    setOcupado(true); setErro("");
    try {
      const r = await fetch("/api/os-marcadores", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nome, cor }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.marcador) { setErro(d.erro ?? "Não foi possível criar o marcador. Tente de novo."); setOcupado(false); return; }
      setLista((l) => [...(l ?? []), d.marcador].sort((a, b) => a.nome.localeCompare(b.nome)));
      setBusca("");
      await gravar([...marcados, d.marcador]);
    } catch { setErro("Sem conexão. Tente de novo."); setOcupado(false); }
  }

  const alternar = (m: Marcador) => void gravar(marcados.some((x) => x.id === m.id) ? marcados.filter((x) => x.id !== m.id) : [...marcados, m]);
  const achados = pesquisarPorNome(lista ?? [], busca);
  const nomeNovo = nomeDoCadastro(busca);
  const podeCriar = podeCadastrar && !!nomeNovo && !(lista ?? []).some((m) => m.nome.toLowerCase() === nomeNovo.toLowerCase());

  return (
    <div className={className} data-marcadores-os>
      <p className={cn("text-sm mb-1.5", classeRotulo)}>Marcadores</p>
      <div className="relative flex flex-wrap items-center gap-1.5" ref={caixa}>
        {marcados.map((m) => <Pilula key={m.id} m={m} onRemover={podeEditar ? () => void gravar(marcados.filter((x) => x.id !== m.id)) : undefined} />)}
        {!marcados.length && !podeEditar && <span className="text-sm text-ink-subtle">Sem marcadores</span>}
        {podeEditar && (
          <button type="button" ref={botao} onClick={() => setAberto((v) => !v)} aria-expanded={aberto} data-adicionar-marcador
            className="inline-flex items-center gap-1 rounded-full border border-dashed border-acento px-2.5 py-0.5 text-xs font-semibold text-acento hover:bg-acento-claro">
            <Plus className="w-3.5 h-3.5" aria-hidden /> Adicionar
          </button>
        )}
        {aberto && (
          <div className="absolute left-0 top-full mt-1 z-20 w-72 max-w-[calc(100vw-3rem)] rounded-lg border border-surface-border bg-white shadow-card-hover p-2" data-lista-marcadores>
            <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Pesquisar" aria-label="Pesquisar marcadores" autoFocus
              // Dentro de um formulário (o cadastro do cliente), o Enter da pesquisa não envia o formulário
              onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} />
            <ul className="mt-2 max-h-56 overflow-y-auto">
              {lista === null && <li className="px-2 py-1.5 text-sm text-ink-muted">Carregando…</li>}
              {lista !== null && !achados.length && (falhou || !podeCriar) && <li>{falhou ? <ErroAoCarregar compacto oque="os marcadores" onTentar={() => { setFalhou(false); setLista(null); }} />
                : busca.trim() ? <SemResultado compacto busca={busca.trim()} onLimpar={() => setBusca("")} />
                : <PrimeiraVez compacto frase="Nenhum marcador cadastrado." texto={podeCadastrar ? "Digite um nome para criar." : undefined} />}</li>}
              {achados.map((m) => {
                const marcado = marcados.some((x) => x.id === m.id);
                return (
                  <li key={m.id}>
                    <button type="button" onClick={() => alternar(m)} disabled={ocupado} aria-pressed={marcado} data-opcao-marcador={m.id}
                      className="w-full flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-left hover:bg-surface-page disabled:opacity-60">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: m.cor }} aria-hidden />
                      <span className="flex-1 truncate">{m.nome}</span>
                      {marcado && <Check className="w-4 h-4 text-acento" aria-hidden />}
                    </button>
                  </li>
                );
              })}
            </ul>
            {podeCriar && (
              <div className="mt-2 border-t border-surface-linha pt-2" data-criar-marcador>
                <div className="flex flex-wrap gap-1.5 mb-2" role="radiogroup" aria-label="Cor do marcador">
                  {PALETA_MARCADOR.map((c) => (
                    <button key={c} type="button" role="radio" aria-checked={cor === c} aria-label={`Cor ${PALETA_MARCADOR.indexOf(c) + 1}`} onClick={() => setCor(c)}
                      className={cn("w-6 h-6 rounded-full border-2", cor === c ? "border-ink" : "border-transparent")} style={{ backgroundColor: c }} data-cor-marcador={c} />
                  ))}
                </div>
                <button type="button" onClick={() => void criar()} disabled={ocupado} data-salvar-marcador
                  className="w-full inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-sm font-semibold text-acento hover:bg-acento-claro disabled:opacity-60">
                  <Plus className="w-4 h-4" aria-hidden /> Criar “{nomeNovo}”
                </button>
              </div>
            )}
          </div>
        )}
      </div>
      {erro && <p className="mt-1 text-xs text-atrasado-texto" role="alert" data-erro-marcadores>{erro}</p>}
    </div>
  );
}
