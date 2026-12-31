"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowRightLeft, Car, FileText, Loader2, Pencil, Plus, StickyNote, UserRound, Users } from "lucide-react";
import { cn, formatarData } from "@/lib/utils";
import { plural } from "@/lib/texto/plural";
import { DEBOUNCE_BUSCA_MS } from "@/components/listagem/use-listagem-url";
import { CampoBusca } from "@/components/listagem/listagem-ui";
import { Drawer } from "@/components/ui/drawer";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { FormSection } from "@/components/ui/form-field";
import { StatusPill } from "@/components/ui/status-pill";
import { CaixaOsFuturas } from "@/components/ui/caixa-os-futuras";
import { ErroAoCarregar, PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";
import { toast } from "@/components/ui/avisos";
import { rotuloEquipe } from "@/lib/atividade-equipe";
import { DETALHE_FUTURAS, SEM_EQUIPE, somaDosContratos, textoLevarFuturas, textoMovidos, type ContratoDaEquipe } from "@/lib/equipes/contratos-da-equipe";
import type { MesDaCarga } from "@/lib/equipes/carga";
import { CargaDaEquipe, ComoFica } from "@/components/equipes/carga-equipe";
import { UsarSugestao } from "@/components/equipes/sugestao-de-equipe";
import { PassarContratos, passarContratos, useFuturasDosContratos } from "@/components/equipes/passar-contratos";

export type AbaEquipe = "dados" | "contratos";
export interface EquipeDaGaveta { id: string; nome: string; cor: string; ativa: boolean; lider: string | null; membros: string[]; veiculos: string[]; observacoes: string | null }

export const DICA_VISITAS = "Visitas de contrato neste mês, nos tipos de OS com “Usar a equipe do contrato”: as feitas pela equipe e as a fazer nos contratos dela.";

/**
 * A ficha rápida da equipe, no jeito da ficha do Field: Dados e Contratos. `equipe` null = os contratos sem equipe, só com a
 * lista. Adicionar e passar contratos: Equipes › Gerenciar e Contratos › Editar (o servidor confere).
 */
export function GavetaEquipe({ aberto, equipe, aba, onAba, onFechar, hrefEditar, veContratos, podeMover, aoMudar }: {
  aberto: boolean; equipe: EquipeDaGaveta | null; aba: AbaEquipe; onAba: (a: AbaEquipe) => void; onFechar: () => void;
  hrefEditar?: string; veContratos: boolean; podeMover: boolean; aoMudar: () => void;
}) {
  const abas = [{ id: "dados", label: "Dados", icone: Users }, ...(veContratos ? [{ id: "contratos", label: "Contratos", icone: FileText }] : [])];
  const naContratos = !equipe || (aba === "contratos" && veContratos);
  return (
    <Drawer
      aberto={aberto} onFechar={onFechar} tamanho="grande"
      titulo={equipe ? (
        <span className="flex items-center gap-2 min-w-0">
          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: equipe.cor }} aria-hidden />
          <span className="truncate">{equipe.nome}</span>
          {!equipe.ativa && <StatusPill tom="previsto" tamanho="sm">Inativa</StatusPill>}
        </span>
      ) : "Contratos sem equipe"}
      acoes={equipe && hrefEditar ? (
        <Link prefetch={false} href={hrefEditar} title="Editar" aria-label={`Editar ${equipe.nome}`} data-editar-equipe-gaveta className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-ink-muted hover:text-primary-600 hover:bg-primary-50">
          <Pencil className="w-4 h-4" aria-hidden />
        </Link>
      ) : undefined}
      abas={equipe ? abas : undefined} abaAtiva={naContratos ? "contratos" : "dados"} onAbaChange={(id) => onAba(id as AbaEquipe)}
    >
      <div data-gaveta-equipe={equipe?.id ?? SEM_EQUIPE}>
        {naContratos
          ? <Contratos key={equipe?.id ?? SEM_EQUIPE} equipeId={equipe?.id ?? null} nome={equipe ? rotuloEquipe(equipe.nome) : null} ativa={equipe?.ativa ?? true} podeMover={podeMover} aoMudar={aoMudar} />
          : equipe && <Dados e={equipe} />}
      </div>
    </Drawer>
  );
}

