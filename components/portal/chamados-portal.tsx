"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Headset } from "lucide-react";
import { cn } from "@/lib/utils";
import { useLotes, VerMaisLote } from "@/components/ui/em-lotes";
import { TabelaPro, type ColunaPro } from "@/components/listagem/tabela-pro";
import { CampoBusca } from "@/components/listagem/listagem-ui";
import { SeletorDeLocal } from "@/components/portal/seletor-de-local";
import { PontoEstado } from "@/components/tecnico/estado-linha";
import { diaBR } from "@/components/portal/portal-ui";
import { ConteudoLinhaOs, textoDaVisita } from "@/components/portal/linha-os-portal";
import { STATUS_ENCERRADOS, type OsDoPortal } from "@/lib/portal/inicio";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";

/**
 * Os chamados e as visitas do cliente (rodada 3, PR 1). O chamado (o que o cliente abriu e a corretiva) e a visita
 * programada (preventiva, PMOC) ficam em abas separadas; o título é o tipo de serviço, o local e o equipamento, e o
 * número fica secundário. Estado em ponto e rótulo, sem pílula.
 */
const ABAS = [
  { id: "abertos", rotulo: "Chamados em aberto", curto: "Em aberto", filtro: (c: OsDoPortal) => c.natureza === "chamado" && !STATUS_ENCERRADOS.has(c.status) },
  { id: "visitas", rotulo: "Visitas programadas", curto: "Visitas", filtro: (c: OsDoPortal) => c.natureza === "visita" && !STATUS_ENCERRADOS.has(c.status) },
  { id: "concluidos", rotulo: "Concluídos", curto: "Concluídos", filtro: (c: OsDoPortal) => c.status === "CONCLUIDA" },
  { id: "todos", rotulo: "Todos", curto: "Todos", filtro: () => true },
] as const;
type Aba = (typeof ABAS)[number]["id"];

const COLUNAS: ColunaPro[] = [
  { id: "servico", titulo: "Serviço", obrigatoria: true, minimo: 240 },
  { id: "situacao", titulo: "Situação", largura: 190 },
  { id: "visita", titulo: "Visita", largura: 150 },
  { id: "aberto", titulo: "Abertura", largura: 110 },
  { id: "numero", titulo: "Número", largura: 110 },
];

/** Sem data marcada, no fim */
const dataDaVisita = (c: OsDoPortal) => (c.visita ? new Date(c.visita).getTime() : Infinity);
/** A próxima primeiro; na mesma hora, pelo nome do local ("Loja 2" antes de "Loja 10") */
const porVisita = (a: OsDoPortal, b: OsDoPortal) => {
  const da = dataDaVisita(a), db = dataDaVisita(b);
  return da === db ? (a.onde[0] ?? "").localeCompare(b.onde[0] ?? "", "pt-BR", { numeric: true }) : da - db;
};
const normalizar = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const ehAba = (v: string | undefined): v is Aba => ABAS.some((a) => a.id === v);
/** O último filtro da lista na sessão do navegador: o "Chamados" do detalhe e do menu volta para ele */
const CHAVE_FILTRO = "frivo:portal-chamados:filtro";

export interface FiltroChamados { aba?: string; q?: string; local?: string }

/**
 * PC-05/PC-07: aba, busca e local ficam na URL (voltar do detalhe devolve a mesma lista) e o local filtra a lista do
 * cliente com mais de um local. A lista chega inteira do servidor; o filtro roda aqui, sem recarregar a página.
 */
