"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight, FileUp, Search } from "lucide-react";
import { cn, formatarMoeda } from "@/lib/utils";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/avisos";
import { StatusPill } from "@/components/ui/status-pill";
import { ConfigurarConciliacao } from "@/components/financeiro/conciliacao/configurar-conciliacao";
import { useDesfazerAutomaticas } from "@/components/financeiro/conciliacao/automaticas";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { SEM_PERMISSAO_CONCILIAR } from "@/lib/financeiro/conciliacao-permissao";
import { nomeDoMes, type PreferenciasComAutomatica } from "@/lib/financeiro/conciliacao";
import { MSG_AUTOMATICA } from "@/lib/financeiro/conciliacao-automatica";
import { MSG_SALDO_BANCO } from "@/lib/financeiro/conciliacao-saldo";
import type { SaldoBancoDaConta } from "@/lib/financeiro/conciliacao-saldo-server";
import { AcaoVazio } from "@/components/listagem/acao-vazio";
import { PrimeiraVez, SemResultado, ErroAoCarregar } from "@/components/ui/sem-dado";

type Janela = null | "importar" | "arquivados" | "configurar" | "saldos";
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
 * (.OFX), Lançamentos arquivados, Configuração da conciliação automática (Automações e Preferências) e Saldo por dia (banco x Frivo).
 * `?importar=1` na URL (o "Importar" da lista de contas) abre a de importar.
 */
export function JanelasConciliacao({ conta, mes, preferencias, saldoBanco = null, children }: {
  conta: { id: string; nome: string; tipo: string | null; ativo: boolean };
  /** O mês da tela ("AAAA-MM") */
  mes: string;
  preferencias: PreferenciasComAutomatica;
  /** PR4: o saldo do banco x Frivo do mês da tela; null = nenhum extrato importado trouxe saldo */
  saldoBanco?: SaldoBancoDaConta | null;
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
      <ImportarExtrato aberto={janela === "importar"} onFechar={fechar} conta={conta} aoVerArquivados={() => setJanela("arquivados")} />
      <LancamentosArquivados aberto={janela === "arquivados"} onFechar={fechar} conta={conta} mesInicial={mes} />
      <ConfigurarConciliacao aberto={janela === "configurar"} onFechar={fechar} preferencias={preferencias} />
      {saldoBanco && <SaldoPorDia aberto={janela === "saldos"} onFechar={fechar} conta={conta} mes={mes} saldo={saldoBanco} />}
    </ContextoConciliacao.Provider>
  );
}

const moeda = (v: number | null) => (v === null ? "—" : formatarMoeda(v));
const tomDif = (v: number | null) => (v === null ? "text-ink-muted" : Math.round(v * 100) === 0 ? "text-ok-texto" : "text-atrasado");

/**
 * Saldo por dia (PR4): o saldo do banco (do arquivo OFX e, antes dele, pelas linhas do extrato) e o do Frivo no fim
 * de cada dia do mês da tela que teve movimento, com a diferença. O primeiro dia com diferença fica marcado: é por
 * onde começar a procurar o que falta conciliar ou lançar.
 */
