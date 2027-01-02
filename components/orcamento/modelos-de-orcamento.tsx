"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { FileStack, ListChecks, Pencil, Trash2, X } from "lucide-react";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { confirmar, toast } from "@/components/ui/avisos";
import { BuscaSelect } from "@/components/ui/busca-select";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { InputNumero } from "@/components/ui/input-numero";
import { ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";
import { Modal, RodapeJanela } from "@/components/ui/modal";
import { ErroAoCarregar, PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";
import { NaoInclusoCampo, NormasCampo } from "@/components/orcamento/campos-corporativos";
import { MAX_NOME_MODELO, type ConteudoDoModelo, type ItemDoModelo } from "@/lib/orcamentos/modelos";

const SEM_CONEXAO = "Sem conexão. Tente de novo.";
export const SEM_PERMISSAO_MODELO = "Sem permissão para editar orçamentos. Fale com o administrador.";

/** Uma chamada às rotas de modelos: a resposta, ou o erro já escrito para a tela */
async function chamar<T = unknown>(url: string, metodo = "GET", corpo?: unknown): Promise<{ ok: true; dados: T } | { ok: false; erro: string }> {
  try {
    const r = await fetch(url, { method: metodo, cache: "no-store", ...(corpo !== undefined && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }) });
    const dados = await r.json().catch(() => null);
    return r.ok ? { ok: true, dados } : { ok: false, erro: dados?.erro ?? "Não foi possível concluir. Tente de novo." };
  } catch { return { ok: false, erro: SEM_CONEXAO }; }
}

/** Salvar como modelo (Mais opções do orçamento) e Renomear: um campo só */
export function JanelaNomeDoModelo({ orcamentoId, modelo, sugestao = "", onFechar, onSalvo }: {
  orcamentoId?: string; modelo?: { id: string; nome: string }; sugestao?: string; onFechar: () => void; onSalvo?: () => void;
}) {
  const [nome, setNome] = useState((modelo?.nome ?? sugestao).slice(0, MAX_NOME_MODELO));
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  async function salvar(e: React.FormEvent) {
    e.preventDefault(); e.stopPropagation();
    if (!nome.trim()) { setErro("Informe o nome do modelo."); return; }
    setSalvando(true); setErro("");
    const r = modelo ? await chamar(`/api/orcamentos/modelos/${modelo.id}`, "PATCH", { nome }) : await chamar("/api/orcamentos/modelos", "POST", { orcamentoId, nome });
    setSalvando(false);
    if (!r.ok) { setErro(r.erro); return; }
    toast("Modelo salvo."); onSalvo?.(); onFechar();
  }
  return (
    <Modal aberto onFechar={onFechar} titulo={modelo ? "Renomear modelo" : "Salvar como modelo"}>
      <form onSubmit={salvar} noValidate className="space-y-4" data-nome-do-modelo>
        <FormField label="Nome do modelo" required error={erro || undefined}
          dica={modelo ? undefined : "Guarda itens, prazo, garantias, não incluso e normas. Preço, desconto, cliente e equipamento não entram."}>
          <Input value={nome} onChange={(e) => setNome(e.target.value)} maxLength={MAX_NOME_MODELO} autoFocus data-campo-nome-modelo />
        </FormField>
        {!modelo && <p className="text-sm text-ink-muted">Sem preços: cada orçamento novo usa os preços atuais.</p>}
        <RodapeJanela>
          <Button type="button" variant="secondary" onClick={onFechar}>Cancelar</Button>
          <Button type="submit" loading={salvando} data-salvar-modelo>Salvar</Button>
        </RodapeJanela>
      </form>
    </Modal>
  );
}

interface ModeloDaLista { id: string; nome: string; itens: number }
const semAcento = (t: string) => t.toLocaleLowerCase("pt-BR").normalize("NFD").replace(/\p{M}/gu, "");

/**
 * Modelos de orçamento: começar por um modelo, editar, renomear e excluir. Aberta do formulário (`onUsar` põe o modelo na
 * tela) ou da lista de Orçamentos (abre o orçamento novo já com ele).
 */
export function JanelaModelos({ onFechar, onUsar }: { onFechar: () => void; onUsar?: (id: string) => void }) {
  const { pode } = usePermissoes();
  const router = useRouter();
  const criar = pode("orcamentos", "criar"), editar = pode("orcamentos", "editar");
  const [modelos, setModelos] = useState<ModeloDaLista[] | null>(null);
  const [erro, setErro] = useState("");
  const [busca, setBusca] = useState("");
  const [renomeando, setRenomeando] = useState<ModeloDaLista | null>(null);
  const [editando, setEditando] = useState<string | null>(null);
  const carregar = useCallback(async () => {
    setErro("");
    const r = await chamar<ModeloDaLista[]>("/api/orcamentos/modelos");
    if (r.ok) setModelos(r.dados); else setErro(r.erro);
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);
  const visiveis = (modelos ?? []).filter((m) => semAcento(m.nome).includes(semAcento(busca.trim())));

  async function excluir(m: ModeloDaLista) {
    if (!(await confirmar({ titulo: `Excluir o modelo ${m.nome}?`, mensagem: "Os orçamentos que já usaram o modelo não mudam.", confirmarTexto: "Excluir", perigo: true }))) return;
    const r = await chamar(`/api/orcamentos/modelos/${m.id}`, "DELETE");
    if (!r.ok) { toast(r.erro, "erro"); return; }
    toast("Modelo excluído."); void carregar();
  }
  const usar = (m: ModeloDaLista) => { onFechar(); if (onUsar) onUsar(m.id); else router.push(`/orcamentos/novo?modelo=${encodeURIComponent(m.id)}`); };

  if (editando) return <JanelaEditarModelo id={editando} onFechar={() => setEditando(null)} onSalvo={carregar} />;
  return (
    <Modal aberto onFechar={onFechar} titulo="Modelos de orçamento" tamanho="lg">
      <div className="space-y-3" data-modelos-de-orcamento>
        {erro ? <ErroAoCarregar compacto oque="os modelos" motivo={erro} onTentar={() => void carregar()} />
          : !modelos ? <p className="text-sm text-ink-muted">Carregando…</p>
          : !modelos.length ? <PrimeiraVez compacto frase="Nenhum modelo cadastrado." texto="O modelo sai de um orçamento, em Mais opções, Salvar como modelo." data-sem-modelos />
          : (
            <>
              {modelos.length > 6 && <Input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Pesquisar" aria-label="Pesquisar modelos" data-busca-modelos />}
              {!visiveis.length ? <SemResultado compacto busca={busca} onLimpar={() => setBusca("")} rotulo="Limpar pesquisa" /> : (
                <ul className="divide-y divide-surface-border rounded-lg border border-surface-border">
                  {visiveis.map((m) => (
                    <li key={m.id} className="flex items-center gap-2 px-3 py-2" data-modelo={m.id}>
                      <div className="min-w-0 flex-1">
                        <p className="break-words text-sm font-medium text-ink">{m.nome}</p>
                        <p className="text-xs text-ink-muted">{m.itens === 1 ? "1 item" : `${m.itens} itens`}</p>
                      </div>
                      {criar && <Button type="button" variant="secondary" size="sm" onClick={() => usar(m)} aria-label={`Usar o modelo ${m.nome}`} data-usar-modelo>Usar</Button>}
                      <MenuAcoes rotulo={`Ações do modelo ${m.nome}`} dadosGatilho={{ "data-acoes-modelo": m.id }}>
                        {(f) => (
                          <>
                            <ItemMenu id="editar" icone={ListChecks} onClick={() => { f(); setEditando(m.id); }} desabilitado={!editar} motivo={editar ? null : SEM_PERMISSAO_MODELO}>Editar</ItemMenu>
                            <ItemMenu id="renomear" icone={Pencil} onClick={() => { f(); setRenomeando(m); }} desabilitado={!editar} motivo={editar ? null : SEM_PERMISSAO_MODELO}>Renomear</ItemMenu>
                            <ItemMenu id="excluir" icone={Trash2} perigo onClick={() => { f(); void excluir(m); }} desabilitado={!editar} motivo={editar ? null : SEM_PERMISSAO_MODELO}>Excluir</ItemMenu>
                          </>
                        )}
                      </MenuAcoes>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
      </div>
      {renomeando && <JanelaNomeDoModelo modelo={renomeando} onFechar={() => setRenomeando(null)} onSalvo={carregar} />}
    </Modal>
  );
}

interface ItemDoCadastro { tipo: ItemDoModelo["tipo"]; id: string; nome: string; descricao: string }
type ItemNaTela = Omit<ItemDoModelo, "quantidade"> & { chave: number; quantidade: number | null };
type Textos = Pick<ConteudoDoModelo, "prazoExecucao" | "garantiaServico" | "garantiaPecas" | "naoIncluso">;

/** Editar modelo: itens (sem preço), prazo, garantias, não incluso e normas */
function JanelaEditarModelo({ id, onFechar, onSalvo }: { id: string; onFechar: () => void; onSalvo: () => void }) {
  const [nome, setNome] = useState("");
  const [itens, setItens] = useState<ItemNaTela[] | null>(null);
  const [textos, setTextos] = useState<Textos>({ prazoExecucao: null, garantiaServico: null, garantiaPecas: null, naoIncluso: null });
  const [normas, setNormas] = useState<string[]>([]);
  const [cadastro, setCadastro] = useState<ItemDoCadastro[] | null>(null);
  const [erroAoAbrir, setErroAoAbrir] = useState("");
  const [erros, setErros] = useState<Record<string, string>>({});
  const [salvando, setSalvando] = useState(false);
  const abrir = useCallback(async () => {
    setErroAoAbrir("");
    const [m, c] = await Promise.all([chamar<{ nome: string; conteudo: ConteudoDoModelo }>(`/api/orcamentos/modelos/${id}`), chamar<ItemDoCadastro[]>("/api/orcamentos/modelos/itens")]);
    if (!m.ok) { setErroAoAbrir(m.erro); return; }
    const { itens: lista, normas: n, ...t } = m.dados.conteudo;
    setNome(m.dados.nome); setItens(lista.map((l, chave) => ({ ...l, chave }))); setNormas(n); setTextos(t);
    if (c.ok) setCadastro(c.dados); else toast(c.erro, "erro");
  }, [id]);
  useEffect(() => { void abrir(); }, [abrir]);
  const opcoes = useMemo(() => (cadastro ?? []).map((c) => ({ value: `${c.tipo}:${c.id}`, label: `${c.nome} (${c.tipo === "SERVICO" ? "serviço" : "produto"})` })), [cadastro]);
  const mudar = (chave: number, patch: Partial<ItemNaTela>) => setItens((l) => l!.map((i) => (i.chave === chave ? { ...i, ...patch } : i)));
  function acrescentar(valor: string) {
    const c = cadastro?.find((x) => `${x.tipo}:${x.id}` === valor);
    if (!c) return;
    setErros(({ itens: _i, ...e }) => e);
    setItens((l) => [...l!, { chave: Math.max(-1, ...l!.map((i) => i.chave)) + 1, tipo: c.tipo, catalogoId: c.id, descricao: c.descricao, quantidade: 1, observacao: null, pavimento: null, ambiente: null, metrosLinha: null, materiais: [] }]);
  }
  async function salvar(e: React.FormEvent) {
    e.preventDefault(); e.stopPropagation();
    const achados: Record<string, string> = {};
    if (!itens!.length) achados.itens = "O modelo precisa de pelo menos um item.";
    for (const i of itens!) {
      if (!i.descricao.trim()) achados[`d${i.chave}`] = "Informe a descrição.";
      if (!(Number(i.quantidade) > 0)) achados[`q${i.chave}`] = "Maior que zero.";
    }
    setErros(achados);
    if (Object.keys(achados).length) return;
    setSalvando(true);
    const r = await chamar(`/api/orcamentos/modelos/${id}`, "PATCH", { conteudo: { ...textos, normas, itens: itens!.map(({ chave: _c, ...i }) => i) } });
    setSalvando(false);
    if (!r.ok) { setErros({ geral: r.erro }); return; }
    toast("Modelo salvo."); onSalvo(); onFechar();
  }
  const campo = (k: keyof Textos, label: string, exemplo: string) => (
    <FormField label={label}><Input value={textos[k] ?? ""} onChange={(e) => setTextos((t) => ({ ...t, [k]: e.target.value }))} maxLength={200} placeholder={exemplo} data-modelo-campo={k} /></FormField>
  );
  const erroDe = (chave: string) => erros[chave] && <p role="alert" className="mt-1 text-xs text-atrasado-texto">{erros[chave]}</p>;
  return (
    <Modal aberto onFechar={onFechar} titulo={nome ? `Editar modelo: ${nome}` : "Editar modelo"} tamanho="lg">
      {erroAoAbrir ? <ErroAoCarregar compacto oque="o modelo" motivo={erroAoAbrir} onTentar={() => void abrir()} /> : !itens ? <p className="text-sm text-ink-muted">Carregando…</p> : (
        <form onSubmit={salvar} noValidate className="space-y-5" data-editar-modelo={id}>
          <div className="space-y-2">
            <p className="text-sm font-semibold text-ink">Itens</p>
            {!!itens.length && (
              <ul className="divide-y divide-surface-border rounded-lg border border-surface-border">
                {itens.map((i, n) => (
                  <li key={i.chave} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 px-3 py-2 sm:grid-cols-[minmax(0,1fr)_7rem_auto]" data-item-do-modelo={i.tipo}>
                    <div className="min-w-0 max-sm:col-span-2">
                      <Input value={i.descricao} onChange={(e) => mudar(i.chave, { descricao: e.target.value })} maxLength={2000} aria-label={`Descrição do item ${n + 1}`} aria-invalid={!!erros[`d${i.chave}`]} />
                      <p className="mt-1 text-xs text-ink-muted">
                        {[i.tipo === "SERVICO" ? "Serviço" : "Produto", i.pavimento, i.ambiente, !i.catalogoId && "Sem cadastro: valor informado no orçamento"].filter(Boolean).join(" · ")}
                      </p>
                      {erroDe(`d${i.chave}`)}
                    </div>
                    <div>
                      <InputNumero valor={i.quantidade} onChange={(quantidade) => mudar(i.chave, { quantidade })} aria-label={`Quantidade do item ${n + 1}`} aria-invalid={!!erros[`q${i.chave}`]} data-quantidade-do-modelo />
                      {erroDe(`q${i.chave}`)}
                    </div>
                    <button type="button" onClick={() => setItens((l) => l!.filter((x) => x.chave !== i.chave))} aria-label={`Remover ${i.descricao || `o item ${n + 1}`}`}
                      className="inline-flex size-11 items-center justify-center rounded-lg text-ink-muted hover:text-atrasado-texto sm:size-10" data-remover-item-do-modelo><X className="h-4 w-4" aria-hidden /></button>
                  </li>
                ))}
              </ul>
            )}
            {erroDe("itens")}
            <BuscaSelect value="" onChange={acrescentar} options={opcoes} carregando={!cadastro} placeholder="Adicionar serviço ou produto" rotulo="Adicionar serviço ou produto" atributos={{ "data-adicionar-ao-modelo": true }} />
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            {campo("prazoExecucao", "Prazo de execução", "Ex.: 5 dias úteis")}
            {campo("garantiaServico", "Garantia dos serviços", "Ex.: 90 dias")}
            {campo("garantiaPecas", "Garantia das peças", "Ex.: 1 ano")}
          </div>
          <FormField label="Não incluso"><NaoInclusoCampo id="nao-incluso-modelo" valor={textos.naoIncluso ?? ""} onChange={(v) => setTextos((t) => ({ ...t, naoIncluso: v }))} /></FormField>
          <div className="space-y-2"><p className="text-sm font-semibold text-ink">Normas atendidas</p><NormasCampo valor={normas} onChange={setNormas} /></div>
          {erroDe("geral")}
          <RodapeJanela>
            <Button type="button" variant="secondary" onClick={onFechar}>Cancelar</Button>
            <Button type="submit" loading={salvando} data-salvar-edicao-modelo>Salvar</Button>
          </RodapeJanela>
        </form>
      )}
    </Modal>
  );
}

/** O botão do formulário do orçamento novo */
export function BotaoModelo({ onUsar }: { onUsar: (id: string) => void }) {
  const [aberta, setAberta] = useState(false);
  return (
    <>
      <Button type="button" variant="secondary" size="sm" className="max-sm:min-h-11" onClick={() => setAberta(true)} data-comecar-por-modelo><FileStack className="h-4 w-4" aria-hidden /> Começar por um modelo</Button>
      {aberta && <JanelaModelos onFechar={() => setAberta(false)} onUsar={onUsar} />}
    </>
  );
}
