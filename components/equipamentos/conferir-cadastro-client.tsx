"use client";

import { useState } from "react";
import Link from "next/link";
import { LinkSePode } from "@/components/ui/link-se-pode";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, CheckCircle2, Layers, Loader2, PencilLine, QrCode, ScanLine, Smartphone, Undo2, X } from "lucide-react";
import { confirmar, toast } from "@/components/ui/avisos";
import { cn, formatarDataHora } from "@/lib/utils";
import { CabecalhoLista, MaisAcoes } from "@/components/listagem/cabecalho-lista";
import { BotaoFiltros, FiltrosAplicados, type EtiquetaFiltro } from "@/components/listagem/filtros-lista";
import type { FiltroDef } from "@/components/listagem/barra-filtros";
import { Dica } from "@/components/ui/dica";
import {
  ROTULO_ACAO, ROTULO_SITUACAO, type AcaoAlteracao, type GrupoMesmoModelo, type ModoCorrecao, type SituacaoAlteracao,
} from "@/lib/equipamento/alteracoes-campo";
import { ehAvisoDeEtiqueta, ROTULO_ETIQUETA_ILEGIVEL } from "@/lib/equipamento/etiqueta-ilegivel";
import { ehAvisoDeQrInativo, ROTULO_QR_INATIVO, textoQrInativo } from "@/lib/equipamento/etiqueta-inativo";
import type { AlteracaoNaLista } from "@/lib/equipamento/alteracoes-campo-server";
import { useAosPoucos } from "@/components/listagem/mostrar-mais";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";

/**
 * A24/A30: Equipamentos › Conferir cadastro (o servidor carrega; aqui as duas abas e os cliques).
 * "Alterados em campo": antes e depois de cada dado que o técnico mudou, Manter ou Voltar ao anterior (já gravado) e
 * Aplicar ou Descartar (sugestão). "Mesmo modelo com tipos diferentes": "Usar este tipo em todos" por grupo.
 */
interface Props {
  aba: "alterados" | "modelos";
  todas: boolean;
  equipamentoId: string | null;
  alteracoes: AlteracaoNaLista[];
  grupos: GrupoMesmoModelo[];
  modo: ModoCorrecao;
  podeEditar: boolean;
  podeConfigurar: boolean;
}

const TEXTO_MODO: Record<ModoCorrecao, string> = {
  CONFERENCIA: "O técnico corrige o cadastro pelo app e a correção vale na hora. Confira aqui: Manter ou Voltar ao anterior.",
  SUGERE: "O técnico só sugere a correção pelo app. Aplique ou descarte aqui.",
  NAO: "O técnico não corrige dados do equipamento pelo app. Aqui fica o que já foi alterado em campo.",
};

const AJUDA_MODELOS = "Marca e modelo iguais com mais de um tipo, só equipamentos ativos. O tipo muda o checklist e o relatório.";

const ICONE_ACAO: Record<AcaoAlteracao, typeof Check> = { manter: Check, voltar: Undo2, aplicar: Check, descartar: X };

