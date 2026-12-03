"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronRight, Headset } from "lucide-react";
import { cn } from "@/lib/utils";
import { TabelaPro, type ColunaPro } from "@/components/listagem/tabela-pro";
import { CampoBusca, ListaVazia } from "@/components/listagem/listagem-ui";
import { StatusPill, TOM_ESTAGIO_OS } from "@/components/ui/status-pill";
import { PortalVazio, diaBR } from "@/components/portal/portal-ui";

/** O chamado como a lista do portal recebe (datas "AAAA-MM-DD", já no dia civil de Brasília) */
export interface ChamadoPortal {
  id: string; numero: string; descricao: string; status: string; statusRotulo: string; portal: boolean;
  aberto: string; visita: string | null; visitaPassou: boolean; local: string | null; equipamento: string | null;
}

const ENCERRADOS = new Set(["CONCLUIDA", "CANCELADA"]);
const ABAS = [
  { id: "abertos", rotulo: "Em aberto", filtro: (c: ChamadoPortal) => !ENCERRADOS.has(c.status) },
  { id: "concluidos", rotulo: "Concluídos", filtro: (c: ChamadoPortal) => c.status === "CONCLUIDA" },
  { id: "todos", rotulo: "Todos", filtro: () => true },
] as const;

const COLUNAS: ColunaPro[] = [
  { id: "numero", titulo: "Número", largura: 130, obrigatoria: true },
  { id: "descricao", titulo: "Descrição", obrigatoria: true, minimo: 200 },
  { id: "local", titulo: "Local / equipamento", largura: 210, minimo: 120 },
  { id: "aberto", titulo: "Aberto em", largura: 110 },
  { id: "visita", titulo: "Visita", largura: 190 },
  { id: "situacao", titulo: "Situação", largura: 170 },
];

const normalizar = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** UX-8 (Y16): "Agendada" mostra a data DA VISITA e avisa quando ficou para trás */
function Visita({ c }: { c: ChamadoPortal }) {
  if (c.status !== "AGENDADA" || !c.visita) return <span className="text-ink-muted">—</span>;
  return c.visitaPassou
    ? <span className="text-xs font-semibold text-atencao-texto">visita era {diaBR(c.visita)} — a reagendar</span>
    : <span className="tabular-nums">{diaBR(c.visita)}</span>;
}

export function ChamadosPortal({ chamados, podeAbrir }: { chamados: ChamadoPortal[]; podeAbrir: boolean }) {
  const [aba, setAba] = useState<(typeof ABAS)[number]["id"]>(() => (chamados.some(ABAS[0].filtro) ? "abertos" : "todos"));
  const [busca, setBusca] = useState("");
  const contagem = useMemo(() => Object.fromEntries(ABAS.map((a) => [a.id, chamados.filter(a.filtro).length])), [chamados]);
  const lista = useMemo(() => {
    const termo = normalizar(busca.trim());
    const f = ABAS.find((a) => a.id === aba)!.filtro;
    return chamados.filter((c) => f(c) && (!termo || normalizar([c.numero, c.descricao, c.local, c.equipamento].filter(Boolean).join(" ")).includes(termo)));
  }, [chamados, aba, busca]);

  if (!chamados.length) {
    return (
      <div className="bg-white rounded-card border border-surface-border shadow-card">
        <PortalVazio icone={Headset} titulo="Nenhum chamado registrado" texto="Os chamados abertos pelo portal e as visitas da equipe aparecem aqui."
          acao={podeAbrir ? <Link href="/portal/chamados/novo" className="btn-primary">Abrir chamado</Link> : undefined} />
      </div>
    );
  }

  return (
    <div className="bg-white rounded-card border border-surface-border shadow-card overflow-hidden" data-chamados-portal>
      <div className="flex flex-col md:flex-row md:items-center gap-3 p-3 border-b border-surface-border">
        <div className="flex gap-1 overflow-x-auto" role="tablist" aria-label="Situação">
          {ABAS.map((a) => (
            <button key={a.id} type="button" role="tab" aria-selected={aba === a.id} onClick={() => setAba(a.id)} data-aba-chamados={a.id}
              className={cn("shrink-0 h-8 px-3 rounded-lg text-sm transition-colors", aba === a.id ? "bg-acento-claro text-acento font-semibold" : "text-ink-muted hover:text-ink hover:bg-surface-page")}>
              {a.rotulo} <span className="tabular-nums text-xs opacity-80">{contagem[a.id]}</span>
            </button>
          ))}
        </div>
        <div className="md:ml-auto md:w-72"><CampoBusca valor={busca} onChange={setBusca} placeholder="Pesquisar chamado" rotulo="Pesquisar chamado" /></div>
      </div>
      {!lista.length ? <ListaVazia mensagem="Nenhum chamado encontrado" busca={busca || undefined} onLimpar={() => setBusca("")} /> : (
        <TabelaPro
          tela="portal-chamados" preferencia="navegador" colunas={COLUNAS} atributos={{ "data-tabela-chamados-portal": true }}
          linhas={lista.map((c) => ({
            id: c.id, href: `/portal/chamados/${c.id}`, atributos: { "data-chamado-portal": c.id }, titulos: { descricao: c.descricao },
            celulas: {
              numero: <span className="flex items-center gap-1.5"><Link href={`/portal/chamados/${c.id}`} className="font-mono text-xs font-semibold text-acento hover:underline">{c.numero}</Link>{c.portal && <StatusPill tom="previsto" tamanho="sm">Portal</StatusPill>}</span>,
              descricao: <span className="block truncate">{c.descricao}</span>,
              local: <div className="min-w-0"><p className="truncate">{c.local ?? "—"}</p>{c.equipamento && <p className="text-xs text-ink-muted truncate">{c.equipamento}</p>}</div>,
              aberto: <span className="tabular-nums">{diaBR(c.aberto)}</span>,
              visita: <Visita c={c} />,
              situacao: <StatusPill tom={TOM_ESTAGIO_OS[c.status] ?? "previsto"}>{c.statusRotulo}</StatusPill>,
            },
          }))}
          cartoes={
            <ul className="divide-y divide-surface-linha">
              {lista.map((c) => (
                <li key={c.id}>
                  <Link href={`/portal/chamados/${c.id}`} className="flex items-center gap-3 px-4 py-3 active:bg-surface-page" data-chamado-portal={c.id}>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-ink line-clamp-1">{c.descricao}</p>
                      <p className="text-xs text-ink-muted truncate"><span className="font-mono">{c.numero}</span> · {[c.local, c.equipamento].filter(Boolean).join(" · ") || diaBR(c.aberto)}</p>
                      <div className="mt-1 flex items-center gap-2 flex-wrap">
                        <StatusPill tom={TOM_ESTAGIO_OS[c.status] ?? "previsto"} tamanho="sm">{c.statusRotulo}</StatusPill>
                        {c.status === "AGENDADA" && c.visita && <span className="text-[11px] text-ink-muted"><Visita c={c} /></span>}
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-ink-subtle shrink-0" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          }
        />
      )}
    </div>
  );
}
