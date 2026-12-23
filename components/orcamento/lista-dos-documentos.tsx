"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertCircle, Car, Check, ListChecks, Loader2, Plus, RotateCcw, X } from "lucide-react";
import { CadastroRapidoModal, usePodeCriar } from "@/components/ui/select-cadastro-rapido";
import { PRODUTO, SERVICO } from "@/components/cadastro-rapido/definicoes";
import { confirmar } from "@/components/ui/avisos";
import { cn } from "@/lib/utils";
import type { ItemDaTela } from "@/lib/ia/orcamento/itens";
import { ROTULO_FALTA, ROTULO_FONTE, type ConfigPreco } from "@/lib/ia/orcamento/preco";
import { hrefSecaoConfig } from "@/lib/navegacao/configuracoes";
import { ErroAoCarregar } from "@/components/ui/sem-dado";

/**
 * FRIVO IA, FASE 3 (Entrega B): a lista de materiais e serviços lida dos documentos do orçamento, no painel
 * "Elaborar com a IA". Cada linha com a quantidade, a origem (documento e página, ou linha da planilha) e o item do
 * cadastro escolhido; a pessoa troca entre os parecidos, deixa fora do cadastro, cadastra o que falta ou descarta.
 * "Levar ao orçamento" abre o editor com as linhas; nada muda no orçamento até a pessoa salvar lá.
 *
 * Entrega C: para quem pode ver custo de compra, cada linha mostra o custo (e de onde saiu) e o preço pelo custo; sem
 * custo, o preço fica em branco e marcado. O serviço recebe as horas (do documento ou preenchidas aqui) e a lista
 * ganha a linha do deslocamento (km e visitas).
 */

/** O resumo do preço pelo custo (vem só para quem pode ver custo de compra) */
interface ResumoPreco { config: ConfigPreco; custoHora: number | null; pessoas: number }

const FORA = "";

async function lerJson(r: Response) {
  const d = await r.json().catch(() => null);
  if (!r.ok) throw new Error(typeof d?.erro === "string" ? d.erro : "Não foi possível concluir agora. Tente de novo.");
  return d;
}

