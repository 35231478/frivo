"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight, FileUp, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { cn, formatarMoeda } from "@/lib/utils";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { confirmar, toast } from "@/components/ui/avisos";
import { StatusPill } from "@/components/ui/status-pill";
import { ClienteCombobox } from "@/components/ui/cliente-combobox";
import { CampoCadastro } from "@/components/cadastros/campo-cadastro";
import { SeletorCadastro, useCadastro } from "@/components/cadastros/seletor-cadastro";
import { SeletorCategoria } from "@/components/financeiro/seletor-categoria";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { SEM_PERMISSAO_CONCILIAR } from "@/lib/financeiro/conciliacao-permissao";
import {
  DIAS_APROXIMADA, ROTULO_TIPO_AUTOMACAO, TIPOS_AUTOMACAO, nomeDoMes,
  type Automacao, type PreferenciasConciliacao, type TipoAutomacao,
} from "@/lib/financeiro/conciliacao";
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
 * (.OFX), Lançamentos arquivados, Configurar conciliação (Preferências e Automações) e Saldo por dia (banco x Frivo).
 * `?importar=1` na URL (o "Importar" da lista de contas) abre a de importar.
 */
export function JanelasConciliacao({ conta, mes, preferencias, saldoBanco = null, children }: {
  conta: { id: string; nome: string; tipo: string | null; ativo: boolean };
  /** O mês da tela ("AAAA-MM") */
  mes: string;
  preferencias: PreferenciasConciliacao;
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
      <ImportarExtrato aberto={janela === "importar"} onFechar={fechar} conta={conta} />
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

function ImportarExtrato({ aberto, onFechar, conta }: { aberto: boolean; onFechar: () => void; conta: { id: string; nome: string; ativo: boolean } }) {
  // Conciliação PR5: importar pede Financeiro › Conciliar extrato
  const podeConc = usePermissoes().pode("financeiro", "conciliar");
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
      if (!r.ok) { setErro(d.erro ?? "Não foi possível importar o arquivo. Tente de novo."); return; }
      setFeito({ novos: d.novos, repetidos: d.repetidos, fim: d.fim });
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
            <Button onClick={importar} loading={enviando} disabled={!conta.ativo || !podeConc} title={podeConc ? undefined : SEM_PERMISSAO_CONCILIAR} data-importar>Importar</Button>
          </div>
        </div>
      )}
    </Modal>
  );
}

interface LinhaArquivadaTela { id: string; dia: string; valor: number; descricao: string; documento: string | null }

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
                      <StatusPill tom="previsto" tamanho="sm">Arquivado</StatusPill>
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

