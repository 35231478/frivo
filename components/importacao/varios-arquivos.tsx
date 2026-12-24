"use client";

import { useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Clock, Loader2, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { Drawer } from "@/components/ui/drawer";
import { Modal } from "@/components/ui/modal";
import { AssistenteImportacao } from "@/components/importacao/importar-planilha";
import { Assistente as AssistenteLancamentos } from "@/components/importacao/importar-lancamentos";
import { ENTIDADE_LANCAMENTOS } from "@/lib/importacao/lancamentos";
import { DEPENDE, nomeDoAssunto, posicao, type Assunto } from "@/lib/importacao/reconhecer";
import { plural } from "@/lib/texto/plural";
import { cn } from "@/lib/utils";

/** espera: ainda não foi a vez · pronta: conferida, sem erro · olhar: só segue com a pessoa · feita: gravada */
type Estado = "lendo" | "espera" | "conferindo" | "pronta" | "olhar" | "gravando" | "feita" | "recusada";
interface Resumo { criar: number; atualizar: number; erros: number; avisos?: number; fora?: number }
interface Item { id: number; arquivo: File; assunto: Assunto | null; linhas: number; estado: Estado; texto?: string; resumo?: Resumo }

export const MAX_ARQUIVOS = 20;
const MAIUSC = (t: string) => t[0].toUpperCase() + t.slice(1);
const acabou = (i: Item) => i.estado === "feita" || i.estado === "recusada";

/** O arquivo do mesmo envio de que este depende, ainda por gravar (o do mesmo cadastro que vem antes também conta) */
function esperaPor(item: Item, lista: Item[]): Item | undefined {
  const precisa = item.assunto ? DEPENDE[item.assunto] ?? [] : [];
  return lista.find((o, i) => o !== item && !acabou(o) && !!o.assunto && (precisa.includes(o.assunto) || (o.assunto === item.assunto && i < lista.indexOf(item))));
}
const contagem = (r: Resumo) => [
  r.criar && `${r.criar} a criar`, r.atualizar && `${r.atualizar} a atualizar`, r.erros && `${r.erros} com erro`,
  r.fora && `${r.fora} de fora`, r.avisos && plural(r.avisos, "aviso", "avisos"),
].filter(Boolean).join(" · ") || "Nada a gravar";

async function pedir(url: string, arquivo: File, etapa?: "previa" | "confirmar") {
  const fd = new FormData();
  fd.append("arquivo", arquivo);
  if (etapa) fd.append("etapa", etapa);
  try {
    const r = await fetch(url, { method: "POST", body: fd });
    const d = await r.json().catch(() => ({}));
    return { ok: r.ok, d, erro: r.ok ? "" : (d.erro as string) ?? "Não foi possível ler a planilha. Confira o arquivo." };
  } catch { return { ok: false, d: {} as any, erro: "Sem conexão. Tente de novo." }; }
}

/**
 * Várias planilhas de uma vez: cada arquivo é reconhecido pelas colunas, a lista entra na ordem em que um cadastro depende
 * do outro e cada um passa pela mesma conferência e gravação do envio de um só. Para sem gravar o que tem erro, o que
 * atualiza cadastro sem ter sido mostrado antes e as receitas e despesas, que têm a conferência própria.
 */
export function VariosArquivos({ liberados, onImportado }: { liberados: Assunto[]; onImportado?: () => void }) {
  const campo = useRef<HTMLInputElement>(null);
  const proximo = useRef(1);
  const atual = useRef<Item[]>([]);
  const [itens, setItens] = useState<Item[]>([]);
  const [ocupado, setOcupado] = useState(false);
  const [sobre, setSobre] = useState(false);
  const [aviso, setAviso] = useState("");
  const [aberto, setAberto] = useState<Item | null>(null);

  const por = (lista: Item[]) => { atual.current = [...lista].sort((a, b) => posicao(a.assunto) - posicao(b.assunto) || a.id - b.id); setItens(atual.current); };
  const mudar = (id: number, m: Partial<Item>) => por(atual.current.map((i) => (i.id === id ? { ...i, ...m } : i)));
  const achar = (id: number) => atual.current.find((i) => i.id === id);

  /** A conferência de um arquivo, sem gravar nada */
  async function conferir(id: number): Promise<Resumo | null> {
    const i = achar(id);
    if (!i?.assunto) return null;
    if (i.assunto === ENTIDADE_LANCAMENTOS) { mudar(id, { estado: "olhar", texto: "Tem conferência própria: valores, categorias e conta." }); return null; }
    mudar(id, { estado: "conferindo", texto: undefined });
    const { ok, d, erro } = await pedir(`/api/importacao/${i.assunto}`, i.arquivo, "previa");
    const r = d.analise?.resumo as Resumo | undefined;
    if (!ok || !r) { mudar(id, { estado: "olhar", resumo: undefined, texto: d.ligar ? "Falta ligar uma coluna obrigatória. Escolha a coluna em Conferir." : erro }); return null; }
    if (r.erros) { mudar(id, { estado: "olhar", resumo: r, texto: "Nenhuma linha entra enquanto houver erro." }); return null; }
    mudar(id, { estado: "pronta", resumo: r });
    return r;
  }
  /** Os que não dependem de outro já mostram o que vão gravar; os demais são conferidos na vez deles */
  async function conferirLivres() {
    for (const { id } of [...atual.current]) {
      const i = achar(id);
      if (i?.estado === "espera" && i.assunto && !esperaPor(i, atual.current)) await conferir(id);
    }
  }

  async function receber(arquivos: File[]) {
    if (campo.current) campo.current.value = "";
    if (!arquivos.length || ocupado) return;
    const planilhas = arquivos.filter((f) => /\.(xlsx|xls|csv)$/i.test(f.name));
    const cabem = planilhas.slice(0, Math.max(0, MAX_ARQUIVOS - atual.current.length));
    setAviso([
      planilhas.length < arquivos.length && "Só planilha (Excel ou CSV) entra aqui.",
      cabem.length < planilhas.length && `Até ${MAX_ARQUIVOS} arquivos por vez.`,
    ].filter(Boolean).join(" "));
    if (!cabem.length) return;
    setOcupado(true);
    const novos = cabem.map((arquivo): Item => ({ id: proximo.current++, arquivo, assunto: null, linhas: 0, estado: "lendo" }));
    por([...atual.current, ...novos]);
    for (const n of novos) {
      const { ok, d, erro } = await pedir("/api/importacao/reconhecer", n.arquivo);
      if (!ok) mudar(n.id, { estado: "recusada", texto: erro });
      else if (d.assunto && !liberados.includes(d.assunto)) mudar(n.id, { estado: "recusada", texto: `Sem permissão para importar ${nomeDoAssunto(d.assunto)}. Fale com o administrador.` });
      else mudar(n.id, { assunto: d.assunto, linhas: d.linhas, estado: "espera" });
    }
    await conferirLivres();
    setOcupado(false);
  }

  async function escolherAssunto(id: number, assunto: Assunto | null) {
    // O que os outros mostraram vale: Importar confere cada um de novo antes de gravar
    por(atual.current.map((i) => (i.id === id ? { ...i, assunto, estado: "espera", resumo: undefined, texto: undefined } : i)));
    setOcupado(true); await conferirLivres(); setOcupado(false);
  }
  async function tirar(id: number) {
    por(atual.current.filter((i) => i.id !== id));
    setOcupado(true); await conferirLivres(); setOcupado(false);
  }

  /** Grava na ordem. Com um parado, segue nos que não dependem dele */
  async function importar() {
    setOcupado(true);
    for (const { id } of [...atual.current]) {
      const i = achar(id);
      if (!i || acabou(i) || !i.assunto || esperaPor(i, atual.current)) continue;
      const mostrado = i.resumo;
      const r = await conferir(id);
      if (!r) continue;
      // Atualizar cadastro existente só com o número já visto: sem isso, para e mostra
      if (r.atualizar && r.atualizar !== mostrado?.atualizar) { mudar(id, { texto: "Atualiza cadastros que já existem: confira o número e continue." }); continue; }
      if (!r.criar && !r.atualizar) { mudar(id, { estado: "feita", texto: "Nada a gravar: tudo já está no Frivo." }); continue; }
      mudar(id, { estado: "gravando" });
      const { ok, d, erro } = await pedir(`/api/importacao/${i.assunto}`, i.arquivo, "confirmar");
      if (ok) concluir(id, d.criados, d.atualizados); else mudar(id, { estado: "olhar", texto: erro });
    }
    setOcupado(false);
  }
  function concluir(id: number, criados: number, atualizados: number) {
    mudar(id, { estado: "feita", texto: [plural(criados, "criado", "criados"), atualizados && plural(atualizados, "atualizado", "atualizados")].filter(Boolean).join(" · ") });
    onImportado?.();
  }
  async function fecharConferencia() {
    setAberto(null);
    setOcupado(true); await conferirLivres(); setOcupado(false);
  }

  const faltaDizer = itens.filter((i) => i.estado === "espera" && !i.assunto).length;
  const porGravar = itens.filter((i) => !acabou(i) && i.assunto && i.assunto !== ENTIDADE_LANCAMENTOS);
  const prontas = porGravar.filter((i) => i.estado !== "olhar" && !esperaPor(i, itens.filter((o) => o.estado === "olhar")));
  const feitas = itens.filter((i) => i.estado === "feita").length;
  const nome = aberto?.assunto ? nomeDoAssunto(aberto.assunto) : "";

  return (
    <section className="space-y-3" data-varios-arquivos>
      <h2 className="text-sm font-semibold text-ink flex items-center gap-1">
        Várias planilhas de uma vez
        <Dica rotulo="Ordem de entrada" lado="direita" texto="Cada arquivo é reconhecido pelas colunas e pelo nome. Clientes e fornecedores entram antes de locais, contatos, equipamentos e contratos; receitas e despesas, por último." />
      </h2>
      <div
        onDragOver={(e) => { e.preventDefault(); setSobre(true); }} onDragLeave={() => setSobre(false)}
        onDrop={(e) => { e.preventDefault(); setSobre(false); void receber(Array.from(e.dataTransfer.files)); }}
        className={cn("rounded-lg border-2 border-dashed text-center px-4", itens.length ? "py-3" : "py-8", sobre ? "border-primary-500 bg-primary-50" : "border-surface-border bg-surface")} data-soltar-planilhas>
        <button type="button" onClick={() => campo.current?.click()} disabled={ocupado} className="inline-flex items-center gap-2 text-sm font-medium text-primary-700 hover:underline disabled:opacity-60">
          <Upload className="w-4 h-4" aria-hidden /> Escolha ou arraste as planilhas
        </button>
        <p className="mt-1 text-xs text-ink-muted">Excel ou CSV, até {MAX_ARQUIVOS} arquivos de 5 MB.</p>
        <input ref={campo} type="file" multiple hidden accept=".xlsx,.xls,.csv,text/csv" onChange={(e) => void receber(Array.from(e.target.files ?? []))} data-campo="arquivos" />
      </div>
      {aviso && <p className="flex items-start gap-2 text-sm text-atencao-texto" role="alert"><AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden /> {aviso}</p>}

      {itens.length > 0 && (
        <>
          <ol className="bg-white rounded-card border border-surface-border divide-y divide-surface-linha" data-lista-arquivos>
            {itens.map((i, n) => {
              const antes = esperaPor(i, itens);
              const mexe = !ocupado && !acabou(i);
              return (
                <li key={i.id} className="px-4 py-3 grid grid-cols-[1.25rem_minmax(0,1fr)_auto] gap-x-3 gap-y-2 items-start sm:grid-cols-[1.25rem_minmax(0,1fr)_11rem_auto] sm:items-center" data-arquivo={i.arquivo.name} data-estado={i.estado}>
                  <span className="text-sm tabular-nums text-ink-muted">{n + 1}</span>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-ink truncate" title={i.arquivo.name}>{i.arquivo.name}</p>
                    <Situacao item={i} antes={antes} />
                  </div>
                  <div className="col-start-2 col-span-2 row-start-2 sm:col-span-1 sm:col-start-3 sm:row-start-1">
                    {i.estado !== "recusada" && i.estado !== "lendo" && (
                      <select value={i.assunto ?? ""} disabled={!mexe} onChange={(e) => void escolherAssunto(i.id, (e.target.value || null) as Assunto | null)}
                        aria-label={`Cadastro de ${i.arquivo.name}`} data-assunto
                        className={cn("w-full h-9 rounded-lg border bg-white px-2 text-sm text-ink disabled:opacity-70", i.assunto ? "border-surface-border" : "border-atencao")}>
                        <option value="">Escolher cadastro</option>
                        {liberados.map((a) => <option key={a} value={a}>{MAIUSC(nomeDoAssunto(a))}</option>)}
                      </select>
                    )}
                  </div>
                  <div className="col-start-3 row-start-1 sm:col-start-4 flex items-center gap-1 justify-end">
                    {mexe && i.assunto && !antes && (i.estado === "olhar" || i.estado === "pronta") && (
                      <Button type="button" variant={i.estado === "olhar" ? "secondary" : "ghost"} size="sm" onClick={() => setAberto(i)} data-conferir>Conferir</Button>
                    )}
                    {mexe && <button type="button" onClick={() => void tirar(i.id)} className="p-1.5 text-ink-muted hover:text-ink" aria-label={`Tirar ${i.arquivo.name}`} data-tirar><X className="w-4 h-4" /></button>}
                  </div>
                </li>
              );
            })}
          </ol>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-ink-muted" data-resumo-lote>
              {faltaDizer ? `${plural(faltaDizer, "arquivo", "arquivos")} sem cadastro escolhido.` : feitas ? `${feitas} de ${plural(itens.length, "arquivo", "arquivos")} no Frivo.` : "Nada é gravado antes de Importar."}
            </p>
            {porGravar.length > 0 && (
              <Button type="button" onClick={() => void importar()} disabled={ocupado || !!faltaDizer || !prontas.length} data-importar-todas>
                {ocupado && <Loader2 className="w-4 h-4 animate-spin" aria-hidden />} {feitas ? "Continuar" : `Importar ${plural(porGravar.length, "planilha", "planilhas")}`}
              </Button>
            )}
          </div>
        </>
      )}

      <Drawer aberto={!!aberto && aberto.assunto !== ENTIDADE_LANCAMENTOS} onFechar={() => void fecharConferencia()} titulo={`Conferir ${nome}`}>
        {aberto?.assunto && aberto.assunto !== ENTIDADE_LANCAMENTOS && (
          <AssistenteImportacao key={aberto.id} entidade={aberto.assunto} inicial={aberto.arquivo} onConcluido={(r) => (r ? concluir(aberto.id, r.criados, r.atualizados) : mudar(aberto.id, { estado: "espera", resumo: undefined, texto: undefined }))} />
        )}
      </Drawer>
      <Modal aberto={aberto?.assunto === ENTIDADE_LANCAMENTOS} onFechar={() => void fecharConferencia()} titulo="Importar receitas e despesas" telaCheia>
        {aberto?.assunto === ENTIDADE_LANCAMENTOS && (
          <AssistenteLancamentos key={aberto.id} inicial={aberto.arquivo} onFechar={() => void fecharConferencia()} onImportado={(r) => concluir(aberto.id, r.receitas + r.despesas, 0)}
            voltar={{ href: "/financeiro/importacoes", rotulo: "Ver importações", acao: "ver-importacoes" }} />
        )}
      </Modal>
    </section>
  );
}

function Situacao({ item: i, antes }: { item: Item; antes?: Item }) {
  const linha = "text-xs mt-0.5 flex items-start gap-1.5";
  const icone = "w-3.5 h-3.5 mt-px shrink-0";
  if (i.estado === "lendo" || i.estado === "conferindo" || i.estado === "gravando")
    return <p className={cn(linha, "text-ink-muted")}><Loader2 className={cn(icone, "animate-spin")} aria-hidden /> {i.estado === "gravando" ? "Gravando" : i.estado === "lendo" ? "Lendo" : "Conferindo"}</p>;
  if (i.estado === "feita") return <p className={cn(linha, "text-success-700")}><CheckCircle2 className={icone} aria-hidden /> {i.texto}</p>;
  if (i.estado === "recusada") return <p className={cn(linha, "text-atrasado-texto")}><AlertCircle className={icone} aria-hidden /> {i.texto}</p>;
  if (!i.assunto) return <p className={cn(linha, "text-atencao-texto")}><AlertCircle className={icone} aria-hidden /> Colunas não reconhecidas. Escolha o cadastro.</p>;
  if (antes) return <p className={cn(linha, "text-ink-muted")}><Clock className={icone} aria-hidden /> {plural(i.linhas, "linha", "linhas")} · espera {nomeDoAssunto(antes.assunto!)}</p>;
  return (
    <>
      <p className={cn(linha, i.resumo?.erros ? "text-atrasado-texto" : "text-ink-muted")} data-contagem>{i.resumo ? contagem(i.resumo) : plural(i.linhas, "linha", "linhas")}</p>
      {i.texto && <p className={cn(linha, "text-atencao-texto")}><AlertCircle className={icone} aria-hidden /> {i.texto}</p>}
    </>
  );
}