function SaldoPorDia({ aberto, onFechar, conta, mes, saldo }: {
  aberto: boolean; onFechar: () => void; conta: { nome: string }; mes: string; saldo: SaldoBancoDaConta;
}) {
  const marca = (dia: string) => dia === saldo.primeiroDiferente;
  const semBanco = saldo.dias.every((d) => d.banco === null);
  return (
    <Modal aberto={aberto} onFechar={onFechar} titulo="Saldo do banco x Frivo" tamanho="lg">
      <div className="space-y-3" data-janela-saldos>
        <div>
          <p className="text-sm font-semibold text-ink">{conta.nome} · {capitalizar(nomeDoMes(mes))}</p>
          <p className="text-xs text-ink-muted">{MSG_SALDO_BANCO.explica}</p>
        </div>
        {semBanco && <p className="text-sm text-ink-muted" data-sem-saldo-banco>{MSG_SALDO_BANCO.semSaldo}</p>}
        {/* Celular: um cartão por dia */}
        <ul className="sm:hidden rounded-card border border-surface-border divide-y divide-surface-border" data-cartoes-saldo>
          {saldo.dias.map((d) => (
            <li key={d.dia} className={cn("px-3 py-2.5 text-sm space-y-1", marca(d.dia) && "bg-atrasado/5")} data-saldo-dia={d.dia}>
              <span className="flex items-center justify-between gap-2">
                <b className="tabular-nums">{br(d.dia)}</b>
                {marca(d.dia) ? <StatusPill tom="atrasado" tamanho="sm">{MSG_SALDO_BANCO.comecou}</StatusPill>
                  : d.doArquivo ? <StatusPill tom="previsto" tamanho="sm">Do arquivo</StatusPill> : null}
              </span>
              <dl className="space-y-0.5 text-xs text-ink-muted">
                <div className="flex items-baseline justify-between gap-3"><dt>Banco</dt><dd className="text-sm text-ink tabular-nums whitespace-nowrap">{moeda(d.banco)}</dd></div>
                <div className="flex items-baseline justify-between gap-3"><dt>Frivo</dt><dd className="text-sm text-ink tabular-nums whitespace-nowrap">{moeda(d.frivo)}</dd></div>
                <div className="flex items-baseline justify-between gap-3"><dt>Diferença</dt><dd className={cn("text-sm font-semibold tabular-nums whitespace-nowrap", tomDif(d.diferenca))}>{moeda(d.diferenca)}</dd></div>
              </dl>
            </li>
          ))}
        </ul>
        <div className="hidden sm:block rounded-card border border-surface-border overflow-x-auto max-h-[26rem] overflow-y-auto">
          <table className="w-full text-sm" data-tabela-saldo>
            <thead className="bg-surface-alt text-left text-xs uppercase tracking-wide text-ink-muted sticky top-0">
              <tr>
                <th className="px-3 py-2">Dia</th>
                <th className="px-3 py-2 text-right">Saldo no banco</th>
                <th className="px-3 py-2 text-right">{MSG_SALDO_BANCO.colunaFrivo}</th>
                <th className="px-3 py-2 text-right">Diferença</th>
              </tr>
            </thead>
            <tbody>
              {saldo.dias.map((d) => (
                <tr key={d.dia} className={cn("border-t border-surface-border", marca(d.dia) && "bg-atrasado/5")} data-saldo-dia={d.dia}>
                  <td className="px-3 py-2">
                    <span className="block tabular-nums">{br(d.dia)}</span>
                    {marca(d.dia) ? <StatusPill tom="atrasado" tamanho="sm">{MSG_SALDO_BANCO.comecou}</StatusPill>
                      : d.doArquivo ? <StatusPill tom="previsto" tamanho="sm">Do arquivo</StatusPill> : null}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap" title={d.banco === null ? MSG_SALDO_BANCO.semSaldo : undefined}>{moeda(d.banco)}</td>
                  <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">{moeda(d.frivo)}</td>
                  <td className={cn("px-3 py-2 text-right tabular-nums whitespace-nowrap font-medium", tomDif(d.diferenca))}>{moeda(d.diferenca)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex justify-end"><Button variant="outline" onClick={onFechar}>Fechar</Button></div>
      </div>
    </Modal>
  );
}

interface ImportacaoFeita { importacaoId: string; novos: number; repetidos: number; arquivados: number; conciliados: number; fim: string | null }

/** O resultado da importação: o que entrou, o que já entrou conciliado (com Desfazer) e as repetidas que foram para os arquivados */
function ResultadoImportacao({ feito, conta, onFechar, onVerPendentes, onVerArquivados }: {
  feito: ImportacaoFeita; conta: { nome: string }; onFechar: () => void; onVerPendentes: () => void; onVerArquivados: () => void;
}) {
  const [desfeito, setDesfeito] = useState(false);
  const { desfazer, desfazendo } = useDesfazerAutomaticas(feito.importacaoId, () => setDesfeito(true));
  return (
    <div className="space-y-4" data-importacao-feita>
      <p className="text-sm text-ink">
        {feito.novos === 1 ? "1 lançamento do banco entrou" : `${feito.novos} lançamentos do banco entraram`} em {conta.nome}.
        {feito.repetidos > 0 && ` ${feito.repetidos === 1 ? "1 já estava" : `${feito.repetidos} já estavam`} no Frivo e não ${feito.repetidos === 1 ? "entrou" : "entraram"} de novo.`}
      </p>
      {feito.conciliados > 0 && !desfeito && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-ok/30 bg-ok-claro px-3 py-2 text-sm text-ok-texto" data-conciliados-sozinhos>
          <b>{MSG_AUTOMATICA.sozinhos(feito.conciliados)}</b>
          <Button size="sm" variant="outline" onClick={() => void desfazer()} loading={desfazendo} data-desfazer-automaticas>Desfazer</Button>
        </div>
      )}
      {feito.arquivados > 0 && (
        <div className="rounded-lg border border-atencao/40 bg-atencao-claro px-3 py-2 text-sm text-atencao-texto" data-linhas-repetidas>
          <p>{MSG_AUTOMATICA.repetidas(feito.arquivados)} A conta já tinha a mesma data, descrição e valor.</p>
          <button type="button" onClick={onVerArquivados} className="mt-1 font-medium underline" data-ver-repetidas>Ver lançamentos arquivados</button>
        </div>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onFechar}>Fechar</Button>
        <Button onClick={onVerPendentes} data-ver-pendentes>Ver conciliações pendentes</Button>
      </div>
    </div>
  );
}

function ImportarExtrato({ aberto, onFechar, conta, aoVerArquivados }: { aberto: boolean; onFechar: () => void; conta: { id: string; nome: string; ativo: boolean }; aoVerArquivados: () => void }) {
  // Conciliação PR5: importar pede Financeiro › Conciliar extrato
  const podeConc = usePermissoes().pode("financeiro", "conciliar");
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [feito, setFeito] = useState<ImportacaoFeita | null>(null);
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
      if (!r.ok) { setErro(d.erro ?? "Não foi possível importar o arquivo. Tente de novo."); return; }
      setFeito({ importacaoId: d.importacaoId, novos: d.novos, repetidos: d.repetidos, arquivados: d.arquivados ?? 0, conciliados: d.conciliados ?? 0, fim: d.fim });
      router.refresh();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setEnviando(false); }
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
        <ResultadoImportacao feito={feito} conta={conta} onFechar={onFechar} onVerPendentes={verPendentes} onVerArquivados={aoVerArquivados} />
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
            <Button onClick={importar} loading={enviando} disabled={!conta.ativo || !podeConc} title={podeConc ? undefined : SEM_PERMISSAO_CONCILIAR} data-importar>Importar</Button>
          </div>
        </div>
      )}
    </Modal>
  );
}

