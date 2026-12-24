"use client";

import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/avisos";
import { alternarTodos, estadoDeTodos, filtrarCatalogo } from "@/lib/tabela-preco-selecao";
import { plural } from "@/lib/texto/plural";
import { ErroAoCarregar, PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";

type Linha = { id: string; nome: string; codigo?: string | null; codigoLc116?: string | null; kind: "SERVICO" };

/** Leva os dados fiscais de um serviço para outros, escolhidos numa lista. */
export function ReplicarImpostos({ servico, onFechar, aoReplicar }: { servico: { id: string; nome: string }; onFechar: () => void; aoReplicar: () => void }) {
  const [lista, setLista] = useState<Linha[] | null>(null);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const [falhou, setFalhou] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  const [falhas, setFalhas] = useState<{ nome: string; erro: string }[]>([]);
  useEffect(() => {
    let vivo = true;
    setFalhou(false);
    fetch("/api/cadastros/servicos?ativo=sim", { cache: "no-store" }).then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: Linha[]) => { if (vivo) setLista(d.filter((s) => s.id !== servico.id).map((s) => ({ ...s, kind: "SERVICO" }))); })
      .catch(() => { if (vivo) setFalhou(true); });
    return () => { vivo = false; };
  }, [servico.id, tentativa]);
  const visiveis = useMemo(() => filtrarCatalogo(lista ?? [], { q, tipo: "TODOS", jaNaTabela: new Set() }), [lista, q]);
  const todos = estadoDeTodos(sel, visiveis);

  async function replicar() {
    setOcupado(true); setErro(""); setFalhas([]);
    try {
      const r = await fetch(`/api/servicos/${servico.id}/replicar-impostos`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: [...sel] }) });
      const d = await r.json().catch(() => null);
      if (!r.ok) { setErro(d?.erro ?? "Não foi possível replicar os impostos. Tente de novo."); return; }
      if (d.alterados) { toast(`Impostos replicados em ${plural(d.alterados, "serviço", "serviços")}.`); aoReplicar(); }
      if (d.falhas.length) { setFalhas(d.falhas); return; }
      onFechar();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setOcupado(false); }
  }
  return (
    <Drawer
      aberto onFechar={onFechar} titulo="Replicar impostos" tamanho="media" alteracoesNaoSalvas={sel.size > 0 && !falhas.length}
      rodape={<>
        <Button type="button" variant="secondary" onClick={onFechar} className="mr-auto">Cancelar</Button>
        <Button type="button" onClick={() => void replicar()} loading={ocupado} disabled={!sel.size} data-confirmar-replicar>{sel.size ? `Replicar em ${plural(sel.size, "serviço", "serviços")}` : "Replicar"}</Button>
      </>}
    >
      <div className="space-y-4" data-replicar-impostos>
        <p className="text-sm text-ink">Os dados fiscais de <strong>{servico.nome}</strong> substituem os dos serviços marcados.</p>
        <p className="text-xs text-ink-muted">As cidades com regra própria vão junto. A discriminação padrão de cada serviço não muda.</p>
        {erro && <p className="text-sm text-atrasado-texto" role="alert">{erro}</p>}
        {falhas.length > 0 && <ul className="text-sm text-atrasado-texto list-disc pl-5" role="alert" data-falhas-replicar>{falhas.map((f) => <li key={f.nome}>{f.nome}: {f.erro}</li>)}</ul>}
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Pesquisar por nome ou código" aria-label="Pesquisar serviços" />
        {falhou ? <ErroAoCarregar compacto oque="os serviços" onTentar={() => setTentativa((n) => n + 1)} />
          : !lista ? <p className="text-sm text-ink-muted">Carregando…</p>
          : !lista.length ? <PrimeiraVez compacto frase="Nenhum outro serviço cadastrado." />
          : !visiveis.length ? <SemResultado compacto busca={q.trim()} rotulo="Limpar pesquisa" onLimpar={() => setQ("")} /> : (
          <div className="border border-surface-border rounded-lg divide-y divide-surface-linha">
            <label className="flex items-center gap-2 px-3 min-h-[44px] bg-surface-page text-sm font-medium cursor-pointer">
              <input type="checkbox" className="w-4 h-4" checked={todos === "todos"} ref={(el) => { if (el) el.indeterminate = todos === "alguns"; }} onChange={() => setSel((s) => alternarTodos(s, visiveis))} data-marcar-todos />
              Todos ({visiveis.length})
            </label>
            {visiveis.map((s) => (
              <label key={s.id} className="flex items-center gap-2 px-3 min-h-[44px] text-sm cursor-pointer hover:bg-primary-50" data-destino={s.id}>
                <input type="checkbox" className="w-4 h-4" checked={sel.has(s.id)} onChange={() => setSel((a) => { const n = new Set(a); if (!n.delete(s.id)) n.add(s.id); return n; })} />
                <span className="flex-1 min-w-0 truncate text-ink">{s.nome}</span>
                {s.codigoLc116 && <span className="text-xs text-ink-muted">LC 116: {s.codigoLc116}</span>}
              </label>
            ))}
          </div>
        )}
      </div>
    </Drawer>
  );
}