/** Também no topo das Contas financeiras, como no Conta Azul (docs/financeiro/auditoria-padrao-ca.md): a mesma janela */
export function ConfigurarConciliacao({ aberto, onFechar, preferencias }: { aberto: boolean; onFechar: () => void; preferencias: PreferenciasConciliacao }) {
  const podeConc = usePermissoes().pode("financeiro", "conciliar");
  const router = useRouter();
  const [p, setP] = useState(preferencias);
  const [salvando, setSalvando] = useState(false);
  const [aba, setAba] = useState<"preferencias" | "automacoes">("preferencias");
  useEffect(() => { if (aberto) setP(preferencias); }, [aberto, preferencias]);
  // A aba volta para Preferências só quando a janela abre (não a cada atualização da tela atrás)
  useEffect(() => { if (aberto) setAba("preferencias"); }, [aberto]);
  async function salvar() {
    setSalvando(true);
    try {
      const r = await fetch("/api/financeiro/conciliacao/preferencias", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(p) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.erro ?? "Não foi possível salvar. Tente de novo.", "erro"); return; }
      toast("Preferências salvas.");
      onFechar();
      router.refresh();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setSalvando(false); }
  }
  return (
    <Modal aberto={aberto} onFechar={onFechar} titulo="Configurar conciliação" tamanho="lg">
      <div className="space-y-4" data-janela-configurar>
        <div className="flex gap-6 border-b border-surface-border" role="tablist">
          {([["preferencias", "Preferências"], ["automacoes", "Automações"]] as const).map(([k, r]) => (
            <button key={k} type="button" role="tab" aria-selected={aba === k} onClick={() => setAba(k)} data-aba-configurar={k}
              className={cn("-mb-px border-b-2 px-1 pb-2 text-sm font-semibold", aba === k ? "border-primary-600 text-primary-700" : "border-transparent text-ink-muted hover:text-ink")}>{r}</button>
          ))}
        </div>
        {aba === "automacoes" ? <Automacoes aberto={aberto} onFechar={onFechar} /> : (<>
        <div>
          <h3 className="text-sm font-semibold text-ink">Conciliação automática</h3>
          <p className="text-xs text-ink-muted mt-0.5">Como o Frivo acha sozinho o lançamento de cada linha do banco. Vale para todas as contas da empresa.</p>
        </div>
        <ToggleSwitch checked={p.exata} onChange={(v) => setP((x) => ({ ...x, exata: v }))} label="Correspondência exata" description="Mesmo valor e mesma data." />
        <ToggleSwitch checked={p.aproximada} onChange={(v) => setP((x) => ({ ...x, aproximada: v }))} label="Correspondência aproximada" description={`Mesmo valor, até ${DIAS_APROXIMADA} dias antes ou depois.`} />
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onFechar}>Cancelar</Button>
          <Button onClick={salvar} loading={salvando} disabled={!podeConc} title={podeConc ? undefined : SEM_PERMISSAO_CONCILIAR} data-salvar-preferencias>Salvar</Button>
        </div>
        </>)}
      </div>
    </Modal>
  );
}

const campoAut = "w-full h-10 px-3 rounded-lg border border-surface-border bg-white text-sm text-ink focus:outline-none focus:ring-2 focus:ring-primary-500";
const AUTOMACAO_VAZIA = { tipo: "DESPESA" as TipoAutomacao, texto: "", descricao: "", categoriaId: "", contraparteId: "", centroCustoId: "", ativo: true };

/**
 * Configurar conciliação › Automações: "quando a descrição do banco contiver" um texto, o Novo lançamento da linha já
 * vem com a descrição, a categoria, o cliente ou fornecedor e o centro de custo da regra. Vale para a empresa toda;
 * nada é lançado sozinho (só sugere, quem concilia confere).
 */