interface LinhaArquivadaTela { id: string; dia: string; valor: number; descricao: string; documento: string | null; repetida?: boolean }

function LancamentosArquivados({ aberto, onFechar, conta, mesInicial }: { aberto: boolean; onFechar: () => void; conta: { id: string; nome: string; tipo: string | null }; mesInicial: string }) {
  const podeConc = usePermissoes().pode("financeiro", "conciliar");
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
      if (!r.ok) { setErro(d.erro ?? "Não foi possível carregar. Tente de novo."); return; }
      setDados(d);
    } catch { setErro("Sem conexão. Tente de novo."); }
  }, [conta.id, mes, q]);
  useEffect(() => {
    if (!aberto) return;
    const t = setTimeout(() => void carregar(), 250);
    return () => clearTimeout(t);
  }, [aberto, carregar]);

  async function restaurar() {
    if (!sel.size || ocupado) return;
    setOcupado(true);
    try {
      const r = await fetch("/api/financeiro/conciliacao/itens", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao: "restaurar", ids: [...sel] }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.erro ?? "Não foi possível concluir. Tente de novo.", "erro"); return; }
      toast(d.feitos === 1 ? "Lançamento restaurado." : `${d.feitos} lançamentos restaurados.`);
      setSel(new Set());
      await carregar();
      router.refresh();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setOcupado(false); }
  }

  const linhas = dados?.linhas ?? [];
  const outro = dados?.outrosMeses[0];
  const todas = linhas.length > 0 && linhas.every((l) => sel.has(l.id));
  const alternar = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const alternarTodas = () => setSel(todas ? new Set() : new Set(linhas.map((l) => l.id)));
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
          Linha do banco não se exclui: fica aqui. Restaurada, volta para as pendentes.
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
          <Button variant="outline" size="sm" onClick={() => void restaurar()} disabled={!sel.size || ocupado || !podeConc} title={podeConc ? undefined : SEM_PERMISSAO_CONCILIAR} data-restaurar>Restaurar</Button>
        </div>
        {erro && <ErroAoCarregar compacto oque="os lançamentos arquivados" motivo={erro} onTentar={() => void carregar()} />}
        {/* Celular: um cartão por linha (data, origem, descrição, valor, situação e a caixa), como o resto do Frivo */}
        <div className="sm:hidden rounded-card border border-surface-border" data-cartoes-arquivados>
          {linhas.length > 0 && (
            <label className="flex items-center gap-3 px-3 py-2 border-b border-surface-border bg-surface-alt text-xs font-medium text-ink-muted">
              <input type="checkbox" aria-label="Selecionar todos" checked={todas} onChange={alternarTodas} />
              Selecionar todos
            </label>
          )}
          <ul className="divide-y divide-surface-border">
            {!dados ? <li className="px-3 py-6 text-center text-sm text-ink-muted">Carregando…</li>
              : linhas.length === 0 ? <li><SemResultado compacto periodo frase="Nenhum lançamento arquivado neste mês." /></li>
              : linhas.map((l) => (
                <li key={l.id} className={cn("flex gap-3 px-3 py-2.5", sel.has(l.id) && "bg-primary-50/60")} data-arquivado={l.id}>
                  <input type="checkbox" className="mt-1" aria-label={`Selecionar ${l.descricao}`} checked={sel.has(l.id)} onChange={() => alternar(l.id)} />
                  <button type="button" onClick={() => alternar(l.id)} className="min-w-0 flex-1 text-left text-sm space-y-0.5">
                    <span className="flex items-center justify-between gap-2">
                      <span className="tabular-nums text-ink-muted">{br(l.dia)} · Arquivo OFX</span>
                      <StatusPill tom={l.repetida ? "atencao" : "previsto"} tamanho="sm">{l.repetida ? "Repetida" : "Arquivado"}</StatusPill>
                    </span>
                    <span className="block text-ink break-words">{l.descricao}</span>
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-xs text-ink-muted">{l.documento ? `Documento ${l.documento}` : ""}</span>
                      <span className={cn("font-semibold tabular-nums whitespace-nowrap", l.valor < 0 ? "text-atrasado" : "text-ok-texto")} data-valor>{formatarMoeda(l.valor).replace("R$", "").trim()}</span>
                    </span>
                  </button>
                </li>
              ))}
          </ul>
        </div>
        <div className="hidden sm:block overflow-x-auto rounded-card border border-surface-border">
          <table className="w-full text-sm">
            <thead className="bg-surface-alt text-xs uppercase tracking-wide text-ink-muted">
              <tr>
                <th className="w-10 px-3 py-2"><input type="checkbox" aria-label="Selecionar todos" checked={todas} onChange={alternarTodas} /></th>
                <th className="px-3 py-2 text-left">Data</th><th className="px-3 py-2 text-left">Origem</th><th className="px-3 py-2 text-left">Descrição</th>
                <th className="px-3 py-2 text-right">Valor (R$)</th><th className="px-3 py-2 text-left">Situação</th>
              </tr>
            </thead>
            <tbody>
              {!dados ? <tr><td colSpan={6} className="px-3 py-6 text-center text-ink-muted">Carregando…</td></tr>
                : linhas.length === 0 ? <tr><td colSpan={6} data-sem-arquivados><SemResultado compacto periodo frase="Nenhum lançamento arquivado neste mês." /></td></tr>
                : linhas.map((l) => (
                  <tr key={l.id} className="border-t border-surface-border" data-arquivado={l.id}>
                    <td className="px-3 py-2"><input type="checkbox" aria-label={`Selecionar ${l.descricao}`} checked={sel.has(l.id)} onChange={() => alternar(l.id)} /></td>
                    <td className="px-3 py-2 tabular-nums whitespace-nowrap">{br(l.dia)}</td>
                    <td className="px-3 py-2 whitespace-nowrap">Arquivo OFX</td>
                    <td className="px-3 py-2">{l.descricao}{l.documento && <span className="block text-xs text-ink-muted">Documento {l.documento}</span>}</td>
                    <td className={cn("px-3 py-2 text-right tabular-nums whitespace-nowrap", l.valor < 0 ? "text-atrasado" : "text-ok-texto")}>{formatarMoeda(l.valor).replace("R$", "").trim()}</td>
                    <td className="px-3 py-2">{l.repetida ? <StatusPill tom="atencao" tamanho="sm">Repetida</StatusPill> : "Arquivado"}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>
    </Modal>
  );
}
