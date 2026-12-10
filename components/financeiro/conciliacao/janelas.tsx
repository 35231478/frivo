"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight, FileUp, Search } from "lucide-react";
import { cn, formatarMoeda } from "@/lib/utils";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { confirmar, toast } from "@/components/ui/avisos";
import { DIAS_APROXIMADA, nomeDoMes, type PreferenciasConciliacao } from "@/lib/financeiro/conciliacao";

type Janela = null | "importar" | "arquivados" | "configurar";
interface Ctx { abrir: (j: Exclude<Janela, null>) => void }
const ContextoConciliacao = createContext<Ctx | null>(null);

/** As janelas da conciliação, para o topo (Ações da conta) e a aba Conciliações pendentes abrirem */
export const useJanelasConciliacao = () => useContext(ContextoConciliacao);

const br = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}/${dia.slice(0, 4)}`;
const mesMais = (mes: string, n: number) => {
  const d = new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)) - 1 + n, 1));
  return d.toISOString().slice(0, 7);
};
const fimDoMes = (mes: string) => new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0)).toISOString().slice(0, 10);
const capitalizar = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * As janelas da conciliação bancária do detalhe da conta (docs/fluxo-extrato/proposta.md, Parte 7): Importar extrato
 * (.OFX), Lançamentos arquivados e Configurar conciliação. `?importar=1` na URL (o "Importar" da lista de contas)
 * abre a de importar.
 */
export function JanelasConciliacao({ conta, mes, preferencias, children }: {
  conta: { id: string; nome: string; tipo: string | null; ativo: boolean };
  /** O mês da tela ("AAAA-MM") */
  mes: string;
  preferencias: PreferenciasConciliacao;
  children: ReactNode;
}) {
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const [janela, setJanela] = useState<Janela>(sp.get("importar") === "1" ? "importar" : null);
  const abrir = useCallback((j: Exclude<Janela, null>) => setJanela(j), []);
  const fechar = () => {
    setJanela(null);
    if (sp.get("importar")) {
      const p = new URLSearchParams(sp.toString());
      p.delete("importar");
      router.replace(p.size ? `${pathname}?${p}` : pathname, { scroll: false });
    }
  };
  return (
    <ContextoConciliacao.Provider value={{ abrir }}>
      {children}
      <ImportarExtrato aberto={janela === "importar"} onFechar={fechar} conta={conta} />
      <LancamentosArquivados aberto={janela === "arquivados"} onFechar={fechar} conta={conta} mesInicial={mes} />
      <ConfigurarConciliacao aberto={janela === "configurar"} onFechar={fechar} preferencias={preferencias} />
    </ContextoConciliacao.Provider>
  );
}

function ImportarExtrato({ aberto, onFechar, conta }: { aberto: boolean; onFechar: () => void; conta: { id: string; nome: string; ativo: boolean } }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [feito, setFeito] = useState<{ novos: number; repetidos: number; fim: string | null } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (aberto) { setArquivo(null); setErro(""); setFeito(null); } }, [aberto]);

  async function importar() {
    if (!arquivo || enviando) { if (!arquivo) setErro("Escolha o arquivo OFX."); return; }
    setEnviando(true); setErro("");
    const corpo = new FormData();
    corpo.set("contaId", conta.id);
    corpo.set("arquivo", arquivo);
    try {
      const r = await fetch("/api/financeiro/conciliacao/importar", { method: "POST", body: corpo });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(d.erro ?? "Não foi possível importar o arquivo."); return; }
      setFeito({ novos: d.novos, repetidos: d.repetidos, fim: d.fim });
      router.refresh();
    } catch { setErro("Erro de conexão."); } finally { setEnviando(false); }
  }

  function verPendentes() {
    const p = new URLSearchParams(sp.toString());
    for (const k of ["de", "ate", "periodo", "ref", "pagina", "importar"]) p.delete(k);
    if (feito?.fim) p.set("mes", feito.fim.slice(0, 7));
    p.set("aba", "pendentes");
    onFechar();
    router.push(`${pathname}?${p}`);
  }

  return (
    <Modal aberto={aberto} onFechar={onFechar} titulo="Importar extrato (.OFX)">
      {feito ? (
        <div className="space-y-4" data-importacao-feita>
          <p className="text-sm text-ink">
            {feito.novos === 1 ? "1 lançamento do banco entrou" : `${feito.novos} lançamentos do banco entraram`} em {conta.nome}.
            {feito.repetidos > 0 && ` ${feito.repetidos === 1 ? "1 já estava" : `${feito.repetidos} já estavam`} no Frivo e não ${feito.repetidos === 1 ? "entrou" : "entraram"} de novo.`}
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onFechar}>Fechar</Button>
            <Button onClick={verPendentes} data-ver-pendentes>Ver conciliações pendentes</Button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-ink">Conta: <b>{conta.nome}</b></p>
          <button type="button" onClick={() => input.current?.click()} data-escolher-arquivo
            className={cn("w-full rounded-card border-2 border-dashed px-4 py-8 text-center transition-colors", arquivo ? "border-primary-400 bg-primary-50/50" : "border-surface-border hover:bg-surface-alt")}>
            <FileUp className="w-6 h-6 mx-auto text-ink-subtle" aria-hidden />
            <span className="block mt-2 text-sm font-medium text-ink">{arquivo ? arquivo.name : "Escolher arquivo OFX"}</span>
            <span className="block mt-1 text-xs text-ink-muted">No site ou no aplicativo do banco, exporte o extrato no formato OFX (Money).</span>
          </button>
          <input ref={input} type="file" accept=".ofx,.OFX,application/x-ofx" className="hidden" data-arquivo-ofx
            onChange={(e) => { setArquivo(e.target.files?.[0] ?? null); setErro(""); }} />
          <p className="text-xs text-ink-muted">O lançamento que já foi importado nesta conta não entra de novo.</p>
          {erro && <p className="text-sm text-atrasado" role="alert" data-erro-importar>{erro}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onFechar}>Cancelar</Button>
            <Button onClick={importar} loading={enviando} disabled={!conta.ativo} data-importar>Importar</Button>
          </div>
        </div>
      )}
    </Modal>
  );
}

interface LinhaArquivadaTela { id: string; dia: string; valor: number; descricao: string; documento: string | null }

function LancamentosArquivados({ aberto, onFechar, conta, mesInicial }: { aberto: boolean; onFechar: () => void; conta: { id: string; nome: string; tipo: string | null }; mesInicial: string }) {
  const router = useRouter();
  const [mes, setMes] = useState(mesInicial);
  const [q, setQ] = useState("");
  const [dados, setDados] = useState<{ linhas: LinhaArquivadaTela[]; outrosMeses: { mes: string; quantidade: number }[] } | null>(null);
  const [erro, setErro] = useState("");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => { if (aberto) { setMes(mesInicial); setQ(""); setSel(new Set()); } }, [aberto, mesInicial]);

  const carregar = useCallback(async () => {
    setErro("");
    try {
      const u = new URLSearchParams({ conta: conta.id, de: `${mes}-01`, ate: fimDoMes(mes), q });
      const r = await fetch(`/api/financeiro/conciliacao/arquivados?${u}`, { cache: "no-store" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(d.erro ?? "Não foi possível carregar."); return; }
      setDados(d);
    } catch { setErro("Erro de conexão."); }
  }, [conta.id, mes, q]);
  useEffect(() => {
    if (!aberto) return;
    const t = setTimeout(() => void carregar(), 250);
    return () => clearTimeout(t);
  }, [aberto, carregar]);

  async function agir(acao: "restaurar" | "excluir") {
    if (!sel.size || ocupado) return;
    if (acao === "excluir" && !(await confirmar({
      titulo: "Excluir lançamentos do banco?",
      mensagem: `${sel.size === 1 ? "O lançamento arquivado sai" : `Os ${sel.size} lançamentos arquivados saem`} do Frivo. Importar o mesmo arquivo de novo ${sel.size === 1 ? "o traz" : "os traz"} de volta.`,
      confirmarTexto: "Excluir", perigo: true,
    }))) return;
    setOcupado(true);
    try {
      const r = await fetch("/api/financeiro/conciliacao/itens", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao, ids: [...sel] }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.erro ?? "Não foi possível concluir.", "erro"); return; }
      toast(acao === "restaurar" ? (d.feitos === 1 ? "Lançamento restaurado." : `${d.feitos} lançamentos restaurados.`) : (d.feitos === 1 ? "Lançamento excluído." : `${d.feitos} lançamentos excluídos.`));
      setSel(new Set());
      await carregar();
      router.refresh();
    } catch { toast("Erro de conexão.", "erro"); } finally { setOcupado(false); }
  }

  const linhas = dados?.linhas ?? [];
  const outro = dados?.outrosMeses[0];
  const todas = linhas.length > 0 && linhas.every((l) => sel.has(l.id));
  return (
    <Modal aberto={aberto} onFechar={onFechar} titulo="Lançamentos arquivados" tamanho="xl">
      <div className="space-y-4" data-janela-arquivados>
        {outro && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-atencao/40 bg-atencao-claro px-3 py-2 text-sm text-atencao-texto">
            <span>{dados!.outrosMeses.reduce((s, m) => s + m.quantidade, 0) === 1 ? "Existe 1 lançamento arquivado" : `Existem ${dados!.outrosMeses.reduce((s, m) => s + m.quantidade, 0)} lançamentos arquivados`} em outros meses.</span>
            <button type="button" onClick={() => { setMes(outro.mes); setSel(new Set()); }} className="font-medium underline">Ver {nomeDoMes(outro.mes)}</button>
          </div>
        )}
        <div className="text-sm text-ink"><b>{conta.nome}</b>{conta.tipo && <span className="text-ink-muted"> · {conta.tipo}</span>}</div>
        <p className="text-xs text-ink-muted">
          Restaurado, volta para as pendentes. Se repete outro já conciliado, o dinheiro conta duas vezes.
        </p>
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <span className="block text-sm font-medium text-ink mb-1">Período</span>
            <div className="inline-flex items-center rounded-lg border border-surface-border bg-white">
              <button type="button" onClick={() => { setMes(mesMais(mes, -1)); setSel(new Set()); }} className="px-2.5 py-2 hover:bg-surface-alt" aria-label="Mês anterior"><ChevronLeft className="w-4 h-4" /></button>
              <span className="px-3 text-sm font-medium text-primary-700 min-w-[10rem] text-center" data-mes-arquivados>{capitalizar(nomeDoMes(mes))}</span>
              <button type="button" onClick={() => { setMes(mesMais(mes, 1)); setSel(new Set()); }} className="px-2.5 py-2 hover:bg-surface-alt" aria-label="Próximo mês"><ChevronRight className="w-4 h-4" /></button>
            </div>
          </div>
          <label className="block flex-1 min-w-[12rem]">
            <span className="block text-sm font-medium text-ink mb-1">Pesquisar</span>
            <span className="relative block">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-subtle" aria-hidden />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Descrição ou documento"
                className="w-full h-10 pl-9 pr-3 rounded-lg border border-surface-border bg-white text-sm text-ink focus:outline-none focus:ring-2 focus:ring-primary-500" />
            </span>
          </label>
          {(q || mes !== mesInicial) && <button type="button" onClick={() => { setQ(""); setMes(mesInicial); }} className="h-10 text-sm text-primary-600 hover:underline">Limpar filtros</button>}
        </div>
        <div className="flex items-center gap-2">
          <span className="text-sm text-ink-muted">{sel.size} selecionado(s)</span>
          <Button variant="outline" size="sm" onClick={() => agir("restaurar")} disabled={!sel.size || ocupado} data-restaurar>Restaurar</Button>
          <Button variant="outline" size="sm" onClick={() => agir("excluir")} disabled={!sel.size || ocupado} className="text-atrasado" data-excluir-arquivados>Excluir</Button>
        </div>
        {erro && <p className="text-sm text-atrasado">{erro}</p>}
        <div className="overflow-x-auto rounded-card border border-surface-border">
          <table className="w-full text-sm">
            <thead className="bg-surface-alt text-xs uppercase tracking-wide text-ink-muted">
              <tr>
                <th className="w-10 px-3 py-2"><input type="checkbox" aria-label="Selecionar todos" checked={todas} onChange={() => setSel(todas ? new Set() : new Set(linhas.map((l) => l.id)))} /></th>
                <th className="px-3 py-2 text-left">Data</th><th className="px-3 py-2 text-left">Origem</th><th className="px-3 py-2 text-left">Descrição</th>
                <th className="px-3 py-2 text-right">Valor (R$)</th><th className="px-3 py-2 text-left">Situação</th>
              </tr>
            </thead>
            <tbody>
              {!dados ? <tr><td colSpan={6} className="px-3 py-6 text-center text-ink-muted">Carregando…</td></tr>
                : linhas.length === 0 ? <tr><td colSpan={6} className="px-3 py-6 text-center text-ink-muted" data-sem-arquivados>Nenhum lançamento arquivado neste mês.</td></tr>
                : linhas.map((l) => (
                  <tr key={l.id} className="border-t border-surface-border" data-arquivado={l.id}>
                    <td className="px-3 py-2"><input type="checkbox" aria-label={`Selecionar ${l.descricao}`} checked={sel.has(l.id)} onChange={() => setSel((s) => { const n = new Set(s); if (n.has(l.id)) n.delete(l.id); else n.add(l.id); return n; })} /></td>
                    <td className="px-3 py-2 tabular-nums whitespace-nowrap">{br(l.dia)}</td>
                    <td className="px-3 py-2 whitespace-nowrap">Arquivo OFX</td>
                    <td className="px-3 py-2">{l.descricao}{l.documento && <span className="block text-xs text-ink-muted">Documento {l.documento}</span>}</td>
                    <td className={cn("px-3 py-2 text-right tabular-nums whitespace-nowrap", l.valor < 0 ? "text-atrasado" : "text-ok-texto")}>{formatarMoeda(l.valor).replace("R$", "").trim()}</td>
                    <td className="px-3 py-2">Arquivado</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>
    </Modal>
  );
}

function ConfigurarConciliacao({ aberto, onFechar, preferencias }: { aberto: boolean; onFechar: () => void; preferencias: PreferenciasConciliacao }) {
  const router = useRouter();
  const [p, setP] = useState(preferencias);
  const [salvando, setSalvando] = useState(false);
  useEffect(() => { if (aberto) setP(preferencias); }, [aberto, preferencias]);
  async function salvar() {
    setSalvando(true);
    try {
      const r = await fetch("/api/financeiro/conciliacao/preferencias", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(p) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.erro ?? "Não foi possível salvar.", "erro"); return; }
      toast("Preferências salvas.");
      onFechar();
      router.refresh();
    } catch { toast("Erro de conexão.", "erro"); } finally { setSalvando(false); }
  }
  return (
    <Modal aberto={aberto} onFechar={onFechar} titulo="Configurar conciliação" tamanho="lg">
      <div className="space-y-4" data-janela-configurar>
        <div className="flex gap-6 border-b border-surface-border" role="tablist">
          <span role="tab" aria-selected className="-mb-px border-b-2 border-primary-600 px-1 pb-2 text-sm font-semibold text-primary-700">Preferências</span>
        </div>
        <div>
          <h3 className="text-sm font-semibold text-ink">Conciliação automática</h3>
          <p className="text-xs text-ink-muted mt-0.5">Como o Frivo acha sozinho o lançamento de cada linha do banco. Vale para todas as contas da empresa.</p>
        </div>
        <ToggleSwitch checked={p.exata} onChange={(v) => setP((x) => ({ ...x, exata: v }))} label="Correspondência exata" description="Mesmo valor e mesma data." />
        <ToggleSwitch checked={p.aproximada} onChange={(v) => setP((x) => ({ ...x, aproximada: v }))} label="Correspondência aproximada" description={`Mesmo valor, até ${DIAS_APROXIMADA} dias antes ou depois.`} />
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onFechar}>Cancelar</Button>
          <Button onClick={salvar} loading={salvando} data-salvar-preferencias>Salvar</Button>
        </div>
      </div>
    </Modal>
  );
}
