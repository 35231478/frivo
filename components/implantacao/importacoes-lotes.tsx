"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Undo2 } from "lucide-react";
import { cn, formatarDataHora } from "@/lib/utils";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { toast } from "@/components/ui/avisos";
import { IMPORTACOES, type EntidadeImportacao } from "@/lib/importacao/entidades";
import { CADASTROS_DO_LOTE, COMPLEMENTOS, LOTE_LANCAMENTOS, loteDeContas, resumoContagens, rotuloSituacao, situacaoDoLote, textoTirados } from "@/lib/importacao/lotes-regras";
import type { ItemDesfazer, LoteLista, PreviaDesfazer } from "@/lib/importacao/lotes";
import { PrimeiraVez } from "@/components/ui/sem-dado";

export const nomePlanilha = (e: string) => {
  const p = e === LOTE_LANCAMENTOS ? "receitas e despesas" : COMPLEMENTOS[e]?.planilha ?? IMPORTACOES[e as EntidadeImportacao]?.plural ?? e;
  return p[0].toUpperCase() + p.slice(1);
};
const nomeCadastro = (e: string, n: number) =>
  (COMPLEMENTOS[e] ?? CADASTROS_DO_LOTE[e])?.[n === 1 ? "singular" : "plural"] ?? e;
const DICA_LOTES = "Cada planilha importada vira um lote. Desfazer apaga só o que o lote criou e ainda não foi usado; o que ele só atualizou nunca é desfeito.";
const linhaDe = (i: ItemDesfazer) => (i.linha ? `linha ${i.linha}` : "criado pela importação");
/** O lote cujo desfazer EXCLUI (as receitas: conta lançada não se apaga) em vez de apagar */
const excluiLogico = loteDeContas;

/** A janela que mostra o que sai e o que fica, e o desfazer: a mesma nas listas e no resultado de uma importação */
type LoteAberto = Pick<LoteLista, "id" | "entidade" | "arquivo" | "criadoEm"> & { quem?: string | null };
function useDesfazerLote(onDesfeito?: (terminou: boolean) => void) {
  const roteador = useRouter();
  const [aberto, setAberto] = useState<LoteAberto | null>(null);
  const [previa, setPrevia] = useState<PreviaDesfazer | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [desfazendo, setDesfazendo] = useState(false);
  // Importação grande: o desfazer vai em partes; aqui, quantos faltam enquanto a tela chama de novo
  const [faltam, setFaltam] = useState<number | null>(null);
  const [erro, setErro] = useState("");

  async function abrir(l: LoteAberto) {
    setAberto(l); setPrevia(null); setErro(""); setCarregando(true);
    try {
      const r = await fetch(`/api/importacao/lotes/${l.id}`);
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.erro || "Não foi possível carregar a prévia. Tente de novo.");
      setPrevia(j);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível carregar a prévia. Tente de novo.");
    } finally {
      setCarregando(false);
    }
  }
  function fechar() { if (!desfazendo) { setAberto(null); setPrevia(null); } }

  async function desfazer() {
    if (!aberto) return;
    setDesfazendo(true); setErro(""); setFaltam(null);
    let feitos = 0;
    let terminou = false;
    try {
      let j: { apagados?: number; restantes?: number; ficam?: unknown[]; erro?: string } = {};
      // Cada chamada grava a parte que fez; enquanto faltar, chama de novo (fechar no meio deixa o resto para depois)
      for (;;) {
        const r = await fetch(`/api/importacao/lotes/${aberto.id}/desfazer`, { method: "POST" });
        j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(`${feitos ? `${feitos} já desfeitos. ` : ""}${j.erro || "Não foi possível desfazer. Tente de novo."}`);
        feitos += j.apagados ?? 0;
        if (!j.restantes || !j.apagados) break;
        setFaltam(j.restantes);
      }
      j = { ...j, apagados: feitos };
      const complemento = COMPLEMENTOS[aberto.entidade];
      // Receitas (conta lançada não se apaga): saem como no Excluir da linha
      const logica = excluiLogico(aberto.entidade);
      toast(j.apagados
        ? `${complemento ? textoTirados(aberto.entidade, j.apagados) : `${j.apagados} ${logica ? (j.apagados === 1 ? "registro excluído" : "registros excluídos") : j.apagados === 1 ? "registro apagado" : "registros apagados"}`}${j.ficam?.length ? ` · ${j.ficam.length} ficaram` : ""}`
        : logica ? "Nada foi excluído" : "Nada foi apagado");
      setAberto(null); setPrevia(null); terminou = true;
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível desfazer. Tente de novo.");
    } finally {
      setDesfazendo(false); setFaltam(null);
      if (terminou || feitos) { roteador.refresh(); onDesfeito?.(terminou); }
    }
  }

  const janela = (
    <JanelaDoLote aberto={aberto} previa={previa} carregando={carregando} desfazendo={desfazendo} faltam={faltam} erro={erro} fechar={fechar} desfazer={desfazer} />
  );
  return { abrir, janela };
}