export function ListaDosDocumentos({ orcamentoId, podeEditar, podeLevar, disponivel, temDocumento, avisoLevar }: {
  orcamentoId: string;
  /** Monta, ajusta e descarta (Orçamentos › Editar, e o orçamento não está cancelado) */
  podeEditar: boolean;
  /** Leva ao editor (o orçamento está em rascunho) */
  podeLevar: boolean;
  /** A leitura está disponível agora (há a chave no servidor) */
  disponivel: boolean;
  /** Há ao menos um documento pronto */
  temDocumento: boolean;
  /** Por que não leva (ex.: orçamento enviado) */
  avisoLevar?: string;
}) {
  const [itens, setItens] = useState<ItemDaTela[] | null>(null);
  const [resumo, setResumo] = useState<ResumoPreco | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [montando, setMontando] = useState(false);
  const [cortada, setCortada] = useState(false);
  const [mexendo, setMexendo] = useState<string | null>(null);
  const [cadastrando, setCadastrando] = useState<ItemDaTela | null>(null);
  const podeCadastrar = usePodeCriar(PRODUTO.permissao);

  const carregar = useCallback(async () => {
    setErro(null);
    try {
      const d = await lerJson(await fetch(`/api/orcamentos/${orcamentoId}/ia/itens`));
      setItens(d.itens ?? []);
      setResumo(d.preco ?? null);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível abrir a lista. Tente de novo.");
    }
  }, [orcamentoId]);
  useEffect(() => { carregar(); }, [carregar]);

  async function montar() {
    const sugeridas = (itens ?? []).filter((i) => i.situacao !== "LEVADO").length;
    if (sugeridas > 0 && !(await confirmar({ mensagem: "Montar de novo troca as linhas que ainda não foram levadas ao orçamento.", confirmarTexto: "Montar de novo" }))) return;
    setMontando(true); setErro(null); setCortada(false);
    try {
      const d = await lerJson(await fetch(`/api/orcamentos/${orcamentoId}/ia/itens`, { method: "POST" }));
      setItens(d.itens ?? []);
      setResumo(d.preco ?? null);
      setCortada(!!d.cortada);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível montar a lista. Tente de novo.");
    } finally {
      setMontando(false);
    }
  }

  async function ajustar(item: ItemDaTela, corpo: Record<string, unknown>) {
    setMexendo(item.id); setErro(null);
    try {
      const d = await lerJson(await fetch(`/api/orcamentos/${orcamentoId}/ia/itens/${item.id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo),
      }));
      setItens((prev) => (prev ?? []).map((i) => (i.id === item.id ? d.item : i)));
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível salvar a linha. Tente de novo.");
    } finally {
      setMexendo(null);
    }
  }

  async function adicionarDeslocamento() {
    setMexendo("deslocamento"); setErro(null);
    try {
      const d = await lerJson(await fetch(`/api/orcamentos/${orcamentoId}/ia/itens/deslocamento`, { method: "POST" }));
      setItens((prev) => [...(prev ?? []).filter((i) => i.id !== d.item.id), d.item]);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível criar a linha. Tente de novo.");
    } finally {
      setMexendo(null);
    }
  }

  const lista = itens ?? [];
  const ativas = lista.filter((i) => i.situacao === "SUGERIDO");
  const descartadas = lista.filter((i) => i.situacao === "DESCARTADO");
  const levadas = lista.filter((i) => i.situacao === "LEVADO");
  const semCadastro = ativas.filter((i) => !i.cadastro && i.tipo !== "DESLOCAMENTO").length;
  const semPreco = resumo ? ativas.filter((i) => i.preco && i.preco.preco == null).length : 0;
  const temDeslocamento = ativas.some((i) => i.tipo === "DESLOCAMENTO");
  const grupos = [
    { tipo: "MATERIAL", titulo: "Materiais", linhas: ativas.filter((i) => i.tipo === "MATERIAL") },
    { tipo: "SERVICO", titulo: "Serviços", linhas: ativas.filter((i) => i.tipo === "SERVICO") },
    { tipo: "DESLOCAMENTO", titulo: "Deslocamento", linhas: ativas.filter((i) => i.tipo === "DESLOCAMENTO") },
  ].filter((g) => g.linhas.length);
  const def = cadastrando?.tipo === "SERVICO" ? SERVICO : PRODUTO;

  return (
    <div className="space-y-4" data-lista-dos-documentos>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-ink-muted">
          {lista.length ? `${ativas.length} ${ativas.length === 1 ? "linha" : "linhas"} para conferir` : "Quantidades com a página de onde saíram."}
        </p>
        {podeEditar && (
          <button type="button" onClick={montar} disabled={montando || !disponivel || !temDocumento}
            title={!temDocumento ? "Envie um documento primeiro" : undefined}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-sm font-semibold border border-surface-border text-ink hover:bg-surface-alt disabled:opacity-60"
            data-montar-lista>
            {montando ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <ListChecks className="w-4 h-4 text-primary-600" aria-hidden />}
            {lista.length ? "Montar de novo" : "Montar a lista"}
          </button>
        )}
      </div>

      {montando && (
        <p className="flex items-center gap-2 text-sm text-ink-muted" role="status" data-montando-lista>
          <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Lendo os documentos. Projeto grande leva alguns minutos.
        </p>
      )}
      {erro && itens === null && <ErroAoCarregar compacto oque="a lista" motivo={erro} onTentar={() => void carregar()} />}
      {erro && itens !== null && (
        <p className="flex items-start gap-1.5 text-sm text-atrasado" role="alert" data-erro-lista>
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden /> {erro}
        </p>
      )}
      {cortada && (
        <p className="text-sm text-atencao-texto" role="status" data-lista-cortada>
          A lista parou antes do fim dos documentos. Confira o que falta.
        </p>
      )}
      {resumo && lista.length > 0 && (
        <p className="text-xs text-ink-muted" data-resumo-preco>
          Preço pelo custo: margem {pct(resumo.config.margemPct)}, impostos {pct(resumo.config.impostosPct)}
          {resumo.custoHora != null ? `, hora da equipe ${brl(resumo.custoHora)}` : ""}.{" "}
          <a href={hrefSecaoConfig("orcamento")} className="font-semibold text-primary-700 hover:underline" data-ajustar-preco>Ajustar</a>
        </p>
      )}
      {itens === null && !erro && <p className="text-sm text-ink-muted flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Abrindo</p>}

      {grupos.map((g) => (
        <section key={g.tipo} className="space-y-2" data-grupo-lista={g.tipo}>
          <h4 className="text-xs font-semibold text-ink-muted uppercase tracking-wide">{g.titulo} ({g.linhas.length})</h4>
          <ul className="space-y-2">
            {g.linhas.map((i) => (
              <li key={i.id} className="rounded-lg border border-surface-border p-3 space-y-1.5" data-linha-lista={i.id}>
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-ink break-words">{i.descricao}</p>
                    <p className="text-xs text-ink-muted break-words">
                      {i.tipo === "DESLOCAMENTO" ? "Km × custo por km e visitas × custo por visita"
                        : <>{i.quantidade != null ? `${fmtQtd(i.quantidade)}${i.unidade ? ` ${i.unidade}` : ""}` : "Sem quantidade no documento"}{" · "}{i.origem}</>}
                    </p>
                  </div>
                  {podeEditar && (
                    <button type="button" onClick={() => ajustar(i, { situacao: "DESCARTADO" })} disabled={mexendo === i.id}
                      className="p-1 rounded text-ink-muted hover:text-atrasado hover:bg-atrasado-claro disabled:opacity-60" aria-label={`Descartar ${i.descricao}`} data-descartar-linha>
                      <X className="w-4 h-4" aria-hidden />
                    </button>
                  )}
                </div>
                {i.tipo === "DESLOCAMENTO" ? (
                  <div className="flex flex-wrap items-center gap-3" data-campos-deslocamento>
                    <CampoNumero rotulo="Km" valor={i.km} desabilitado={!podeEditar || mexendo === i.id} dados="km"
                      onSalvar={(v) => ajustar(i, { km: v })} />
                    <CampoNumero rotulo="Visitas" valor={i.quantidade} desabilitado={!podeEditar || mexendo === i.id} dados="visitas" inteiro
                      onSalvar={(v) => v != null && ajustar(i, { quantidade: v })} />
                  </div>
                ) : (
                <div className="flex flex-wrap items-center gap-2">
                  {podeEditar && (i.candidatos.length > 0 || i.cadastro) ? (
                    <select value={i.cadastro?.id ?? FORA} disabled={mexendo === i.id} aria-label={`Item do cadastro para ${i.descricao}`}
                      onChange={(e) => ajustar(i, { cadastroId: e.target.value || null })} data-cadastro-linha
                      className={cn("min-w-0 flex-1 h-8 rounded-md border px-2 text-sm bg-white", i.cadastro ? "border-surface-border text-ink" : "border-atencao text-atencao-texto")}>
                      {[...(i.cadastro && !i.candidatos.some((c) => c.id === i.cadastro!.id) ? [{ id: i.cadastro.id, nome: i.cadastro.nome }] : []), ...i.candidatos].map((c) => (
                        <option key={c.id} value={c.id}>{c.nome}</option>
                      ))}
                      <option value={FORA}>Fora do cadastro</option>
                    </select>
                  ) : (
                    <span className={cn("text-xs", i.cadastro ? "text-ink" : "pill-atencao")} data-cadastro-linha-texto>
                      {i.cadastro ? `No cadastro: ${i.cadastro.nome}` : "Fora do cadastro"}
                    </span>
                  )}
                  {podeEditar && podeCadastrar && !i.cadastro && (
                    <button type="button" onClick={() => setCadastrando(i)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-primary-700 hover:underline" data-cadastrar-linha>
                      <Plus className="w-3.5 h-3.5" aria-hidden /> Cadastrar
                    </button>
                  )}
                </div>
                )}
                {resumo && i.tipo === "SERVICO" && (
                  <CampoNumero rotulo="Horas" valor={i.horas} desabilitado={!podeEditar || mexendo === i.id} dados="horas"
                    onSalvar={(v) => ajustar(i, { horas: v })} />
                )}
                {i.preco && <PrecoDaLinhaTela preco={i.preco} unidade={i.tipo === "DESLOCAMENTO" ? "visita" : i.unidade} />}
              </li>
            ))}
          </ul>
        </section>
      ))}

      {levadas.length > 0 && (
        <p className="flex items-center gap-1.5 text-sm text-ink-muted" data-levadas-lista>
          <Check className="w-4 h-4 text-ok-texto" aria-hidden /> {levadas.length === 1 ? "1 linha já está no orçamento." : `${levadas.length} linhas já estão no orçamento.`}
        </p>
      )}
      {descartadas.length > 0 && (
        <details className="text-sm" data-descartadas-lista>
          <summary className="cursor-pointer text-ink-muted">{descartadas.length === 1 ? "1 descartada" : `${descartadas.length} descartadas`}</summary>
          <ul className="mt-2 space-y-1">
            {descartadas.map((i) => (
              <li key={i.id} className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-ink-muted line-through" title={i.descricao}>{i.descricao}</span>
                {podeEditar && (
                  <button type="button" onClick={() => ajustar(i, { situacao: "SUGERIDO" })} disabled={mexendo === i.id}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-primary-700 hover:underline" data-voltar-linha>
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden /> Voltar
                  </button>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}

      {resumo && podeEditar && lista.length > 0 && !temDeslocamento && (
        <button type="button" onClick={adicionarDeslocamento} disabled={mexendo === "deslocamento"} data-adicionar-deslocamento
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary-700 hover:underline disabled:opacity-60">
          <Car className="w-4 h-4" aria-hidden /> Adicionar deslocamento
        </button>
      )}

      {ativas.length > 0 && (
        <div className="border-t border-surface-border pt-3 space-y-1.5">
          {podeLevar && podeEditar ? (
            <a href={`/orcamentos/${orcamentoId}/editar?documentos=1`} data-levar-ao-orcamento
              className="w-full inline-flex items-center justify-center gap-1.5 h-10 rounded-lg text-sm font-semibold bg-primary-600 text-white hover:bg-primary-700">
              Levar ao orçamento ({ativas.length})
            </a>
          ) : avisoLevar ? <p className="text-sm text-ink-muted" data-aviso-levar>{avisoLevar}</p> : null}
          <p className="text-xs text-ink-muted">
            {resumo
              ? semPreco > 0 ? `${semPreco === 1 ? "1 linha sem custo entra" : `${semPreco} linhas sem custo entram`} sem o preço pelo custo. ` : ""
              : semCadastro > 0 ? `${semCadastro === 1 ? "1 linha fora do cadastro entra" : `${semCadastro} linhas fora do cadastro entram`} sem preço. ` : ""}
            Nada muda no orçamento até salvar.
          </p>
        </div>
      )}

      {cadastrando && (
        <CadastroRapidoModal
          aberto
          onFechar={() => setCadastrando(null)}
          titulo={`Novo ${def.entidade.singular}`}
          contexto="no catálogo"
          campos={def.campos}
          linkCadastroCompleto={def.link}
          valoresIniciais={{ nome: cadastrando.descricao.slice(0, 120), ...(cadastrando.unidade ? { unidade: cadastrando.unidade } : {}) }}
          rotuloSalvar="Salvar e usar nesta linha"
          criar={async (v) => {
            const novo = await def.criar(v);
            await ajustar(cadastrando, { cadastroId: novo.id });
            return { value: novo.id, label: novo.nome };
          }}
          onCriado={() => setCadastrando(null)}
        />
      )}
    </div>
  );
}

function fmtQtd(q: number) {
  return q.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
}

/** "1.234,5" → "1234.5"; "1.5" (teclado com ponto) → "1.5" */
const numeroDigitado = (s: string) => {
  const t = s.trim();
  return t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t;
};
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const pct = (n: number) => `${n.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;

/** O custo (e de onde saiu) e o preço pelo custo; sem custo, o preço em branco e o que falta */
function PrecoDaLinhaTela({ preco, unidade }: { preco: NonNullable<ItemDaTela["preco"]>; unidade: string | null }) {
  const por = unidade ? `/${unidade}` : "";
  if (preco.custoUnit == null || preco.preco == null) {
    return (
      <p className="flex flex-wrap items-center gap-1.5 text-xs" data-preco-linha="sem-custo">
        <span className="pill-atencao">Sem custo, preço em branco</span>
        {preco.falta && preco.falta !== "FORA_DO_CADASTRO" && <span className="text-ink-muted">{ROTULO_FALTA[preco.falta]}</span>}
      </p>
    );
  }
  return (
    <p className="text-xs text-ink-muted" data-preco-linha="com-custo">
      Custo {brl(preco.custoUnit)}{por}{preco.fonte ? ` · ${ROTULO_FONTE[preco.fonte]}` : ""}
      {" · "}<span className="font-semibold text-ink">Preço {brl(preco.preco)}{por}</span>
    </p>
  );
}

/** Um número curto da linha (horas, km, visitas): salva ao sair do campo ou no Enter; vazio limpa */
function CampoNumero({ rotulo, valor, desabilitado, dados, inteiro, onSalvar }: {
  rotulo: string; valor: number | null; desabilitado: boolean; dados: string; inteiro?: boolean; onSalvar: (v: number | null) => void;
}) {
  const inicial = valor == null ? "" : valor.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
  const [texto, setTexto] = useState(inicial);
  useEffect(() => { setTexto(inicial); }, [inicial]);
  function salvar() {
    const t = numeroDigitado(texto);
    const n = t ? Number(t) : null;
    if (n != null && (!Number.isFinite(n) || n <= 0)) { setTexto(inicial); return; }
    const v = n == null ? null : inteiro ? Math.max(1, Math.round(n)) : Math.round(n * 100) / 100;
    if (v === valor) return;
    onSalvar(v);
  }
  return (
    <label className="inline-flex items-center gap-1.5 text-xs text-ink-muted">
      {rotulo}
      <input inputMode="decimal" value={texto} disabled={desabilitado} placeholder="—" data-campo-linha={dados}
        onChange={(e) => setTexto(e.target.value)} onBlur={salvar}
        onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
        className="w-20 h-8 rounded-md border border-surface-border px-2 text-sm text-ink bg-white disabled:opacity-60" />
    </label>
  );
}
