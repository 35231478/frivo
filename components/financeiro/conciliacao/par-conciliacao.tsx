"use client";

import { memo, useState } from "react";
import { ListPlus, Pencil, Search, Unlink, Zap } from "lucide-react";
import Link from "next/link";
import { focoDaConciliacao } from "@/components/listagem/teclas-da-lista";
import { cn, formatarMoeda } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { StatusPill } from "@/components/ui/status-pill";
import { toast } from "@/components/ui/avisos";
import { ClienteCombobox } from "@/components/ui/cliente-combobox";
import { CampoCadastro } from "@/components/cadastros/campo-cadastro";
import { SeletorCadastro } from "@/components/cadastros/seletor-cadastro";
import { SeletorCategoria } from "@/components/financeiro/seletor-categoria";
import type { ItemCadastro } from "@/lib/cadastros/opcoes";
import { AvisoBoletoConciliar } from "@/components/financeiro/conciliacao/aviso-boleto";
import { AvisoComJuros } from "@/components/financeiro/conciliacao/aviso-com-juros";
import { SEM_PERMISSAO_CONCILIAR, SEM_PERMISSAO_DESPESA_CONCILIACAO, SEM_PERMISSAO_RECEITA_CONCILIACAO } from "@/lib/financeiro/conciliacao-permissao";
import {
  avisoAoConciliar, ehAberto, MSG_BOLETO_AO_CONCILIAR, situacaoDoCandidato, temBoletoEmitido, tipoDaLinha,
  type CandidatoFrivo, type LinhaBanco, type SugestaoLancamento,
} from "@/lib/financeiro/conciliacao";
import { MSG_DEVOLUCAO, type OutroLado } from "@/lib/financeiro/conciliacao-devolucao";
import { EXPLICA_GRAU, faltaNoRascunho, grauDoPar, ROTULO_GRAU, type RascunhoLinha } from "@/lib/financeiro/conciliacao-selecao";

export interface ParTela { linha: LinhaBanco; par: CandidatoFrivo | null }
export interface ContaOpcao { id: string; nome: string; ativo: boolean }