function Lista({ itens, vazio }: { itens: string[]; vazio: string }) {
  if (!itens.length) return <p className="text-sm text-ink-muted">{vazio}</p>;
  return <ul className="flex flex-wrap gap-2">{itens.map((i) => <li key={i} className="rounded-full border border-surface-border px-2.5 py-1 text-sm text-ink">{i}</li>)}</ul>;
}
const icone = "w-3.5 h-3.5";
function Dados({ e }: { e: EquipeDaGaveta }) {
  return (
    <div className="space-y-5" data-aba-dados>
      <FormSection title="Líder" icon={<UserRound className={icone} />}><p className={cn("text-sm", e.lider ? "text-ink" : "text-ink-muted")}>{e.lider ?? "Sem líder"}</p></FormSection>
      <FormSection title={`Colaboradores (${e.membros.length})`} icon={<Users className={icone} />}><Lista itens={e.membros} vazio="Nenhum colaborador nesta equipe." /></FormSection>
      <FormSection title={`Veículos (${e.veiculos.length})`} icon={<Car className={icone} />}><Lista itens={e.veiculos} vazio="Nenhum veículo nesta equipe." /></FormSection>
      <FormSection title="Observações" icon={<StickyNote className={icone} />}><p className={cn("text-sm whitespace-pre-wrap break-words", e.observacoes ? "text-ink" : "text-ink-muted")}>{e.observacoes || "Sem observações."}</p></FormSection>
    </div>
  );
}

async function ler(url: string) {
  const r = await fetch(url, { cache: "no-store" });
  const d = await r.json().catch(() => null);
  if (!r.ok || !d) throw new Error(d?.erro ?? "Não foi possível carregar. Tente de novo.");
  return d;
}
const motivoDe = (e: unknown) => (e instanceof TypeError ? "Sem conexão. Tente de novo." : (e as Error).message);