export function Automacoes({ aberto, onFechar, deDocumentos = false }: {
  aberto: boolean; onFechar: () => void;
  /** Aberta em Importações: as mesmas regras, só as de despesa, com o texto procurado no fornecedor do documento */
  deDocumentos?: boolean;
}) {
  const ondeProcura = deDocumentos ? "Quando o fornecedor do documento contiver" : "Quando a descrição do banco contiver";
  const podeConc = usePermissoes().pode("financeiro", "conciliar");
  const router = useRouter();
  const categorias = useCadastro("categorias-financeiras");
  const centros = useCadastro("centros-custo");
  const [lista, setLista] = useState<Automacao[] | null>(null);
  const [erro, setErro] = useState("");
  const [form, setForm] = useState<(typeof AUTOMACAO_VAZIA & { id?: string }) | null>(null);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [salvando, setSalvando] = useState(false);

  const carregar = useCallback(async () => {
    setErro("");
    try {
      const r = await fetch("/api/financeiro/conciliacao/automacoes");
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(d.erro ?? "Não foi possível carregar as automações. Tente de novo."); return; }
      setLista(deDocumentos ? (d.automacoes as Automacao[]).filter((a) => a.tipo === "DESPESA") : d.automacoes);
    } catch { setErro("Sem conexão. Tente de novo."); }
  }, [deDocumentos]);
  useEffect(() => { if (aberto) { setForm(null); carregar(); } }, [aberto, carregar]);

  const nomeCategoria = (id: string | null) => (id ? categorias.itens.find((c) => c.id === id)?.nome ?? "—" : "—");

  async function salvar() {
    if (!form) return;
    const e: Record<string, string> = {};
    if (!form.texto.trim()) e.texto = deDocumentos ? "Informe o texto do fornecedor." : "Informe o texto da descrição do banco.";
    setErros(e);
    if (Object.keys(e).length) return;
    setSalvando(true);
    try {
      const corpo = {
        tipo: form.tipo, texto: form.texto.trim(), descricao: form.descricao.trim() || null, categoriaId: form.categoriaId || null,
        contraparteId: form.contraparteId || null, centroCustoId: form.centroCustoId || null, ativo: form.ativo,
      };
      const r = await fetch(form.id ? `/api/financeiro/conciliacao/automacoes/${encodeURIComponent(form.id)}` : "/api/financeiro/conciliacao/automacoes", {
        method: form.id ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { if (d.campos) setErros(d.campos); toast(d.erro ?? "Não foi possível salvar. Tente de novo.", "erro"); return; }
      toast(form.id ? "Automação salva." : "Automação criada.");
      setForm(null);
      await carregar();
      router.refresh();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setSalvando(false); }
  }

  async function excluir(a: Automacao) {
    if (!(await confirmar({ titulo: "Excluir automação?", mensagem: `As linhas com "${a.texto}" deixam de vir com a sugestão desta regra.`, confirmarTexto: "Excluir", perigo: true }))) return;
    const r = await fetch(`/api/financeiro/conciliacao/automacoes/${encodeURIComponent(a.id)}`, { method: "DELETE" });
    if (!r.ok) { toast("Não foi possível excluir. Tente de novo.", "erro"); return; }
    toast("Automação excluída.");
    await carregar();
    router.refresh();
  }

  if (form) {
    const receita = form.tipo === "RECEITA";
    const msg = (k: string) => erros[k] && <span className="block mt-1 text-xs text-atrasado">{erros[k]}</span>;
    return (
      <div className="space-y-4" data-form-automacao>
        <h3 className="text-sm font-semibold text-ink">{form.id ? "Editar automação" : "Nova automação"}</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          {!deDocumentos && <label className="block">
            <span className="block text-sm font-medium text-ink mb-1">Tipo <span className="text-atrasado">*</span></span>
            <select value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value as TipoAutomacao, categoriaId: "", contraparteId: "" })} className={campoAut} data-campo-automacao="tipo">
              {TIPOS_AUTOMACAO.map((t) => <option key={t} value={t}>{ROTULO_TIPO_AUTOMACAO[t]}</option>)}
            </select>
          </label>}
          <label className="block">
            <span className="block text-sm font-medium text-ink mb-1">{ondeProcura} <span className="text-atrasado">*</span></span>
            <input value={form.texto} onChange={(e) => setForm({ ...form, texto: e.target.value })} maxLength={120} placeholder="Ex.: POSTO SHELL" className={campoAut} data-campo-automacao="texto" />
            {msg("texto")}
          </label>
          <label className="block sm:col-span-2">
            <span className="block text-sm font-medium text-ink mb-1">Descrição do lançamento</span>
            <input value={form.descricao} onChange={(e) => setForm({ ...form, descricao: e.target.value })} maxLength={300} placeholder="Opcional" className={campoAut} data-campo-automacao="descricao" />
          </label>
          <div>
            <span className="block text-sm font-medium text-ink mb-1">Categoria</span>
            <SeletorCategoria tipo={receita ? "RECEITA" : "DESPESA"} valor={form.categoriaId} onChange={(v) => setForm({ ...form, categoriaId: v })} itens={categorias.itens} placeholder="Opcional" nome="categoriaId" />
            {msg("categoriaId")}
          </div>
          <div>
            <span className="block text-sm font-medium text-ink mb-1">{receita ? "Cliente" : "Fornecedor"}</span>
            {receita
              // A regra só guarda quem já tem o tipo: a etiqueta que falta é marcada no lançamento, não na regra
              ? <ClienteCombobox value={form.contraparteId} onChange={(v) => setForm({ ...form, contraparteId: v })} soDoTipo />
              : <CampoCadastro papel="fornecedor" value={form.contraparteId} onChange={(v) => setForm({ ...form, contraparteId: v })} placeholder="Opcional" soDoTipo nome="fornecedorId" />}
            {msg("contraparteId")}
          </div>
          <div>
            <span className="block text-sm font-medium text-ink mb-1">Centro de custo</span>
            <SeletorCadastro entidade="centros-custo" valor={form.centroCustoId} itens={centros.itens} vazio="Opcional" onChange={(v) => setForm({ ...form, centroCustoId: v })} nome="centroCustoId" />
            {msg("centroCustoId")}
          </div>
          <div className="self-end">
            <ToggleSwitch checked={form.ativo} onChange={(v) => setForm({ ...form, ativo: v })} label="Ativa" />
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={() => { setForm(null); setErros({}); }}>Voltar</Button>
          <Button onClick={salvar} loading={salvando} disabled={!podeConc} title={podeConc ? undefined : SEM_PERMISSAO_CONCILIAR} data-salvar-automacao>Salvar</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4" data-lista-automacoes>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="text-xs text-ink-muted max-w-md">{deDocumentos ? "A regra preenche o documento da fila. Vale também na conciliação." : "Achou o texto na descrição do banco, o Novo lançamento já vem preenchido."}</p>
        <Button size="sm" onClick={() => { setErros({}); setForm({ ...AUTOMACAO_VAZIA }); }} disabled={!podeConc} title={podeConc ? undefined : SEM_PERMISSAO_CONCILIAR} data-nova-automacao><Plus className="w-4 h-4" />Nova automação</Button>
      </div>
      {erro && <ErroAoCarregar compacto oque="as automações" motivo={erro} onTentar={() => void carregar()} />}
      {!lista ? !erro && <p className="text-sm text-ink-muted">Carregando…</p> : !lista.length ? (
        <PrimeiraVez frase="Nenhuma automação cadastrada." acao={podeConc && <AcaoVazio rotulo="Nova automação" onClick={() => { setErros({}); setForm({ ...AUTOMACAO_VAZIA }); }} />} data-automacoes-vazia />
      ) : (
        <div className="overflow-x-auto rounded-card border border-surface-border">
          <table className="w-full text-sm">
            <thead className="bg-surface-alt text-left text-xs text-ink-muted">
              <tr><th className="px-3 py-2 font-medium">Tipo</th><th className="px-3 py-2 font-medium">{deDocumentos ? "Fornecedor contém" : "Descrição do banco contém"}</th><th className="px-3 py-2 font-medium">Descrição</th><th className="px-3 py-2 font-medium">Categoria</th><th className="px-3 py-2" /></tr>
            </thead>
            <tbody>
              {lista.map((a) => (
                <tr key={a.id} className="border-t border-surface-border" data-automacao={a.id}>
                  <td className="px-3 py-2 whitespace-nowrap">{ROTULO_TIPO_AUTOMACAO[a.tipo]}{!a.ativo && <> <StatusPill tom="previsto" tamanho="sm">Inativa</StatusPill></>}</td>
                  <td className="px-3 py-2 font-medium">{a.texto}</td>
                  <td className="px-3 py-2">{a.descricao || "—"}</td>
                  <td className="px-3 py-2">{nomeCategoria(a.categoriaId)}</td>
                  <td className="px-3 py-2 whitespace-nowrap text-right">
                    <button type="button" aria-label={`Editar ${a.texto}`} disabled={!podeConc} className="p-1 text-ink-muted hover:text-ink disabled:opacity-40" data-editar-automacao
                      onClick={() => { setErros({}); setForm({ id: a.id, tipo: a.tipo, texto: a.texto, descricao: a.descricao ?? "", categoriaId: a.categoriaId ?? "", contraparteId: a.contraparteId ?? "", centroCustoId: a.centroCustoId ?? "", ativo: a.ativo }); }}>
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button type="button" aria-label={`Excluir ${a.texto}`} disabled={!podeConc} className="p-1 text-ink-muted hover:text-atrasado disabled:opacity-40" onClick={() => excluir(a)} data-excluir-automacao><Trash2 className="w-4 h-4" /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="flex justify-end pt-2"><Button variant="outline" onClick={onFechar}>Fechar</Button></div>
    </div>
  );
}