export function ChamadosPortal({ chamados, podeAbrir, locais = [], inicial = {}, limite }: {
  chamados: OsDoPortal[]; podeAbrir: boolean;
  /** Os locais do cliente (o filtro só aparece com mais de um que tenha chamado) */
  locais?: { id: string; nome: string }[];
  inicial?: FiltroChamados;
  /** A lista foi cortada nas N mais recentes (aviso no rodapé) */
  limite?: number;
}) {
  const abaPadrao = (): Aba => ABAS.find((a) => a.id !== "todos" && chamados.some(a.filtro))?.id ?? "todos";
  const [aba, setAba] = useState<Aba>(() => (ehAba(inicial.aba) ? inicial.aba : abaPadrao()));
  const [busca, setBusca] = useState(inicial.q ?? "");
  const opcoesLocal = useMemo(() => {
    const comChamado = new Set(chamados.map((c) => c.localId));
    return locais.filter((l) => comChamado.has(l.id)).map((l) => ({ value: l.id, label: l.nome }));
  }, [locais, chamados]);
  const [local, setLocal] = useState(() => (opcoesLocal.some((o) => o.value === inicial.local) ? inicial.local! : ""));

  // Abriu a lista "limpa" (menu, Voltar do detalhe): volta o último filtro desta sessão do navegador
  const restaurado = useRef(false);
  useEffect(() => {
    if (restaurado.current) return;
    restaurado.current = true;
    if (inicial.aba || inicial.q || inicial.local) return;
    try {
      const salvo = JSON.parse(window.sessionStorage.getItem(CHAVE_FILTRO) ?? "null") as FiltroChamados | null;
      if (!salvo) return;
      if (ehAba(salvo.aba)) setAba(salvo.aba);
      if (salvo.q) setBusca(salvo.q);
      if (salvo.local && opcoesLocal.some((o) => o.value === salvo.local)) setLocal(salvo.local);
    } catch { /* modo privado */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // O filtro vai para a URL (sem recarregar) e para a sessão do navegador
  useEffect(() => {
    if (!restaurado.current) return;
    const p = new URLSearchParams(window.location.search);
    const definir = (k: string, v: string) => (v ? p.set(k, v) : p.delete(k));
    definir("aba", aba === abaPadrao() ? "" : aba);
    definir("q", busca.trim());
    definir("local", local);
    const qs = p.toString();
    window.history.replaceState(window.history.state, "", qs ? `${window.location.pathname}?${qs}` : window.location.pathname);
    try { window.sessionStorage.setItem(CHAVE_FILTRO, JSON.stringify({ aba, q: busca.trim(), local })); } catch { /* modo privado */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aba, busca, local]);

  const doLocal = useMemo(() => (local ? chamados.filter((c) => c.localId === local) : chamados), [chamados, local]);
  const contagem = useMemo(() => Object.fromEntries(ABAS.map((a) => [a.id, doLocal.filter(a.filtro).length])), [doLocal]);
  const lista = useMemo(() => {
    const termo = normalizar(busca.trim());
    const f = ABAS.find((a) => a.id === aba)!.filtro;
    const achados = doLocal.filter((c) => f(c) && (!termo || normalizar([c.numero, c.servico, c.descricao, ...c.onde].filter(Boolean).join(" ")).includes(termo)));
    // As visitas programadas vêm pela data, a próxima primeiro (a lista é pela OS mais nova, que é a visita mais distante)
    return aba === "visitas" ? [...achados].sort(porVisita) : achados;
  }, [doLocal, aba, busca]);
  const lotes = useLotes(lista.length, `${aba}|${local}|${busca.trim()}`);
  const visiveis = lista.slice(0, lotes.mostrados);
  const filtrando = !!(busca.trim() || local);
  function limpar() { setBusca(""); setLocal(""); }

  if (!chamados.length) {
    return (
      <div className="bg-white rounded-card border border-surface-border shadow-card">
        <PrimeiraVez icone={Headset} frase="Nenhum chamado registrado." texto="O andamento de cada chamado aparece aqui."
          acao={podeAbrir ? <Link href="/portal/chamados/novo" className="btn-primary">Abrir chamado</Link> : undefined} />
      </div>
    );
  }

  return (
    <div className="bg-white rounded-card border border-surface-border shadow-card overflow-hidden" data-chamados-portal>
      <div className="flex flex-col lg:flex-row lg:items-center gap-3 p-3 border-b border-surface-border">
        {/* PC-06: no celular as quatro abas cabem (rótulo curto e quebra de linha), nenhuma fica escondida */}
        <div className="flex flex-wrap gap-1" role="tablist" aria-label="Situação">
          {ABAS.map((a) => (
            <button key={a.id} type="button" role="tab" aria-selected={aba === a.id} onClick={() => setAba(a.id)} data-aba-chamados={a.id}
              className={cn("shrink-0 h-11 sm:h-8 px-2.5 sm:px-3 rounded-lg text-sm transition-colors", aba === a.id ? "bg-acento-claro text-acento font-semibold" : "text-ink-muted hover:text-ink hover:bg-surface-page")}>
              <span className="sm:hidden">{a.curto}</span><span className="hidden sm:inline">{a.rotulo}</span>{" "}
              <span className="tabular-nums text-xs opacity-80">{contagem[a.id]}</span>
            </button>
          ))}
        </div>
        <div className="flex flex-col sm:flex-row gap-2 lg:ml-auto">
          {opcoesLocal.length > 1 && (
            <SeletorDeLocal valor={local} onChange={setLocal} locais={opcoesLocal} className="min-h-[36px] sm:max-w-[220px]" />
          )}
          <div className="sm:w-72"><CampoBusca valor={busca} onChange={setBusca} placeholder="Pesquisar chamado" rotulo="Pesquisar chamado" /></div>
        </div>
      </div>
      {!lista.length ? (
        filtrando
          ? <SemResultado busca={busca.trim()} onLimpar={limpar} />
          : <SemResultado frase="Nenhum chamado nesta situação." rotulo="Ver todos" onLimpar={() => setAba(ABAS[0].id)} />
      ) : (
        <TabelaPro
          tela="portal-chamados" preferencia="navegador" colunas={COLUNAS} atributos={{ "data-tabela-chamados-portal": true }}
          linhas={visiveis.map((c) => ({
            id: c.id, href: `/portal/chamados/${c.id}`, atributos: { "data-chamado-portal": c.id, "data-linha-os": c.natureza }, titulos: { servico: c.servico ?? c.numero },
            celulas: {
              servico: (
                <div className="min-w-0">
                  <Link href={`/portal/chamados/${c.id}`} className="block truncate font-semibold text-ink hover:text-acento" data-servico-os>{c.servico ?? c.numero}</Link>
                  {c.onde.length > 0 && <p className="flex gap-x-3 text-xs text-ink-muted truncate">{c.onde.map((o) => <span key={o} className="truncate">{o}</span>)}</p>}
                </div>
              ),
              situacao: <PontoEstado tom={c.estado.tom} rotulo={c.estado.rotulo} data-estado-os={c.status} />,
              visita: c.visita ? <span className={cn("tabular-nums", c.visitaPassou && !STATUS_ENCERRADOS.has(c.status) && "text-atencao-texto font-medium")} data-visita-os>{textoDaVisita(c)}</span> : null,
              // A abertura é do chamado; na visita programada é só o dia em que o cronograma gerou a OS (não diz nada ao cliente)
              aberto: c.natureza === "chamado" ? <span className="tabular-nums">{diaBR(c.aberto)}</span> : null,
              numero: <span className="font-mono text-xs text-ink-muted">{c.numero}</span>,
            },
          }))}
          cartoes={
            <ul className="divide-y divide-surface-linha">
              {visiveis.map((c) => (
                <li key={c.id}>
                  <Link href={`/portal/chamados/${c.id}`} className="flex px-4 py-3 active:bg-surface-page" data-chamado-portal={c.id} data-linha-os={c.natureza}>
                    <ConteudoLinhaOs os={c} />
                  </Link>
                </li>
              ))}
            </ul>
          }
        />
      )}
      <VerMaisLote {...lotes} className="px-4 py-3 border-t border-surface-border" />
      {limite && (
        <p className="px-4 py-2.5 border-t border-surface-border text-xs text-ink-muted" data-chamados-limite>
          Todos os chamados em aberto e os {limite} encerrados mais recentes.
        </p>
      )}
    </div>
  );
}