export function ConferirCadastroClient({ aba: abaInicial, todas, equipamentoId, alteracoes, grupos, modo, podeEditar, podeConfigurar }: Props) {
  const router = useRouter();
  const [aba, setAba] = useState(abaInicial);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const { visiveis, rodape } = useAosPoucos(alteracoes, String(todas));
  const pendentes = alteracoes.filter((a) => a.situacao === "PENDENTE").length;

  const url = (p: { ver?: string | null; equipamentoId?: string | null; aba?: string | null }) => {
    const q = new URLSearchParams();
    const ver = p.ver === undefined ? (todas ? "todas" : null) : p.ver;
    const eq = p.equipamentoId === undefined ? equipamentoId : p.equipamentoId;
    const ab = p.aba === undefined ? (aba === "modelos" ? "modelos" : null) : p.aba;
    if (ab) q.set("aba", ab);
    if (ver) q.set("ver", ver);
    if (eq) q.set("equipamentoId", eq);
    const s = q.toString();
    return s ? `/equipamentos/conferir?${s}` : "/equipamentos/conferir";
  };

  async function decidir(a: AlteracaoNaLista, acao: AcaoAlteracao) {
    if (acao === "voltar") {
      const ok = await confirmar({ titulo: "Voltar ao anterior", mensagem: `${a.rotulo} de ${a.equipamento.titulo} volta para "${a.antes ?? "vazio"}".`, confirmarTexto: "Voltar ao anterior" });
      if (!ok) return;
    }
    setOcupado(a.id);
    try {
      const r = await fetch(`/api/equipamentos/alteracoes-campo/${a.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.erro ?? "Não foi possível salvar. Tente de novo.", "erro"); return; }
      toast(ehAviso(a) ? `Aviso conferido: ${a.equipamento.titulo}.` : `${ROTULO_SITUACAO[d.situacao as SituacaoAlteracao] ?? "Feito"}: ${a.rotulo} de ${a.equipamento.titulo}.`);
      router.refresh();
    } catch {
      toast("Sem conexão. Tente de novo.", "erro");
    } finally {
      setOcupado(null);
    }
  }

  async function padronizar(g: GrupoMesmoModelo, t: GrupoMesmoModelo["tipos"][number]) {
    if (!t.tipoId) return;
    const outros = g.total - t.quantidade;
    const ok = await confirmar({
      titulo: "Usar este tipo em todos",
      mensagem: `${outros === 1 ? "O outro equipamento" : `Os outros ${outros} equipamentos`} de ${[g.marca, g.modelo].filter(Boolean).join(" ")} ${outros === 1 ? "passa" : "passam"} a ${t.tipoNome}.`,
      confirmarTexto: "Usar este tipo",
    });
    if (!ok) return;
    setOcupado(g.chave);
    try {
      const r = await fetch("/api/equipamentos/mesmo-modelo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chave: g.chave, tipoEquipamentoId: t.tipoId }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.erro ?? "Não foi possível salvar. Tente de novo.", "erro"); return; }
      toast(`${d.alterados} ${d.alterados === 1 ? "equipamento passou" : "equipamentos passaram"} a ${t.tipoNome}.`);
      router.refresh();
    } catch {
      toast("Sem conexão. Tente de novo.", "erro");
    } finally {
      setOcupado(null);
    }
  }

  // Os filtros do painel (só na aba Alterados em campo): as já conferidas (?ver=todas) e um equipamento (?equipamentoId=, o aviso da ficha)
  const navegar = (m: Record<string, string | null>) => router.replace(url({
    ...("ver" in m && { ver: m.ver }), ...("equipamentoId" in m && { equipamentoId: m.equipamentoId }),
  }), { scroll: false });
  const filtros: FiltroDef[] = aba === "alterados" ? [{
    id: "ver", label: "Já conferidas", params: ["ver"], etiqueta: () => "Com as já conferidas",
    render: () => (
      <label className="inline-flex items-center gap-2 px-3 py-1.5 text-sm text-ink-muted bg-white border border-surface-border rounded-lg cursor-pointer select-none">
        <input type="checkbox" checked={todas} onChange={(e) => navegar({ ver: e.target.checked ? "todas" : null })} className="accent-primary-600" data-ver-todas />
        Mostrar as já conferidas
      </label>
    ),
  }] : [];
  const extras: EtiquetaFiltro[] = aba === "alterados" && equipamentoId
    ? [{ id: "equipamentoId", texto: `Equipamento: ${alteracoes[0]?.equipamento.titulo ?? "um só"}`, remover: () => navegar({ equipamentoId: null }) }] : [];

  const abas = [
    { id: "alterados" as const, label: "Alterados em campo", icone: PencilLine, badge: todas ? pendentes : alteracoes.length },
    { id: "modelos" as const, label: "Mesmo modelo com tipos diferentes", icone: Layers, badge: grupos.length },
  ];

  return (
    <div className="space-y-4" data-conferir-cadastro>
      <CabecalhoLista
        titulo="Conferir cadastro" total={aba === "alterados" ? alteracoes.length : grupos.length}
        ajuda={<span className="inline-flex" data-modo-correcao={modo}><Dica rotulo="Conferir cadastro" lado="direita" texto={aba === "alterados" ? TEXTO_MODO[modo] : AJUDA_MODELOS} /></span>}
        filtros={aba === "alterados" ? <BotaoFiltros tela="equipamentos-conferir" filtros={filtros} navegar={navegar} paramsExtras={["equipamentoId"]} /> : null}
        maisAcoes={podeConfigurar ? <MaisAcoes acoes={[{ id: "app", rotulo: "App do colaborador", icone: Smartphone, href: "/equipes/app-colaborador", dados: { "data-ir-app-colaborador": "" } }]} /> : null}
      />

      <div className="flex gap-1 border-b border-surface-border overflow-x-auto">
        {abas.map((a) => (
          <button key={a.id} type="button" onClick={() => { setAba(a.id); router.replace(url({ aba: a.id === "modelos" ? "modelos" : null }), { scroll: false }); }}
            data-aba-conferir={a.id}
            className={cn("inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium border-b-2 -mb-px whitespace-nowrap transition-colors",
              aba === a.id ? "border-primary-500 text-primary-600" : "border-transparent text-ink-muted hover:text-ink")}>
            <a.icone className="w-4 h-4" /> {a.label}
            {a.badge > 0 && <span className="text-[10px] bg-surface-alt text-ink-muted px-1.5 py-0.5 rounded-full">{a.badge}</span>}
          </button>
        ))}
      </div>

      {aba === "alterados" && (
        <div className="space-y-3">
          <FiltrosAplicados filtros={filtros} navegar={navegar} extras={extras} />

          {alteracoes.length === 0 ? (
            <div className="bg-white rounded-card border border-surface-border">
              {equipamentoId
                ? <SemResultado frase="Nenhuma alteração neste equipamento." onLimpar={() => navegar({ equipamentoId: null })} data-sem-alteracoes />
                : <PrimeiraVez icone={CheckCircle2} frase={todas ? "Nenhum dado alterado em campo." : "Nenhuma alteração de campo a conferir."} data-sem-alteracoes />}
            </div>
          ) : (
            <ul className="space-y-2">
              {visiveis.map((a) => (
                <li key={a.id} className="bg-white rounded-card border border-surface-border p-3 sm:p-4" data-alteracao={a.id} data-situacao={a.situacao}>
                  <div className="flex flex-col lg:flex-row lg:items-center gap-3">
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Link href={`/equipamentos/${a.equipamento.id}`} className="text-sm font-semibold text-ink hover:text-primary-600">{a.equipamento.titulo}</Link>
                        <span className="text-xs text-ink-muted">{[a.equipamento.cliente, a.equipamento.unidade, a.equipamento.local].filter(Boolean).join(" · ")}</span>
                      </div>
                      {ehAvisoDeQrInativo(a) ? <p className="text-sm text-ink" data-aviso-qr-inativo>{textoQrInativo(a.depois)}</p>
                        : ehAvisoDeEtiqueta(a) ? <p className="text-sm text-ink" data-aviso-etiqueta>Sem marca e modelo legíveis no equipamento.</p> : <div className="flex items-center gap-2 flex-wrap text-sm">
                        <span className="text-ink-muted">{a.rotulo}:</span>
                        <span className={cn("break-words", a.antes ? "text-ink-muted line-through" : "text-ink-subtle italic")} data-antes>{a.antes ?? "vazio"}</span>
                        <ArrowRight className="w-3.5 h-3.5 text-ink-subtle shrink-0" />
                        <span className="font-semibold text-ink break-words" data-depois>{a.depois ?? "vazio"}</span>
                      </div>}
                      {a.situacao === "PENDENTE" && !ehAviso(a) && a.atual !== (a.aplicada ? a.depois : a.antes) && (
                        <p className="text-xs text-atencao-texto">No cadastro agora: {a.atual ?? "vazio"}</p>
                      )}
                      <div className="flex items-center gap-2 flex-wrap text-xs text-ink-muted">
                        <SeloOrigem a={a} />
                        <span>{[a.por && `por ${a.por}`, formatarDataHora(a.criadoEm)].filter(Boolean).join(" · ")}</span>
                        {a.os && <LinkSePode href={`/ordens/${a.os.id}`} className="text-primary-600 hover:text-primary-700">{a.os.numero}</LinkSePode>}
                        {a.situacao !== "PENDENTE" && (
                          <span className="font-medium text-ink">
                            {ehAviso(a) ? "Conferido" : ROTULO_SITUACAO[a.situacao as SituacaoAlteracao] ?? a.situacao}
                            {a.decididoPor && ` por ${a.decididoPor}`}{a.decididoEm && ` em ${formatarDataHora(a.decididoEm)}`}
                          </span>
                        )}
                      </div>
                    </div>
                    {podeEditar && a.acoes.length > 0 && (
                      <div className="flex items-center gap-2 shrink-0">
                        {ehAvisoDeEtiqueta(a) && (
                          <Link href={`/equipamentos/${a.equipamento.id}/editar`} data-completar-pelo-aviso
                            className="inline-flex items-center gap-1.5 text-sm font-semibold rounded-lg px-3 py-2 border border-surface-border text-ink hover:border-primary-300 hover:text-primary-600">
                            <PencilLine className="w-4 h-4" /> Editar cadastro
                          </Link>
                        )}
                        {ehAvisoDeQrInativo(a) && a.depois && (
                          <LinkSePode href={`/qrcodes?q=${encodeURIComponent(a.depois)}`} semAcesso={null} data-abrir-etiqueta
                            className="inline-flex items-center gap-1.5 text-sm font-semibold rounded-lg px-3 py-2 border border-surface-border text-ink hover:border-primary-300 hover:text-primary-600">
                            <QrCode className="w-4 h-4" /> Abrir etiqueta
                          </LinkSePode>
                        )}
                        {a.acoes.map((acao) => {
                          const Icone = ICONE_ACAO[acao];
                          const principal = acao === "manter" || acao === "aplicar";
                          return (
                            <button key={acao} type="button" disabled={ocupado === a.id} onClick={() => decidir(a, acao)} data-acao-alteracao={acao}
                              className={cn("inline-flex items-center gap-1.5 text-sm font-semibold rounded-lg px-3 py-2 disabled:opacity-50",
                                principal ? "bg-primary-500 hover:bg-primary-600 text-white" : "border border-surface-border text-ink hover:border-primary-300 hover:text-primary-600")}>
                              {ocupado === a.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Icone className="w-4 h-4" />} {ehAviso(a) ? "Conferido" : ROTULO_ACAO[acao]}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
          {rodape}
        </div>
      )}

      {aba === "modelos" && (
        <div className="space-y-3">
          {grupos.length === 0 ? (
            <div className="bg-white rounded-card border border-surface-border">
              <PrimeiraVez icone={CheckCircle2} frase="Nenhum modelo cadastrado com tipos diferentes." data-sem-grupos />
            </div>
          ) : (
            <ul className="space-y-2">
              {grupos.map((g) => (
                <li key={g.chave} className="bg-white rounded-card border border-surface-border p-3 sm:p-4" data-grupo-modelo={g.chave}>
                  <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
                    <p className="text-sm font-semibold text-ink">{[g.marca, g.modelo].filter(Boolean).join(" ")}</p>
                    <Link href={`/equipamentos?q=${encodeURIComponent(g.modelo)}`} className="text-xs text-primary-600 hover:text-primary-700">{g.total} equipamentos</Link>
                  </div>
                  <ul className="divide-y divide-surface-border">
                    {g.tipos.map((t) => (
                      <li key={t.tipoId ?? "sem"} className="py-2 flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-sm text-ink">{t.tipoNome} <span className="text-ink-muted">· {t.quantidade}</span></span>
                        {podeEditar && t.tipoId && (
                          <button type="button" disabled={ocupado === g.chave} onClick={() => padronizar(g, t)} data-usar-tipo={t.tipoId}
                            className="text-xs font-medium text-primary-600 hover:text-primary-700 disabled:opacity-50 inline-flex items-center gap-1">
                            {ocupado === g.chave ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />} Usar este tipo em todos
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

/** Aviso do técnico: não há valor a manter ou voltar, só conferir */
const ehAviso = (a: AlteracaoNaLista) => ehAvisoDeEtiqueta(a) || ehAvisoDeQrInativo(a);

function SeloOrigem({ a }: { a: AlteracaoNaLista }) {
  if (ehAvisoDeQrInativo(a)) return <span className="rounded-full bg-atencao-claro text-atencao-texto px-2 py-0.5 font-medium">{ROTULO_QR_INATIVO}</span>;
  if (ehAvisoDeEtiqueta(a)) return <span className="rounded-full bg-atencao-claro text-atencao-texto px-2 py-0.5 font-medium">{ROTULO_ETIQUETA_ILEGIVEL}</span>;
  if (a.origem === "SERIE" || a.origem === "ETIQUETA") return <span className="inline-flex items-center gap-1 rounded-full bg-surface-alt px-2 py-0.5 font-medium text-ink"><ScanLine className="w-3 h-3" /> Lido da etiqueta</span>;
  return a.aplicada
    ? <span className="rounded-full bg-primary-50 text-primary-700 px-2 py-0.5 font-medium">Corrigido em campo</span>
    : <span className="rounded-full bg-atencao-claro text-atencao-texto px-2 py-0.5 font-medium">Sugestão</span>;
}
