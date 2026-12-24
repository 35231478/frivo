"use client";

import { useEffect, useMemo, useState } from "react";
import { BookOpen, Check, Eye, ExternalLink, ListChecks, Pencil, Plus, Smartphone } from "lucide-react";
import { toast } from "@/components/ui/avisos";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import { Select } from "@/components/ui/select";
import { ErroAoCarregar, SemResultado } from "@/components/ui/sem-dado";
import { erroDaResposta } from "@/components/config/permissao-config";
import { SkeletonLista } from "@/components/listagem/listagem-ui";
import { PreviaCelular } from "@/components/config/formularios/construtor";
import { configNumero, ehEscolha, opcoesDaEscolha, rotuloTipo, textoEsperado } from "@/lib/formularios/perguntas";
import type { EquipamentoId, ModeloBiblioteca, PerguntaBiblioteca, ServicoId } from "@/lib/formularios/biblioteca";

type Biblioteca = typeof import("@/lib/formularios/biblioteca");
interface Copia { id: string; origemBiblioteca?: string | null; criadoEm?: string }

const AVISO_FAIXA = "Medição sem faixa: o limite depende do fabricante ou do projeto. Preencha na sua cópia.";
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/**
 * A biblioteca de formulários de climatização (lib/formularios/biblioteca): escolher por equipamento e serviço, ver
 * antes e importar em um toque. Importar cria um formulário novo da empresa; nada que já existe muda, e o modelo não
 * fica ligado à cópia. Os modelos só são carregados quando a gaveta abre.
 */