/** Desfazer logo depois de importar, no resultado: a planilha errada se percebe ali */
export function DesfazerImportacao({ lote, onDesfeito }: { lote: LoteAberto; onDesfeito: (terminou: boolean) => void }) {
  const { abrir, janela } = useDesfazerLote(onDesfeito);
  return (
    <>
      <Button type="button" variant="secondary" onClick={() => abrir(lote)} data-acao="desfazer-importacao"><Undo2 className="w-4 h-4" aria-hidden /> Desfazer importação</Button>
      {janela}
    </>
  );
}

/**
 * Importações (lotes) na tela de Implantação: quem, quando, arquivo, planilha e contagens.
 * "Ver / desfazer" abre a prévia — o que será APAGADO (criado pelo lote, sem uso), o que FICA (com o motivo),
 * o que o lote só ATUALIZOU (nunca é desfeito, só listado) — e só então confirma.
 */
export function ImportacoesLotes({ lotes, compacto = false, tabela = false, semDesfazer = false, onDesfeito }: {
  lotes: LoteLista[];
  /** Dentro de uma etapa da Implantação: sem cartão nem explicação (vai na dica), e nada quando não há lote */
  compacto?: boolean;
  /** Os arquivos de uma tela só (Importar receitas e despesas): arquivo, usuário, data e situação em colunas */
  tabela?: boolean;
  /** Quem não configura a empresa vê a lista, sem o desfazer */
  semDesfazer?: boolean;
  /** A lista que não vem da página (Importar dados busca a dela) carrega de novo depois do desfazer */
  onDesfeito?: (terminou: boolean) => void;
}) {
  const { abrir, janela } = useDesfazerLote(onDesfeito);
  if (tabela) return <TabelaDeArquivos lotes={lotes} onVer={semDesfazer ? undefined : abrir}>{janela}</TabelaDeArquivos>;
  if (compacto && lotes.length === 0) return null;
  return (
    <section className={cn(compacto ? "space-y-1" : "card-padded space-y-3")} data-lotes={lotes.length}>
      {compacto ? (
        <h4 className="text-xs font-semibold uppercase tracking-wide text-ink-muted flex items-center gap-1">
          Importações <Dica rotulo="Importações" texto={DICA_LOTES} />
        </h4>
      ) : (
        <div>
          <h2 className="text-sm font-semibold text-ink">Importações</h2>
          <p className="text-xs text-ink-muted">
            Cada planilha importada vira um lote. Desfazer apaga só o que o lote <strong>criou</strong> e ainda não foi usado; o que ele só atualizou nunca é desfeito.
          </p>
        </div>
      )}
      {lotes.length === 0 ? (
        <PrimeiraVez frase="Nenhuma importação feita." data-lotes-vazio />
      ) : (
        <ul className="divide-y divide-surface-border -mx-1">
          {lotes.map((l) => {
            const s = situacaoDoLote(l);
            return (
              <li key={l.id} className="flex flex-col sm:flex-row sm:items-center gap-2 px-1 py-2.5" data-lote={l.id} data-lote-situacao={s}>
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-ink flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="font-semibold">{nomePlanilha(l.entidade)}</span>
                    <span className="text-ink-muted truncate max-w-[16rem]" title={l.arquivo}>{l.arquivo}</span>
                    {rotuloSituacao(l) && (
                      <span className={cn("rounded-full border px-2 py-0.5 text-[11px] font-medium",
                        s === "parcial" ? "border-atencao bg-atencao-claro text-atencao-texto" : "border-surface-border bg-surface-alt text-ink-muted")}>
                        {rotuloSituacao(l)}
                      </span>
                    )}
                  </p>
                  <p className="text-xs text-ink-muted">
                    {formatarDataHora(l.criadoEm)} · {l.quem ?? "usuário removido"} · <span className="tabular-nums">{resumoContagens(l)}</span>
                    {l.desfeitoEm && <> · desfeita {formatarDataHora(l.desfeitoEm)}{l.desfeitoPor ? ` por ${l.desfeitoPor}` : ""} ({COMPLEMENTOS[l.entidade] ? textoTirados(l.entidade, l.apagados) : `${l.apagados} ${l.apagados === 1 ? "apagado" : "apagados"}`})</>}
                  </p>
                </div>
                <Button variant="secondary" size="sm" className="self-start sm:self-auto shrink-0" onClick={() => abrir(l)} data-acao="ver-lote">
                  {s === "ativo" || s === "parcial" ? <><Undo2 className="w-3.5 h-3.5" aria-hidden /> Desfazer…</> : "Ver detalhes"}
                </Button>
              </li>
            );
          })}
        </ul>
      )}

      {janela}
    </section>
  );
}

