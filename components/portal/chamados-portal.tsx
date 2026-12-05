"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Headset } from "lucide-react";
import { cn } from "@/lib/utils";
import { TabelaPro, type ColunaPro } from "@/components/listagem/tabela-pro";
import { CampoBusca, ListaVazia } from "@/components/listagem/listagem-ui";
import { PontoEstado } from "@/components/tecnico/estado-linha";
import { PortalVazio, diaBR } from "@/components/portal/portal-ui";
import { ConteudoLinhaOs, textoDaVisita } from "@/components/portal/linha-os-portal";
import { STATUS_ENCERRADOS, type OsDoPortal } from "@/lib/portal/inicio";

/**
 * Os chamados e as visitas do cliente (rodada 3, PR 1). O chamado (o que o cliente abriu e a corretiva) e a visita
 * programada (preventiva, PMOC) ficam em abas separadas; o título é o tipo de serviço, o local e o equipamento, e o
 * número fica secundário. Estado em ponto e rótulo, sem pílula.
 */
const ABAS = [
  { id: "abertos", rotulo: "Chamados em aberto", filtro: (c: OsDoPortal) => c.natureza === "chamado" && !STATUS_ENCERRADOS.has(c.status) },
  { id: "visitas", rotulo: "Visitas programadas", filtro: (c: OsDoPortal) => c.natureza === "visita" && !STATUS_ENCERRADOS.has(c.status) },
  { id: "concluidos", rotulo: "Concluídos", filtro: (c: OsDoPortal) => c.status === "CONCLUIDA" },
  { id: "todos", rotulo: "Todos", filtro: () => true },
] as const;
type Aba = (typeof ABAS)[number]["id"];

const COLUNAS: ColunaPro[] = [
  { id: "servico", titulo: "Serviço", obrigatoria: true, minimo: 240 },
  { id: "situacao", titulo: "Situação", largura: 190 },
  { id: "visita", titulo: "Visita", largura: 150 },
  { id: "aberto", titulo: "Abertura", largura: 110 },
  { id: "numero", titulo: "Número", largura: 110 },
];

const normalizar = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function ChamadosPortal({ chamados, podeAbrir }: { chamados: OsDoPortal[]; podeAbrir: boolean }) {
  const [aba, setAba] = useState<Aba>(() => ABAS.find((a) => a.id !== "todos" && chamados.some(a.filtro))?.id ?? "todos");
  const [busca, setBusca] = useState("");
  const contagem = useMemo(() => Object.fromEntries(ABAS.map((a) => [a.id, chamados.filter(a.filtro).length])), [chamados]);
  const lista = useMemo(() => {
    const termo = normalizar(busca.trim());
    const f = ABAS.find((a) => a.id === aba)!.filtro;
    return chamados.filter((c) => f(c) && (!termo || normalizar([c.numero, c.servico, c.descricao, ...c.onde].filter(Boolean).join(" ")).includes(termo)));
  }, [chamados, aba, busca]);

  if (!chamados.length) {
    return (
      <div className="bg-white rounded-card border border-surface-border shadow-card">
        <PortalVazio icone={Headset} titulo="Nenhum chamado registrado"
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
              {lista.map((c) => (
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
    </div>
  );
}