export function BibliotecaFormularios<F extends Copia>({ aberto, onFechar, ativos, onImportado, onEditar }: {
  aberto: boolean; onFechar: () => void;
  /** Os formulários ativos da empresa: os que vieram da biblioteca marcam o modelo como importado */
  ativos: readonly F[];
  onImportado: (f: F) => void; onEditar: (f: F) => void;
}) {
  const [lib, setLib] = useState<Biblioteca | null>(null);
  const [erro, setErro] = useState(false);
  const [equipamento, setEquipamento] = useState<"" | EquipamentoId>("split");
  const [servico, setServico] = useState<"" | ServicoId>("");
  const [vendo, setVendo] = useState<ModeloBiblioteca | null>(null);
  const [aba, setAba] = useState<"perguntas" | "previa">("perguntas");
  const [importando, setImportando] = useState<string | null>(null);

  function carregar() {
    setErro(false);
    import("@/lib/formularios/biblioteca").then(setLib, () => setErro(true));
  }
  useEffect(() => { if (aberto && !lib) carregar(); }, [aberto, lib]);
  useEffect(() => { if (!aberto) setVendo(null); }, [aberto]);

  /** A cópia ativa mais nova de cada modelo */
  const copias = useMemo(() => {
    const m = new Map<string, F>();
    if (!lib) return m;
    for (const f of [...ativos].sort((a, b) => (a.criadoEm ?? "").localeCompare(b.criadoEm ?? ""))) {
      const id = lib.modeloDaOrigem(f.origemBiblioteca);
      if (id) m.set(id, f);
    }
    return m;
  }, [ativos, lib]);

  function ver(m: ModeloBiblioteca) { setAba("perguntas"); setVendo(m); }

  async function importar(m: ModeloBiblioteca) {
    if (importando) return;
    setImportando(m.id);
    try {
      const r = await fetch("/api/formularios/biblioteca", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ modelo: m.id }) });
      if (!r.ok) { toast(await erroDaResposta(r, "Não foi possível importar o formulário. Tente de novo."), "erro"); return; }
      onImportado(await r.json());
      toast("Formulário importado. Defina os vínculos para ele aparecer na OS.");
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setImportando(null); }
  }

  const modelos = (lib?.BIBLIOTECA ?? []).filter((m) => (!equipamento || m.equipamento === equipamento) && (!servico || m.servico === servico));
  const grupos = (lib?.EQUIPAMENTOS ?? []).map((e) => ({ ...e, modelos: modelos.filter((m) => m.equipamento === e.id) })).filter((g) => g.modelos.length);

  const botaoImportar = (m: ModeloBiblioteca, tamanho?: "sm") => (
    <Button type="button" size={tamanho} variant={copias.has(m.id) ? "secondary" : undefined} loading={importando === m.id} disabled={!!importando && importando !== m.id}
      onClick={() => void importar(m)} aria-label={`${copias.has(m.id) ? "Importar outra cópia" : "Importar"}: ${m.nome}`} data-importar-modelo={m.id}>
      <Plus className="w-4 h-4" aria-hidden /> {copias.has(m.id) ? "Importar outra" : "Importar"}
    </Button>
  );
  const botaoEditar = (m: ModeloBiblioteca, tamanho?: "sm") => {
    const copia = copias.get(m.id);
    return copia ? (
      <Button type="button" size={tamanho} onClick={() => onEditar(copia)} aria-label={`Editar a cópia: ${m.nome}`} data-editar-copia={m.id}>
        <Pencil className="w-4 h-4" aria-hidden /> Editar cópia
      </Button>
    ) : null;
  };

  return (
    <Drawer aberto={aberto} onFechar={onFechar} titulo={vendo ? vendo.nome : "Biblioteca de climatização"} tamanho="grande" alteracoesNaoSalvas={false}
      abas={vendo ? [{ id: "perguntas", label: "Perguntas", icone: ListChecks }, { id: "previa", label: "Como o técnico vê", icone: Smartphone }] : undefined}
      abaAtiva={aba} onAbaChange={(id) => setAba(id as "perguntas" | "previa")}
      rodape={vendo ? (
        <>
          <Button type="button" variant="secondary" onClick={() => setVendo(null)} data-voltar-biblioteca>Voltar</Button>
          {botaoEditar(vendo) ?? botaoImportar(vendo)}
        </>
      ) : <Button type="button" variant="secondary" onClick={onFechar}>Fechar</Button>}>
      {erro ? <ErroAoCarregar oque="a biblioteca" onTentar={carregar} />
        : !lib ? <SkeletonLista linhas={6} />
        : vendo ? (aba === "previa"
          ? <PreviaCelular key={vendo.id} perguntas={vendo.perguntas.map((p) => ({ ...p, _k: p.chave }))} nome={vendo.nome} />
          : <PerguntasDoModelo modelo={vendo} lib={lib} />)
        : (
          <div className="space-y-4" data-biblioteca-formularios>
            <p className="text-sm text-ink-muted">Importar cria um formulário da sua empresa, livre para editar. Os formulários que já existem não mudam.</p>
            <div className="flex flex-wrap items-center gap-2">
              <div role="group" aria-label="Equipamento" className="flex flex-wrap gap-1.5">
                {[...lib.EQUIPAMENTOS, { id: "" as const, nome: "Todos" }].map((e) => (
                  <button key={e.id || "todos"} type="button" aria-pressed={equipamento === e.id} onClick={() => setEquipamento(e.id)} data-equipamento-biblioteca={e.id || "todos"}
                    className={`h-9 px-3 rounded-lg border text-sm transition-colors ${equipamento === e.id ? "border-acento bg-primary-50 text-primary-700 font-medium" : "border-surface-border bg-white text-ink hover:bg-surface-alt"}`}>
                    {e.nome}
                  </button>
                ))}
              </div>
              <div className="w-full sm:w-56 sm:ml-auto">
                <Select value={servico} onChange={(e) => setServico(e.target.value as "" | ServicoId)} aria-label="Filtrar por serviço" data-servico-biblioteca>
                  <option value="">Todos os serviços</option>
                  {lib.SERVICOS.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
                </Select>
              </div>
            </div>
            {!grupos.length && <SemResultado compacto frase="Nenhum modelo com estes filtros." onLimpar={() => { setEquipamento(""); setServico(""); }} />}
            {grupos.map((g) => (
              <section key={g.id} aria-label={g.nome} className="space-y-2">
                <h3 className="text-sm font-semibold text-ink">{g.nome}</h3>
                <ul className="grid gap-2 sm:grid-cols-2">
                  {g.modelos.map((m) => {
                    const r = lib.resumoDoModelo(m);
                    return (
                      <li key={m.id} className="rounded-lg border border-surface-border bg-white p-3 flex flex-col gap-2" data-modelo-biblioteca={m.id}>
                        <div className="min-w-0">
                          <p className="flex items-center gap-2 text-sm font-medium text-ink">
                            <span className="min-w-0 break-words">{lib.SERVICOS.find((s) => s.id === m.servico)!.nome}</span>
                            {copias.has(m.id) && <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-primary-50 text-primary-700" data-importado><Check className="w-3 h-3" aria-hidden /> Importado</span>}
                          </p>
                          <p className="text-xs text-ink-muted mt-0.5">{m.descricao}</p>
                          <p className="text-xs text-ink-subtle mt-0.5 tabular-nums">{plural(r.perguntas, "pergunta", "perguntas")}, {plural(r.medicoes, "medição", "medições")}, {plural(r.fotos, "pedido de foto", "pedidos de foto")}</p>
                        </div>
                        <div className="mt-auto flex flex-wrap items-center gap-2">
                          <Button type="button" size="sm" variant="secondary" onClick={() => ver(m)} aria-label={`Ver antes: ${m.nome}`} data-ver-modelo={m.id}><Eye className="w-4 h-4" aria-hidden /> Ver antes</Button>
                          {botaoImportar(m, "sm")}
                          {botaoEditar(m, "sm")}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        )}
    </Drawer>
  );
}

/** Ver antes: todas as perguntas do modelo, inclusive as que só aparecem com uma condição */
function PerguntasDoModelo({ modelo, lib }: { modelo: ModeloBiblioteca; lib: Biblioteca }) {
  const rotulo = new Map(modelo.perguntas.map((p) => [p.chave, p.label]));
  const semFaixa = modelo.perguntas.some((p) => p.tipo === "NUMERO" && !textoEsperado(p.opcoes));
  return (
    <div className="space-y-4" data-ver-antes={modelo.id}>
      {semFaixa && <p className="text-sm text-ink-muted">{AVISO_FAIXA}</p>}
      <ol className="rounded-lg border border-surface-border divide-y divide-surface-border bg-white">
        {modelo.perguntas.map((p) => (
          <li key={p.chave} className={`flex gap-3 px-3 py-2 ${p.condicao ? "pl-8" : ""}`} data-pergunta-modelo={p.chave}>
            <span className="w-6 shrink-0 text-right text-xs leading-5 text-ink-subtle tabular-nums">{p.ordem}</span>
            <div className="min-w-0 flex-1">
              <p className="text-sm text-ink break-words">{p.label}{p.obrigatorio && <span className="text-atrasado-texto" title="Obrigatória"> *</span>}</p>
              {p.condicao && <p className="text-xs text-ink-muted">Aparece quando “{rotulo.get(p.condicao.origem)}” é “{p.condicao.valor}”</p>}
              {p.descricao && <p className="text-xs text-ink-muted">{p.descricao}</p>}
              <DetalheDaPergunta p={p} lib={lib} />
            </div>
          </li>
        ))}
      </ol>
      <section className="space-y-1" data-fontes-modelo>
        <h3 className="flex items-center gap-1.5 text-sm font-semibold text-ink"><BookOpen className="w-4 h-4 text-ink-muted" aria-hidden /> Referências</h3>
        {modelo.fontes.length === 0 ? <p className="text-xs text-ink-muted">Modelo de uso geral, sem documento de referência.</p> : (
          <ul className="space-y-1">
            {modelo.fontes.map((f) => (
              <li key={f} className="text-xs">
                <a href={lib.FONTES[f].url} target="_blank" rel="noreferrer" className="text-primary-600 hover:underline">{lib.FONTES[f].titulo} <ExternalLink className="inline w-3 h-3" aria-hidden /></a>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

/** O tipo, as opções, a unidade e a faixa (com a fonte) */
function DetalheDaPergunta({ p, lib }: { p: PerguntaBiblioteca; lib: Biblioteca }) {
  const partes = [rotuloTipo(p)];
  if (ehEscolha(p.tipo)) partes.push(opcoesDaEscolha(p.opcoes).join(", "));
  if (p.tipo === "NUMERO") partes.push(textoEsperado(p.opcoes) ?? configNumero(p.opcoes).unidade);
  return (
    <>
      <p className="text-xs text-ink-subtle">{partes.join(" · ")}</p>
      {p.fonte && <p className="text-xs text-ink-subtle">Fonte da faixa: {lib.FONTES[p.fonte].titulo}</p>}
    </>
  );
}