const SEMANA = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const diaSemana = (dia: string) => SEMANA[new Date(`${dia}T12:00:00Z`).getUTCDay()];
const br = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}/${dia.slice(0, 4)}`;
const valorTexto = (v: number) => formatarMoeda(v).replace("R$", "").trim();

export async function enviar(url: string, corpo: unknown): Promise<{ ok: boolean; erro?: string; campos?: Record<string, string> }> {
  try {
    const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
    const d = await r.json().catch(() => ({}));
    return r.ok ? { ok: true } : { ok: false, erro: d.erro ?? "Não foi possível concluir. Tente de novo.", campos: d.campos };
  } catch { return { ok: false, erro: "Sem conexão. Tente de novo." }; }
}

/** O raio do campo que já veio preenchido, como no Conta Azul (o que a dica diz: de onde veio) */
function Raio({ texto, dado, className }: { texto: string; dado?: string; className?: string }) {
  return (
    <span className={cn("pointer-events-auto inline-flex rounded bg-primary-100 p-1 text-primary-700", className)} title={texto} data-sugestao={dado}>
      <Zap className="w-3.5 h-3.5" aria-hidden /><span className="sr-only">{texto}</span>
    </span>
  );
}
const ORIGEM_DESCRICAO = { AUTOMACAO: "Sugerida pela automação", BANCO: "Descrição do banco" } as const;
const ORIGEM_CATEGORIA = { AUTOMACAO: "Sugerida pela automação", HISTORICO: "Sugerida pela última conciliação deste lançamento do banco" } as const;

const DICA_REGRA = "Nas próximas importações, a linha igual a esta entra sozinha.";
const BORDA_GRAU = { ENCONTRAMOS: "border-ok", QUASE_LA: "border-atencao" } as const;
const SELO_GRAU = { ENCONTRAMOS: "bg-ok-claro text-ok-texto", QUASE_LA: "bg-atencao-claro text-atencao-texto" } as const;

export interface ParConciliacaoProps {
  conta: { id: string; nome: string; ativo: boolean };
  linha: LinhaBanco;
  /** O lançamento encontrado que vale na tela (null: ninguém achou ou a pessoa desvinculou) */
  achado: CandidatoFrivo | null;
  hoje: string;
  outras: ContaOpcao[];
  categorias: ItemCadastro[];
  centros: ItemCadastro[];
  sugestao: SugestaoLancamento | null;
  /** O que está preenchido no Novo lançamento ou na Nova transferência (guardado na aba: o lote usa o mesmo) */
  rascunho: RascunhoLinha;
  /** A descrição como veio (para o raio sumir quando a pessoa muda) */
  descricaoInicial: string;
  /** Conciliação PR5: Financeiro › Conciliar extrato (sem ela, Conciliar, Arquivar e Pesquisar ficam travados) */
  podeConc: boolean;
  podeLancar: { entrada: boolean; saida: boolean };
  selecionado: boolean;
  /** A linha que devolveu esta, ou a que esta devolveu (o dinheiro que foi e voltou) */
  outroLado?: OutroLado;
  onRascunho: (id: string, m: Partial<RascunhoLinha>) => void;
  onSelecionar: (id: string) => void;
  onBuscar: (linha: LinhaBanco) => void;
  onDesvincular: (id: string) => void;
  onEditar: (c: CandidatoFrivo) => void;
  onCompletar: (linha: LinhaBanco) => void;
  /** Criar regra: a automação que nasce desta linha */
  onRegra: (linha: LinhaBanco) => void;
  aoMudar: () => void;
  /** Gravado no servidor (conciliado ou arquivado): as linhas não são mais pendentes */
  onResolvida: (...ids: string[]) => void;
}

/**
 * Um par da conciliação, como no Conta Azul: a linha do banco, Conciliar no meio (com o selo "Encontramos" ou "Quase
 * lá" em cima e a borda da mesma cor nos dois cartões) e, à direita, o lançamento encontrado (Editar e Desvincular no
 * rodapé) ou o Novo lançamento / Nova transferência (Completar informações no rodapé: o formulário inteiro).
 */
export const ParConciliacao = memo(function ParConciliacao({
  outroLado,
  conta, linha, achado, hoje, outras, categorias, centros, sugestao, rascunho: r, descricaoInicial, podeConc, podeLancar, selecionado,
  onRascunho, onSelecionar, onBuscar, onDesvincular, onEditar, onCompletar, onRegra, aoMudar, onResolvida,
}: ParConciliacaoProps) {
  const entrada = tipoDaLinha(linha) === "ENTRADA";
  const [erros, setErros] = useState<Record<string, string>>({});
  const [ocupado, setOcupado] = useState<"" | "conciliar" | "arquivar">("");
  const mudar = (m: Partial<RascunhoLinha>) => onRascunho(linha.id, m);

  // Caçada CO-1: criar (Novo lançamento) ou baixar (conta em aberto) pede o poder de lançar daquele lado; sem ele,
  // só o lançamento que já foi baixado e a transferência
  const lanca = entrada ? podeLancar.entrada : podeLancar.saida;
  const semLancar = entrada ? SEM_PERMISSAO_RECEITA_CONCILIACAO : SEM_PERMISSAO_DESPESA_CONCILIACAO;
  const bloqueado = !lanca && (achado ? ehAberto(achado) : r.aba === "novo");
  const pronto = !bloqueado && (!!achado || !Object.keys(faltaNoRascunho(r)).length);

  async function conciliar() {
    if (ocupado || !conta.ativo || !podeConc) return;
    if (!achado) {
      const c = faltaNoRascunho(r);
      setErros(c);
      if (Object.keys(c).length) return;
    }
    const seguir = focoDaConciliacao(linha.id);
    setOcupado("conciliar");
    const base = `/api/financeiro/conciliacao/${encodeURIComponent(linha.id)}`;
    const res = achado ? await enviar(`${base}/conciliar`, { chave: achado.chave })
      : r.aba === "novo" ? await enviar(`${base}/novo-lancamento`, { descricao: r.descricao, categoriaId: r.categoriaId, contraparteId: r.contraparteId || null, centroCustoId: r.centroCustoId || null })
      : await enviar(`${base}/transferencia`, { outraContaId: r.outraContaId, descricao: r.descricao });
    setOcupado("");
    if (!res.ok) { setErros(res.campos ?? {}); toast(res.erro ?? "Não foi possível conciliar. Tente de novo.", "erro"); seguir(false); return; }
    // A conta do par ainda tem boleto valendo: o lembrete vai junto (o aviso do par some com a linha)
    const boleto = !!achado && temBoletoEmitido(achado);
    toast(boleto ? `Lançamento conciliado. ${MSG_BOLETO_AO_CONCILIAR.depois}` : "Lançamento conciliado.", boleto ? "info" : "sucesso");
    seguir(true);
    onResolvida(linha.id);
  }

  async function arquivar(outroId?: string) {
    if (ocupado || !podeConc) return;
    setOcupado("arquivar");
    const res = await enviar("/api/financeiro/conciliacao/itens", { acao: "arquivar", ids: outroId ? [linha.id, outroId] : [linha.id] });
    setOcupado("");
    if (!res.ok) { toast(res.erro ?? "Não foi possível arquivar. Tente de novo.", "erro"); return; }
    toast(outroId ? MSG_DEVOLUCAO.feito : "Lançamento do banco arquivado.");
    onResolvida(...(outroId ? [linha.id, outroId] : [linha.id]));
  }

  const grau = achado ? grauDoPar(linha, achado) : null;
  const borda = grau ? BORDA_GRAU[grau] : "border-surface-border";
  const situ = achado ? situacaoDoCandidato(achado, hoje) : null;
  const avisoBaixa = achado ? avisoAoConciliar(linha, achado) : null;
  const campo = "w-full h-10 px-3 rounded-lg border border-surface-border bg-white text-sm text-ink focus:outline-none focus:ring-2 focus:ring-primary-500";
  const erro = (k: string) => erros[k] && <span className="block mt-1 text-xs text-atrasado">{erros[k]}</span>;
  const descSugerida = r.aba === "novo" && !!r.descricao && r.descricao === descricaoInicial;
  const catSugerida = !!sugestao?.categoriaId && r.categoriaId === sugestao.categoriaId;
  const podeEditar = !!achado?.lancamentoId && lanca;

  return (
    <div className="grid grid-cols-1 gap-3 lg:gap-4 lg:grid-cols-[minmax(0,1fr)_7.5rem_minmax(0,1.25fr)] lg:items-stretch" data-par={linha.id} data-grau={grau ?? undefined}>
      {/* Linha do banco */}
      <div className={cn("rounded-card border bg-white flex flex-col", borda)} data-linha-banco>
        <div className="flex items-baseline justify-between gap-3 border-b border-surface-linha px-4 py-3 lg:py-2.5">
          <span className="text-sm inline-flex items-baseline gap-2">
            <input type="checkbox" checked={selecionado} onChange={() => onSelecionar(linha.id)} aria-label={`Selecionar ${linha.descricao}`} data-selecionar={linha.id} className="self-center" />
            <span><b className="tabular-nums">{br(linha.dia)}</b> <span className="text-ink-muted">{diaSemana(linha.dia)}</span></span>
          </span>
          <b className={cn("text-lg tabular-nums", entrada ? "text-ok-texto" : "text-atrasado")} data-valor-banco>{valorTexto(linha.valor)}</b>
        </div>
        <div className="p-4 max-lg:py-3 space-y-1.5 flex-1">
          <p className="text-sm text-ink break-words">{linha.descricao}</p>
          {linha.documento && <p className="text-xs text-ink-muted">Documento {linha.documento}</p>}
          {outroLado && (
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-atencao-texto" data-devolucao={outroLado.id}>
              {outroLado.volta ? MSG_DEVOLUCAO.devolvido(br(outroLado.dia)) : MSG_DEVOLUCAO.devolucao(br(outroLado.dia))}
              <button type="button" onClick={() => arquivar(outroLado.id)} disabled={!!ocupado || !podeConc} title={podeConc ? MSG_DEVOLUCAO.dica : SEM_PERMISSAO_CONCILIAR}
                className="font-semibold text-primary-600 hover:underline disabled:opacity-50 disabled:no-underline" data-arquivar-dois>{MSG_DEVOLUCAO.botao}</button>
            </p>
          )}
        </div>
        <div className="flex items-center justify-between gap-2 border-t border-surface-border px-4 py-2.5 max-lg:py-1.5">
          <span className="rounded bg-surface-alt px-2 py-0.5 text-xs text-ink-muted">Arquivo OFX</span>
          <Button variant="outline" size="sm" onClick={() => arquivar()} loading={ocupado === "arquivar"} disabled={!!ocupado || !podeConc} title={podeConc ? undefined : SEM_PERMISSAO_CONCILIAR} data-arquivar>Arquivar</Button>
        </div>
      </div>

      {/* Conciliar, no meio (no celular, embaixo do par), com o grau da sugestão em cima */}
      <div className="order-last lg:order-none flex flex-col items-center justify-center gap-2">
        {grau && <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold", SELO_GRAU[grau])} title={EXPLICA_GRAU[grau]} data-selo-grau={grau}>{ROTULO_GRAU[grau]}</span>}
        <Button onClick={conciliar} loading={ocupado === "conciliar"} disabled={!!ocupado || !pronto || !conta.ativo || !podeConc} title={!podeConc ? SEM_PERMISSAO_CONCILIAR : bloqueado ? semLancar : undefined} className="w-full lg:w-auto" data-conciliar data-parada-lista>Conciliar</Button>
      </div>

      {/* Lançamento do Frivo */}
      <div className={cn("rounded-card border bg-white flex flex-col", borda)} data-lado-frivo={achado ? "encontrado" : r.aba}>
        {achado ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-surface-linha px-4 py-3 lg:py-2.5">
              <span className="text-sm font-semibold text-ink">Lançamento encontrado</span>
              <button type="button" onClick={() => onBuscar(linha)} disabled={!podeConc} className="inline-flex items-center gap-1 text-sm font-medium text-primary-600 hover:underline disabled:opacity-50 disabled:no-underline" data-buscar-outro><Search className="w-3.5 h-3.5" aria-hidden />Pesquisar outro</button>
            </div>
            <div className="px-4 py-3 space-y-3 lg:space-y-2 flex-1" data-encontrado={achado.chave}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-ink break-words">
                    {achado.href ? <Link href={achado.href} className="hover:underline">{achado.descricao}</Link> : achado.descricao}
                  </p>
                  <p className="text-xs text-ink-muted tabular-nums">{[br(achado.compra ?? achado.dia), achado.contaNome ?? (achado.origem === "TRANSFERENCIA" ? null : conta.nome)].filter(Boolean).join(" · ")}</p>
                </div>
                <div className="text-right shrink-0 space-y-1">
                  <p className="text-sm font-semibold tabular-nums">{valorTexto(achado.valor)}</p>
                  {situ && <StatusPill tom={situ.tom === "ok" ? "ok" : situ.tom === "atrasado" ? "atrasado" : situ.tom === "aberto" ? "atencao" : "previsto"} tamanho="sm">{situ.texto}</StatusPill>}
                </div>
              </div>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm" data-dados-encontrado>
                {achado.origem === "TRANSFERENCIA"
                  ? <Dado rotulo={entrada ? "Conta de origem" : "Conta de destino"} valor={achado.nome} />
                  : !achado.folha && <>
                    <Dado rotulo={entrada ? "Cliente" : "Fornecedor"} valor={achado.nome} />
                    <Dado rotulo="Categoria" valor={achado.categoria} />
                    <Dado rotulo="Juros e multa" valor={valorTexto(achado.jurosMulta ?? 0)} />
                    <Dado rotulo="Desconto" valor={valorTexto(achado.desconto ?? 0)} />
                  </>}
              </dl>
              {avisoBaixa && <p className="text-xs text-ink-muted" data-aviso-baixa>{avisoBaixa}</p>}
              {bloqueado && <p className="text-xs text-atencao-texto" data-sem-lancar>{semLancar}</p>}
              {temBoletoEmitido(achado) && <AvisoBoletoConciliar contaReceberId={achado.boletoEmitidoContaId!} aoMudar={aoMudar} />}
            </div>
            <div className="flex items-center justify-end gap-2 border-t border-surface-border px-4 py-2.5 max-lg:py-1.5" data-rodape-encontrado>
              {achado.lancamentoId && <Button variant="outline" size="sm" onClick={() => onEditar(achado)} disabled={!podeEditar} title={podeEditar ? undefined : semLancar} data-editar-encontrado><Pencil className="w-3.5 h-3.5" />Editar</Button>}
              <Button variant="outline" size="sm" onClick={() => onDesvincular(linha.id)} data-desvincular><Unlink className="w-3.5 h-3.5" />Desvincular</Button>
            </div>
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-3">
              <div className="inline-flex rounded-lg border border-surface-border p-0.5" role="tablist" aria-label="Tipo do lançamento">
                {([["novo", "Novo lançamento"], ["transferencia", "Nova transferência"]] as const).map(([k, rot]) => (
                  <button key={k} type="button" role="tab" aria-selected={r.aba === k} onClick={() => { mudar({ aba: k }); setErros({}); }} data-aba-frivo={k}
                    className={cn("rounded-md px-3 py-1 text-xs font-semibold", r.aba === k ? "bg-primary-600 text-white" : "text-ink hover:bg-surface-alt")}>{rot}</button>
                ))}
              </div>
              <button type="button" onClick={() => onBuscar(linha)} disabled={!podeConc} className="inline-flex items-center gap-1 text-sm font-medium text-primary-600 hover:underline disabled:opacity-50 disabled:no-underline" data-buscar-lancamento><Search className="w-3.5 h-3.5" aria-hidden />Pesquisar lançamento</button>
            </div>
            <AvisoComJuros linha={linha} travado={!podeConc || !lanca || !conta.ativo} motivo={!podeConc ? SEM_PERMISSAO_CONCILIAR : lanca ? undefined : semLancar} />
            <div className="px-4 py-3 flex-1">
              {r.aba === "novo" && bloqueado ? (
                <p className="rounded-lg bg-atencao-claro border border-atencao/20 px-3 py-2 text-sm text-atencao-texto" data-sem-lancar>{semLancar}</p>
              ) : r.aba === "novo" ? (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className="block text-sm font-medium text-ink mb-1">Descrição <span className="text-atrasado">*</span></span>
                    <span className="relative block">
                      <input value={r.descricao} onChange={(e) => mudar({ descricao: e.target.value })} maxLength={300} className={cn(campo, descSugerida && "border-primary-500 pr-10")} data-campo-conc="descricao" />
                      {descSugerida && <Raio texto={ORIGEM_DESCRICAO[sugestao?.descricao ? "AUTOMACAO" : "BANCO"]} className="absolute top-1/2 -translate-y-1/2 right-2" />}
                    </span>
                    {erro("descricao")}
                  </label>
                  <div data-falta-no-par>
                    <span className="block text-sm font-medium text-ink mb-1">Categoria <span className="text-atrasado">*</span></span>
                    {/* O raio vai dentro do campo, junto do Limpar e da seta: por cima dele, sobrava um vão */}
                    <span className={cn("block", catSugerida && "[&_[data-busca-select]]:border-primary-500")}>
                      <SeletorCategoria tipo={entrada ? "RECEITA" : "DESPESA"} valor={r.categoriaId} onChange={(v) => mudar({ categoriaId: v })} itens={categorias} placeholder="Selecione…" nome="categoriaId"
                        selo={catSugerida ? <Raio texto={ORIGEM_CATEGORIA[sugestao!.origem]} dado={sugestao!.origem} /> : undefined} />
                    </span>
                    {erro("categoriaId")}
                  </div>
                  <div>
                    <span className="block text-sm font-medium text-ink mb-1">{entrada ? "Cliente" : "Fornecedor"}</span>
                    {entrada
                      ? <ClienteCombobox value={r.contraparteId} onChange={(v) => mudar({ contraparteId: v })} error={!!erros.clienteId} />
                      : <CampoCadastro papel="fornecedor" value={r.contraparteId} onChange={(v) => mudar({ contraparteId: v })} placeholder="Opcional" nome="fornecedorId" />}
                    {erro(entrada ? "clienteId" : "fornecedorId")}
                  </div>
                  <div>
                    <span className="block text-sm font-medium text-ink mb-1">Centro de custo</span>
                    <SeletorCadastro entidade="centros-custo" valor={r.centroCustoId} itens={centros} vazio="Opcional" onChange={(v) => mudar({ centroCustoId: v })} nome="centroCustoId" />
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block" data-falta-no-par>
                    <span className="block text-sm font-medium text-ink mb-1">{entrada ? "Conta de origem" : "Conta de destino"} <span className="text-atrasado">*</span></span>
                    <select value={r.outraContaId} onChange={(e) => mudar({ outraContaId: e.target.value })} className={campo} data-campo-conc="outraContaId">
                      <option value="">Selecione…</option>
                      {outras.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                    </select>
                    {erro("outraContaId")}
                    {!outras.length && <span className="block mt-1 text-xs text-ink-muted">Cadastre outra conta financeira para transferir.</span>}
                  </label>
                  <label className="block">
                    <span className="block text-sm font-medium text-ink mb-1">Descrição</span>
                    <input value={r.descricao} onChange={(e) => mudar({ descricao: e.target.value })} maxLength={300} className={campo} />
                  </label>
                  <p className="sm:col-span-2 text-xs text-ink-muted">
                    {entrada ? `Entrou em ${conta.nome}` : `Saiu de ${conta.nome}`} em {br(linha.dia)}, {formatarMoeda(Math.abs(linha.valor))}. Na outra conta, o lançamento do banco dela acha esta transferência.
                  </p>
                </div>
              )}
            </div>
            {r.aba === "novo" && !bloqueado && (
              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-surface-border px-4 py-2.5 max-lg:py-1.5">
                <Button variant="outline" size="sm" onClick={() => onRegra(linha)} disabled={!podeConc || !conta.ativo} title={podeConc ? DICA_REGRA : SEM_PERMISSAO_CONCILIAR} data-criar-regra><ListPlus className="w-3.5 h-3.5" />Criar regra</Button>
                <Button variant="outline" size="sm" onClick={() => onCompletar(linha)} disabled={!podeConc || !conta.ativo} title={podeConc ? undefined : SEM_PERMISSAO_CONCILIAR} data-completar>Completar informações</Button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
});

function Dado({ rotulo, valor }: { rotulo: string; valor: string | null | undefined }) {
  return <div className="min-w-0"><dt className="text-xs text-ink-muted">{rotulo}</dt><dd className="text-ink break-words">{valor || "—"}</dd></div>;
}