function Contratos({ equipeId, nome, ativa, podeMover, aoMudar }: { equipeId: string | null; nome: string | null; ativa: boolean; podeMover: boolean; aoMudar: () => void }) {
  const [lista, setLista] = useState<ContratoDaEquipe[] | null>(null);
  const [carga, setCarga] = useState<MesDaCarga[] | null>(null);
  const [erro, setErro] = useState("");
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [modo, setModo] = useState<"lista" | "adicionar" | "passar">("lista");
  const carregar = useCallback(async () => {
    setErro("");
    try { const d = await ler(`/api/equipes/${equipeId ?? SEM_EQUIPE}/contratos`); setLista(d.contratos); setCarga(d.carga ?? null); setMarcados(new Set()); }
    catch (e) { setErro(motivoDe(e)); }
  }, [equipeId]);
  useEffect(() => { void carregar(); }, [carregar]);
  const mudou = () => { setModo("lista"); void carregar(); aoMudar(); };

  if (erro) return <ErroAoCarregar oque="os contratos" motivo={erro} onTentar={() => void carregar()} />;
  if (!lista) return <Carregando texto="Carregando contratos…" />;
  if (modo === "adicionar" && equipeId && nome) return <Adicionar equipeId={equipeId} nome={nome} onVoltar={() => setModo("lista")} aoAdicionar={mudou} />;

  const total = somaDosContratos(lista);
  const comVisitas = total.visitasNoMes !== undefined;
  const todos = lista.length > 0 && marcados.size === lista.length;
  const adicionar = podeMover && equipeId && ativa ? (
    <Button type="button" onClick={() => setModo("adicionar")} data-adicionar-contratos><Plus className="w-4 h-4" aria-hidden /> Adicionar contratos</Button>
  ) : null;
  // Sem contrato, a carga ainda aparece se a equipe fez visitas (as de um contrato que passou para outra ficam com ela)
  if (!lista.length) return (
    <div className="space-y-4">
      {carga?.some((m) => m.visitas > 0) && <CargaDaEquipe meses={carga} />}
      <PrimeiraVez icone={FileText} frase={equipeId ? "Nenhum contrato nesta equipe." : "Nenhum contrato sem equipe."} acao={adicionar} data-sem-contratos />
    </div>
  );

  return (
    <div className="space-y-4" data-aba-contratos>
      {carga && <CargaDaEquipe meses={carga} />}
      <div className="flex flex-wrap items-center gap-2">
        {podeMover && (
          <label className="flex min-h-[44px] items-center gap-2 text-sm text-ink">
            <input type="checkbox" checked={todos} onChange={() => setMarcados(todos ? new Set() : new Set(lista.map((c) => c.id)))} className={CAIXA} data-marcar-todos /> Selecionar todos
          </label>
        )}
        <span className="flex-1" />
        {podeMover && (
          <Button type="button" variant="outline" disabled={!marcados.size} onClick={() => setModo("passar")} data-passar-marcados>
            <ArrowRightLeft className="w-4 h-4" aria-hidden /> Passar para outra equipe{marcados.size ? ` (${marcados.size})` : ""}
          </Button>
        )}
        {adicionar}
      </div>
      {modo === "passar" && marcados.size > 0 && (
        <div className="rounded-card border border-primary-300 p-4">
          <PassarContratos ids={[...marcados]} de={equipeId} comSemEquipe={!!equipeId} onCancelar={() => setModo("lista")} aoPassar={mudou} />
        </div>
      )}
      <div className="card overflow-hidden">
        <table className="w-full text-sm max-md:block" data-contratos-da-equipe>
          <thead className="max-md:hidden bg-surface-alt text-left text-xs font-semibold text-ink-muted">
            <tr>
              {podeMover && <th className="w-10 pl-4" aria-label="Selecionar" />}
              <th className="px-3 py-2">Cliente</th><th className="px-3 py-2">Locais</th><th className="px-3 py-2 text-right">Equipamentos</th>
              {comVisitas && <><th className="px-3 py-2">Próxima visita</th><th className="px-3 py-2 text-right whitespace-nowrap">Visitas no mês <Dica texto={DICA_VISITAS} rotulo="Visitas no mês" /></th></>}
            </tr>
          </thead>
          <tbody className="max-md:block divide-y divide-surface-border">
            {lista.map((c) => (
              <tr key={c.id} data-contrato-da-equipe={c.id} className="max-md:grid max-md:grid-cols-[auto_1fr_1fr] max-md:gap-x-3 max-md:px-3 max-md:py-3">
                {podeMover && <td className="pl-4 py-2 max-md:p-0 max-md:row-span-3"><Caixa marcada={marcados.has(c.id)} rotulo={`${c.cliente}, ${c.numero}`} onMudar={() => setMarcados(alternar(marcados, c.id))} /></td>}
                <td className="px-3 py-2 max-md:p-0 max-md:col-start-2 max-md:col-span-2 min-w-0">
                  <span className="block font-medium text-ink break-words">{c.cliente}</span>
                  <Link prefetch={false} href={`/contratos/${c.id}`} className="text-xs text-primary-600 hover:underline">{c.numero}{c.nome ? ` · ${c.nome}` : ""}</Link>
                  {c.sugestao && <UsarSugestao sugestao={c.sugestao} contratoId={podeMover ? c.id : undefined} aoUsar={mudou} />}
                </td>
                <Celula rotulo="Locais" classe="max-md:col-start-2"><span title={c.locais.join(", ")}>{c.locais.length === 1 ? c.locais[0] : plural(c.locais.length, "local", "locais")}</span></Celula>
                <Celula rotulo="Equipamentos" direita>{c.equipamentos}</Celula>
                {comVisitas && <Celula rotulo="Próxima visita" classe="max-md:col-start-2">{c.proximaVisita ? formatarData(c.proximaVisita) : <span className="text-ink-subtle">—</span>}</Celula>}
                {comVisitas && <Celula rotulo="Visitas no mês" direita>{c.visitasNoMes}</Celula>}
              </tr>
            ))}
          </tbody>
          <tfoot className="max-md:block border-t border-surface-border bg-surface-alt font-semibold text-ink" data-total-contratos>
            <tr className="max-md:grid max-md:grid-cols-2 max-md:gap-x-3 max-md:px-3 max-md:py-3">
              {podeMover && <td className="max-md:hidden" />}
              <td className="px-3 py-2 max-md:p-0 max-md:col-span-2">Total: {plural(total.contratos, "contrato", "contratos")}</td>
              <Celula rotulo="Locais">{total.locais}</Celula>
              <Celula rotulo="Equipamentos" direita>{total.equipamentos}</Celula>
              {comVisitas && <td className="max-md:hidden" />}
              {comVisitas && <Celula rotulo="Visitas no mês" direita>{total.visitasNoMes}</Celula>}
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

const CAIXA = "w-4 h-4 rounded border-surface-border text-primary-600";
const alternar = (s: Set<string>, id: string) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; };
function Caixa({ marcada, rotulo, onMudar }: { marcada: boolean; rotulo: string; onMudar: () => void }) {
  return <label className="-m-2 inline-flex p-2"><input type="checkbox" checked={marcada} onChange={onMudar} aria-label={`Selecionar ${rotulo}`} className={CAIXA} /></label>;
}
/** No celular a linha vira cartão, e o nome da coluna vai junto do valor */
function Celula({ rotulo, direita, classe, children }: { rotulo: string; direita?: boolean; classe?: string; children: ReactNode }) {
  return <td className={cn("px-3 py-2 tabular-nums max-md:p-0 max-md:pt-1 max-md:text-xs", direita && "md:text-right", classe)}><span className="md:hidden font-normal text-ink-muted">{rotulo}: </span>{children}</td>;
}
const Carregando = ({ texto }: { texto: string }) => <p className="flex items-center gap-2 text-sm text-ink-muted"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> {texto}</p>;

/** A busca nos contratos ativos das outras equipes e nos sem equipe: vários de uma vez, com a equipe atual à vista */
function Adicionar({ equipeId, nome, onVoltar, aoAdicionar }: { equipeId: string; nome: string; onVoltar: () => void; aoAdicionar: () => void }) {
  const [q, setQ] = useState("");
  const [r, setR] = useState<{ itens: ContratoDaEquipe[]; total: number } | null>(null);
  const [buscando, setBuscando] = useState(true);
  const [erro, setErro] = useState("");
  const [tentativa, setTentativa] = useState(0);
  // O marcado fica mesmo quando a busca muda
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [levar, setLevar] = useState(true);
  const [feitos, setFeitos] = useState<number | null>(null);
  const ids = useMemo(() => [...marcados], [marcados]);
  const futuras = useFuturasDosContratos(ids, equipeId);
  useEffect(() => {
    let vivo = true;
    setBuscando(true);
    const t = setTimeout(() => {
      ler(`/api/equipes/${equipeId}/contratos?adicionar=1&q=${encodeURIComponent(q)}`)
        .then((d) => { if (vivo) { setR(d); setErro(""); } }).catch((e) => { if (vivo) setErro(motivoDe(e)); }).finally(() => { if (vivo) setBuscando(false); });
    }, q ? DEBOUNCE_BUSCA_MS : 0);
    return () => { vivo = false; clearTimeout(t); };
  }, [equipeId, q, tentativa]);

  async function adicionar() {
    setErro(""); setFeitos(0);
    try { toast(textoMovidos(await passarContratos(ids, equipeId, levar && !!futuras.n, setFeitos), nome)); aoAdicionar(); }
    catch (e) { setErro(motivoDe(e)); } finally { setFeitos(null); }
  }
  const enviando = feitos !== null;
  return (
    <div className="space-y-4" data-adicionar>
      <div className="flex items-center gap-2">
        <h3 className="text-sm font-semibold text-ink">Adicionar contratos</h3>
        <Dica texto="Contratos ativos das outras equipes e os sem equipe. O contrato sai da equipe atual." rotulo="Adicionar contratos" />
      </div>
      <CampoBusca valor={q} onChange={setQ} carregando={buscando} rotulo="Pesquisar contrato" placeholder="Pesquisar por cliente, contrato ou equipe" atalho={false} />
      {erro && !enviando && <ErroAoCarregar compacto oque="os contratos" motivo={erro} onTentar={() => setTentativa((x) => x + 1)} />}
      {!r && !erro && <Carregando texto="Carregando contratos…" />}
      {r && r.itens.length === 0 && (q ? <SemResultado busca={q} onLimpar={() => setQ("")} /> : <PrimeiraVez compacto frase="Nenhum contrato para adicionar." />)}
      {r && r.itens.length > 0 && (
        <ul className="card divide-y divide-surface-border" data-resultado-adicionar>
          {r.itens.map((c) => (
            <li key={c.id}>
              <label className="flex cursor-pointer items-start gap-3 px-4 py-2.5 hover:bg-surface-alt" data-opcao-contrato={c.id}>
                <input type="checkbox" checked={marcados.has(c.id)} onChange={() => setMarcados(alternar(marcados, c.id))} className={cn(CAIXA, "mt-0.5")} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-ink break-words">{c.cliente}</span>
                  <span className="block text-xs text-ink-muted">{[c.numero, c.nome, plural(c.locais.length, "local", "locais"), plural(c.equipamentos, "equipamento", "equipamentos")].filter(Boolean).join(" · ")}</span>
                </span>
                <span className={cn("shrink-0 max-w-[40%] text-right text-xs", c.equipe ? "text-ink" : "text-ink-muted")} data-equipe-atual>{c.equipe ?? "Sem equipe"}</span>
              </label>
            </li>
          ))}
        </ul>
      )}
      {r && r.total > r.itens.length && <p className="text-xs text-ink-muted">{r.itens.length} de {r.total} contratos. Pesquise para achar os outros.</p>}
      {futuras.erro && <ErroAoCarregar compacto oque="as OS futuras" motivo={futuras.erro} onTentar={futuras.recontar} />}
      <CaixaOsFuturas id="adicionar-contratos" n={futuras.n} marcado={levar} onChange={setLevar} texto={textoLevarFuturas} detalhe={DETALHE_FUTURAS} />
      <ComoFica ids={ids} de={null} para={equipeId} ligado={levar} />
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onVoltar} disabled={enviando}>Cancelar</Button>
        <Button type="button" onClick={() => void adicionar()} disabled={!ids.length || enviando || futuras.contando || !!futuras.erro} data-confirmar-adicionar>
          {enviando ? <><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> {feitos} de {ids.length}</> : `Adicionar${ids.length ? ` (${ids.length})` : ""}`}
        </Button>
      </div>
    </div>
  );
}