const COLUNAS_ARQUIVOS = "md:grid-cols-[minmax(0,2fr)_minmax(0,1.2fr)_10rem_minmax(0,1.4fr)_7rem]";
function TabelaDeArquivos({ lotes, onVer, children }: { lotes: LoteLista[]; onVer?: (l: LoteLista) => void; children: ReactNode }) {
  return (
    <section className="rounded-card border border-surface-border bg-white" data-lotes={lotes.length}>
      <h2 className="card-title px-4 py-3 border-b border-surface-border">Arquivos importados</h2>
      {lotes.length === 0 ? <PrimeiraVez compacto frase="Nenhum arquivo importado." data-lotes-vazio /> : (
        <>
          <div className={cn("hidden md:grid gap-4 px-4 py-2 bg-surface-alt text-xs font-medium text-ink-muted", COLUNAS_ARQUIVOS)}><span>Arquivo</span><span>Usuário</span><span>Data</span><span>Situação</span><span className="text-right">Ações</span></div>
          <ul className="divide-y divide-surface-border">
            {lotes.map((l) => {
              const s = situacaoDoLote(l);
              return (
                <li key={l.id} className={cn("grid gap-x-4 gap-y-1 px-4 py-3 text-sm md:items-center", COLUNAS_ARQUIVOS)} data-lote={l.id} data-lote-situacao={s}>
                  <span className="min-w-0"><span className="block text-ink font-medium break-words">{l.arquivo}</span><span className="block text-xs text-ink-muted">{nomePlanilha(l.entidade)}</span></span>
                  <span className="text-ink-muted break-words">{l.quem ?? "usuário removido"}</span>
                  <span className="text-ink-muted tabular-nums">{formatarDataHora(l.criadoEm)}</span>
                  <span><span className={s === "parcial" ? "text-atencao-texto" : "text-ink"}>{l.criados === 0 && !l.atualizados ? "Nada importado" : rotuloSituacao(l) || "Importada"}</span><span className="block text-xs text-ink-muted tabular-nums">{resumoContagens(l)}</span></span>
                  <span className="md:text-right">{onVer && (
                    <Button variant="secondary" size="sm" onClick={() => onVer(l)} data-acao="ver-lote">{s === "ativo" || s === "parcial" ? <><Undo2 className="w-3.5 h-3.5" aria-hidden /> Desfazer</> : "Ver"}</Button>
                  )}</span>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {children}
    </section>
  );
}

/** O que sai, o que fica e o motivo, antes de desfazer */
function JanelaDoLote({ aberto, previa, carregando, desfazendo, faltam, erro, fechar, desfazer }: {
  aberto: LoteAberto | null; previa: PreviaDesfazer | null; carregando: boolean; desfazendo: boolean; faltam: number | null; erro: string; fechar: () => void; desfazer: () => void;
}) {
  return (
      <Modal aberto={!!aberto} onFechar={fechar} titulo={aberto ? `Importação de ${nomePlanilha(aberto.entidade)[0].toLowerCase()}${nomePlanilha(aberto.entidade).slice(1)}` : ""} tamanho="lg">
        {aberto && (
          <div className="space-y-4" data-previa-lote={aberto.id}>
            <p className="text-xs text-ink-muted">{aberto.arquivo} · {formatarDataHora(aberto.criadoEm)}{aberto.quem !== undefined && ` · ${aberto.quem ?? "usuário removido"}`}</p>
            {carregando && <p className="text-sm text-ink-muted">Conferindo o que pode ser apagado…</p>}
            {previa && (
              <>
                {previa.nota && <p className="text-sm text-ink bg-surface-alt/60 border border-surface-border rounded-lg p-3" data-previa-nota>{previa.nota}</p>}
                {previa.bloqueio && <p className="text-sm text-atencao-texto bg-atencao-claro border border-atencao/40 rounded-lg p-3" role="alert" data-previa-bloqueio>{previa.bloqueio}</p>}
                <Grupo titulo={COMPLEMENTOS[aberto.entidade] ? COMPLEMENTOS[aberto.entidade].sai ?? "Sai do equipamento" : excluiLogico(aberto.entidade) ? "Será excluído (o histórico fica)" : "Será apagado"}
                  vazio={excluiLogico(aberto.entidade) ? "Nada para excluir." : "Nada para apagar."} itens={previa.apagar} data="apagar" destaque />
                {previa.ficam.length > 0 && (
                  <Grupo titulo="Fica (com o motivo)" itens={previa.ficam} data="ficam"
                    detalhe={(i) => (i as ItemDesfazer & { motivos: string[] }).motivos.join("; ")} />
                )}
                {previa.atualizados.length > 0 && (
                  <Grupo titulo={COMPLEMENTOS[aberto.entidade]?.atualizados ?? "Só atualizado por esta importação (não é desfeito)"} itens={previa.atualizados} data="atualizados" />
                )}
                {previa.naoExistem.length > 0 && (
                  <Grupo titulo="Já não existe (apagado antes)" itens={previa.naoExistem} data="nao-existem" />
                )}
              </>
            )}
            {faltam !== null && <p className="text-sm text-ink-muted" role="status" data-desfazer-faltam={faltam}>Desfazendo em partes: faltam {faltam}…</p>}
            {erro && <p className="text-sm text-atrasado" role="alert">{erro}</p>}
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
              <Button variant="secondary" onClick={fechar} disabled={desfazendo}>{previa?.apagar.length && !previa.bloqueio ? "Cancelar" : "Fechar"}</Button>
              {previa && !previa.bloqueio && previa.apagar.length > 0 && (
                <Button variant="danger" onClick={desfazer} loading={desfazendo} data-acao="confirmar-desfazer">
                  {COMPLEMENTOS[aberto.entidade]
                    ? `Tirar ${previa.apagar.length} ${nomeCadastro(aberto.entidade, previa.apagar.length)}`
                    : `${excluiLogico(aberto.entidade) ? "Excluir" : "Apagar"} ${previa.apagar.length} ${previa.apagar.length === 1 ? "registro" : "registros"}`}
                </Button>
              )}
            </div>
          </div>
        )}
      </Modal>
  );
}

function Grupo({ titulo, itens, vazio, data, destaque, detalhe }: {
  titulo: string; itens: ItemDesfazer[]; vazio?: string; data: string; destaque?: boolean; detalhe?: (i: ItemDesfazer) => string;
}) {
  const porCadastro = new Map<string, ItemDesfazer[]>();
  for (const i of itens) porCadastro.set(i.entidade, [...(porCadastro.get(i.entidade) ?? []), i]);
  return (
    <div className="space-y-1.5" data-grupo={data} data-n={itens.length}>
      <h4 className={cn("text-xs font-semibold uppercase tracking-wide", destaque && itens.length ? "text-atrasado" : "text-ink-muted")}>
        {titulo} <span className="tabular-nums">({itens.length})</span>
      </h4>
      {itens.length === 0 ? (
        <p className="text-sm text-ink-muted">{vazio}</p>
      ) : (
        <div className="space-y-2">
          {[...porCadastro].map(([ent, xs]) => (
            <div key={ent}>
              <p className="text-xs text-ink-muted">{xs.length} {nomeCadastro(ent, xs.length)}</p>
              <ul className="text-sm border border-surface-border rounded-lg divide-y divide-surface-border max-h-56 overflow-y-auto">
                {xs.map((i) => (
                  <li key={`${i.entidade}:${i.id}`} className="px-3 py-1.5 flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-0.5 sm:gap-3" data-item-lote={i.rotulo}>
                    <span className="text-ink min-w-0 break-words">{i.rotulo}</span>
                    <span className="text-xs text-ink-muted sm:text-right">{detalhe ? detalhe(i) : linhaDe(i)}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
