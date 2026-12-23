"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, FileText, Percent, Plus, Search, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { FormField, FormGrid } from "@/components/ui/form-field";
import { SecaoRecolhivel } from "@/components/ui/secao-recolhivel";
import { Drawer } from "@/components/ui/drawer";
import { useFecharComPergunta } from "@/components/ui/fechar-com-pergunta";
import { cn, formatarMoeda } from "@/lib/utils";
import { calcularValorFinalTabela } from "@/lib/tabela-preco-helpers";
import { salvarCadastro, type EditorCadastroProps } from "@/components/cadastros/cadastro-padrao";
import { alternarTodos, escolhidos, estadoDeTodos, filtrarCatalogo, type FiltroTipo } from "@/lib/tabela-preco-selecao";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { Dica } from "@/components/ui/dica";
import { CADASTROS } from "@/lib/cadastros/registro";
import { DesfazerReajuste, ModalReajuste, type LoteResumo } from "@/components/cadastros/editores/reajuste-tabela";
import { ClientesDaTabela } from "@/components/cadastros/editores/clientes-da-tabela";
import { assinaturaClientes, type ClienteDaTabela } from "@/lib/precos/clientes-tabela";
import { ContratosDaTabela } from "@/components/cadastros/editores/contratos-da-tabela";
import type { ContratoDaTabela } from "@/lib/precos/contratos-tabela";
import { RegraVigenciaTabela, REGRA_VAZIA, assinaturaRegra, camposRegraVigencia, erroRegraVigencia, regraVigenciaDoItem, type RegraVigenciaEdit } from "@/components/cadastros/editores/regra-vigencia-tabela";
import { PrimeiraVez, SemResultado, ErroAoCarregar } from "@/components/ui/sem-dado";

const semPonto = (t: string) => t.replace(/\.$/, "");

interface CatalogoItem { id: string; nome: string; valorPadrao: number; kind: "SERVICO" | "PRODUTO"; codigo?: string | number | null }
interface ItemEdit {
  /** `dbId`: a linha gravada (o reajuste em massa escolhe por ela); item recém-adicionado não tem */
  _id: string; dbId?: string; catalogoId: string; kind: "SERVICO" | "PRODUTO"; nome: string; valorPadrao: number; inativo: boolean;
  tipoPreco: "VALOR_FIXO" | "DESCONTO_PERCENTUAL"; valorFixo: string; descontoPercent: string;
}

function uid() { return Math.random().toString(36).slice(2); }

/** Os preços dos itens, para saber se a lista mudou desde que carregou (o reajuste exige a tabela salva) */
const assinatura = (itens: ItemEdit[]) => JSON.stringify(itens.map((i) => [i.catalogoId, i.tipoPreco, i.valorFixo, i.descontoPercent]));

/** Itens gravados → edição (o serviço/produto vem junto, mesmo inativo no catálogo). */
function paraEdicao(itens: unknown): ItemEdit[] {
  return (Array.isArray(itens) ? itens : []).map((it: any) => {
    const cat = it.servico ?? it.produto;
    return {
      _id: uid(),
      dbId: it.id,
      catalogoId: it.servicoId ?? it.produtoId ?? "",
      kind: it.servicoId ? "SERVICO" : "PRODUTO",
      nome: cat?.nome ?? "(item removido)",
      valorPadrao: cat?.valorPadrao ? Number(cat.valorPadrao) : 0,
      inativo: cat?.ativo === false,
      tipoPreco: it.tipoPreco,
      valorFixo: it.valorFixo != null ? String(Number(it.valorFixo)) : "",
      descontoPercent: it.descontoPercent != null ? String(Number(it.descontoPercent)) : "",
    };
  });
}

/**
 * Editor de tabela de preços (CadastroPadrao › tabelas-preco): nome, descrição e os itens (adicionados em massa).
 * D4 (05/12): sem o campo Tipo (não mandado: a tabela nova grava o padrão da coluna; a edição não mexe no gravado).
 * Grava pela rota genérica; o valor final de cada item é recalculado no servidor. Não há mais "bloquear preço"
 * aqui: o preço que vem da tabela fica SEMPRE travado no orçamento e na OS, e quem pode mudar é decidido pela
 * permissão "Alterar preço de tabela" do perfil (lib/precos/trava-tabela).
 *
 * Frente F (item 1): regra automática (% sobre o catálogo para os itens sem linha), vigência, rascunho (a tabela nova
 * pode ser guardada sem valer: "Salvar rascunho" / "Salvar e ativar") e os contratos da tabela (lib/precos/tabela-vigente).
 */
export function EditorTabelaPreco({ item, copiaDe, aberto, onFechar, onSalvo }: EditorCadastroProps) {
  const [catalogo, setCatalogo] = useState<CatalogoItem[]>([]);
  const [erroCatalogo, setErroCatalogo] = useState(false);
  const [tentativaCatalogo, setTentativaCatalogo] = useState(0);
  const [nome, setNome] = useState("");
  const [descricao, setDescricao] = useState("");
  const [itens, setItens] = useState<ItemEdit[]>([]);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  const [carregando, setCarregando] = useState(false);
  // Só grava os itens depois de carregá-los: salvar com a lista vazia apagaria os preços da tabela
  const [itensOk, setItensOk] = useState(false);

  // Reajuste em massa (lib/precos/reajuste-tabela): só na tabela já criada, para quem edita tabela de preço
  const { pode } = usePermissoes();
  const reqEditar = CADASTROS["tabelas-preco"].permissoes.editar;
  const podeReajustar = !!item && (!reqEditar || reqEditar.some(([m, a]) => pode(m, a)));
  const [carregados, setCarregados] = useState("");
  const [selReajuste, setSelReajuste] = useState<Set<string>>(new Set());
  const [reajustando, setReajustando] = useState(false);
  const [ultimoLote, setUltimoLote] = useState<LoteResumo | null>(null);
  const [recarga, setRecarga] = useState(0);
  const sujo = itensOk && assinatura(itens) !== carregados;

  // Os clientes da tabela (pedido de 07/12): escolhidos aqui, gravados junto com o Salvar. Ver pede ver clientes;
  // mudar pede editar a tabela e editar clientes (a rota confere de novo)
  const podeEditarTabela = !reqEditar || reqEditar.some(([m, a]) => pode(m, a));
  const podeVerClientes = pode("clientes", "visualizar");
  const podeEditarClientes = podeVerClientes && podeEditarTabela && pode("clientes", "editar");
  const [clientes, setClientes] = useState<ClienteDaTabela[]>([]);
  const [clientesCarregados, setClientesCarregados] = useState("");
  const [clientesOk, setClientesOk] = useState(false);
  const [criada, setCriada] = useState<string | null>(null);
  const [carregandoClientes, setCarregandoClientes] = useState(false);
  const mudouClientes = clientesOk && assinaturaClientes(clientes) !== clientesCarregados;

  // Frente F (item 1): regra automática, vigência, rascunho e os contratos da tabela (gravados junto, como os clientes;
  // ver pede ver contratos, mudar pede editar a tabela e editar contratos)
  const [regra, setRegra] = useState<RegraVigenciaEdit>(REGRA_VAZIA);
  const emRascunho = !item || item.rascunho === true;
  const podeVerContratos = pode("contratos", "visualizar");
  const podeEditarContratos = podeVerContratos && podeEditarTabela && pode("contratos", "editar");
  const [contratos, setContratos] = useState<ContratoDaTabela[]>([]);
  const [contratosCarregados, setContratosCarregados] = useState("");
  const [contratosOk, setContratosOk] = useState(false);
  const [carregandoContratos, setCarregandoContratos] = useState(false);
  const mudouContratos = contratosOk && assinaturaClientes(contratos) !== contratosCarregados;
  const mudouRegra = assinaturaRegra(regra) !== assinaturaRegra(regraVigenciaDoItem(item));

  // PJ4.2 (decisão 16): fechar com mudança não salva (nome, descrição, os preços ou os clientes) pergunta antes
  const mudouCabecalho = nome !== (item?.nome ?? "") || descricao !== ((item?.descricao as string | null) ?? "") || mudouRegra;
  const mudouAlgo = sujo || mudouCabecalho || mudouClientes || mudouContratos;
  const fechar = useFecharComPergunta(aberto && mudouAlgo, onFechar);

  useEffect(() => {
    if (!aberto) return;
    setContratos([]); setContratosCarregados(""); setContratosOk(!item);
    if (!item || !podeVerContratos) return;
    let cancelado = false;
    setCarregandoContratos(true);
    fetch(`/api/cadastros/tabelas-preco/${item.id}/contratos`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => { if (cancelado) return; const cs: ContratoDaTabela[] = Array.isArray(d?.contratos) ? d.contratos : []; setContratos(cs); setContratosCarregados(assinaturaClientes(cs)); setContratosOk(true); })
      .catch(() => { if (!cancelado) setErro("Não foi possível carregar os contratos da tabela."); })
      .finally(() => { if (!cancelado) setCarregandoContratos(false); });
    return () => { cancelado = true; };
  }, [aberto, item, podeVerContratos]);

  useEffect(() => {
    if (!aberto) return;
    setClientes([]); setClientesCarregados(""); setClientesOk(!item); setCriada(null);
    if (!item || !podeVerClientes) return;
    let cancelado = false;
    setCarregandoClientes(true);
    fetch(`/api/cadastros/tabelas-preco/${item.id}/clientes`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => { if (cancelado) return; const cs: ClienteDaTabela[] = Array.isArray(d?.clientes) ? d.clientes : []; setClientes(cs); setClientesCarregados(assinaturaClientes(cs)); setClientesOk(true); })
      .catch(() => { if (!cancelado) setErro("Não foi possível carregar os clientes da tabela."); })
      .finally(() => { if (!cancelado) setCarregandoClientes(false); });
    return () => { cancelado = true; };
  }, [aberto, item, podeVerClientes]);

  useEffect(() => {
    if (!aberto) return;
    setErro("");
    const base = item ?? copiaDe ?? null;
    setNome(item?.nome ?? (copiaDe ? `${copiaDe.nome} (cópia)` : "")); setDescricao((base?.descricao as string | null) ?? ""); setRegra(regraVigenciaDoItem(base));
    setItens([]); setItensOk(!base); setSelReajuste(new Set()); setUltimoLote(null); setCarregados(assinatura([])); setRecarga(0);
  }, [aberto, item, copiaDe]);

  // Os itens (a lista não os traz: busca o registro completo) e o último reajuste. `recarga`: depois de reajustar ou
  // desfazer, vêm de novo do servidor (nome e descrição digitados ficam)
  useEffect(() => {
    const base = item ?? copiaDe;
    if (!aberto || !base) return;
    let cancelado = false;
    setCarregando(true);
    fetch(`/api/cadastros/tabelas-preco/${base.id}`, { cache: "no-store" })
      .then(async (r) => { const d = await r.json().catch(() => null); if (cancelado) return; if (r.ok && d) { const lista = paraEdicao(d.itens).map((i) => (item ? i : { ...i, dbId: undefined })); setItens(lista); setCarregados(assinatura(lista)); setItensOk(true); } else setErro(d?.erro ?? "Não foi possível carregar os itens da tabela."); })
      .catch(() => { if (!cancelado) setErro("Sem conexão: os itens não foram carregados. Tente de novo."); })
      .finally(() => { if (!cancelado) setCarregando(false); });
    if (item && podeReajustar) {
      fetch(`/api/cadastros/tabelas-preco/${item.id}/reajustes`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null)).then((d) => { if (!cancelado) setUltimoLote(d?.ultimo ?? null); }).catch(() => {});
    }
    return () => { cancelado = true; };
  }, [aberto, item, copiaDe, recarga, podeReajustar]);

  const aposReajuste = () => { setReajustando(false); setRecarga((n) => n + 1); };
  const alternarReajuste = (dbId: string) => setSelReajuste((s) => { const n = new Set(s); if (n.has(dbId)) n.delete(dbId); else n.add(dbId); return n; });
  const idsReajuste = itens.filter((i) => i.dbId && selReajuste.has(i.dbId)).map((i) => i.dbId!);
  const dicaSujo = "Salve as alterações da tabela antes de reajustar ou desfazer: o reajuste vale sobre os preços gravados.";

  useEffect(() => {
    if (!aberto || catalogo.length) return;
    // Catálogo para ADICIONAR itens: só ativos (itens já na tabela trazem os próprios dados, mesmo inativos)
    // Falhou carregar (sessão, servidor, conexão): o seletor diz isso, em vez de "nada para adicionar"
    const lista = (url: string) => fetch(url).then((r) => (r.ok ? r.json() : Promise.reject())).catch(() => { setErroCatalogo(true); return []; });
    setErroCatalogo(false);
    Promise.all([
      lista("/api/cadastros/servicos?ativo=sim"),
      lista("/api/cadastros/produtos?ativo=sim"),
    ]).then(([s, p]) => setCatalogo([
      ...(Array.isArray(s) ? s : []).map((x: any) => ({ id: x.id, nome: x.nome, codigo: x.codigo ?? null, valorPadrao: x.valorPadrao ? Number(x.valorPadrao) : 0, kind: "SERVICO" as const })),
      ...(Array.isArray(p) ? p : []).map((x: any) => ({ id: x.id, nome: x.nome, codigo: x.codigo ?? null, valorPadrao: x.valorPadrao ? Number(x.valorPadrao) : 0, kind: "PRODUTO" as const })),
    ]));
  }, [aberto, catalogo.length, tentativaCatalogo]);

  /** Adiciona de uma vez os escolhidos (cada um com o preço padrão como valor fixo inicial) */
  function adicionarDoCatalogo(cs: CatalogoItem[]) {
    setItens((p) => {
      const ja = new Set(p.map((i) => i.catalogoId));
      return [...p, ...cs.filter((c) => !ja.has(c.id)).map((c) => ({
        _id: uid(), catalogoId: c.id, kind: c.kind, nome: c.nome, valorPadrao: c.valorPadrao, inativo: false,
        tipoPreco: "VALOR_FIXO" as const, valorFixo: String(c.valorPadrao || ""), descontoPercent: "",
      }))];
    });
  }
  const patch = (id: string, p: Partial<ItemEdit>) => setItens((arr) => arr.map((i) => (i._id === id ? { ...i, ...p } : i)));

  /** `rascunho`: true = guarda sem valer; false = publica; undefined = não mexe (tabela já publicada) */
  async function salvar(rascunho?: boolean) {
    if (!nome.trim()) { setErro("Informe o nome da tabela."); return; }
    const erroRegra = erroRegraVigencia(regra);
    if (erroRegra) { setErro(erroRegra); return; }
    if (!itensOk) { setErro("Os itens da tabela não carregaram: feche e abra de novo antes de salvar."); return; }
    setSalvando(true); setErro("");
    // `criada`: a tabela nova já foi gravada numa tentativa em que os clientes falharam; salvar de novo edita ela
    const r = await salvarCadastro("tabelas-preco", item?.id ?? criada, {
      // precosBloqueados/bloqueado vão sempre falsos: a trava agora é a regra do sistema + a permissão do perfil
      nome: nome.trim(), descricao: descricao.trim() || null, precosBloqueados: false,
      ...camposRegraVigencia(regra), ...(rascunho !== undefined && { rascunho }),
      itens: itens.map((i) => ({
        servicoId: i.kind === "SERVICO" ? i.catalogoId : null,
        produtoId: i.kind === "PRODUTO" ? i.catalogoId : null,
        tipoPreco: i.tipoPreco,
        valorFixo: i.tipoPreco === "VALOR_FIXO" ? i.valorFixo : null,
        descontoPercent: i.tipoPreco === "DESCONTO_PERCENTUAL" ? i.descontoPercent : null,
        bloqueado: false,
      })),
    });
    if (!r.ok) { setSalvando(false); setErro(r.erro); return; }
    // Os clientes depois da tabela (a tabela nova só tem id agora). Falhou: a tabela ficou salva e o editor
    // continua aberto com a lista, para tentar de novo
    if (podeEditarClientes && clientesOk && (mudouClientes || (!item && clientes.length))) {
      const tabelaId = (r.item as { id: string }).id;
      if (!item) setCriada(tabelaId);
      const rc = await fetch(`/api/cadastros/tabelas-preco/${tabelaId}/clientes`, {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clienteIds: clientes.map((c) => c.id) }),
      }).then(async (x) => ({ ok: x.ok, d: await x.json().catch(() => null) })).catch(() => ({ ok: false, d: null }));
      if (!rc.ok) { setSalvando(false); setErro(`Tabela salva, mas os clientes não: ${semPonto(rc.d?.erro ?? "sem conexão")}. Salve de novo.`); return; }
    }
    if (podeEditarContratos && contratosOk && (mudouContratos || (!item && contratos.length))) {
      const tabelaId = (r.item as { id: string }).id;
      if (!item) setCriada(tabelaId);
      const rc = await fetch(`/api/cadastros/tabelas-preco/${tabelaId}/contratos`, {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ contratoIds: contratos.map((c) => c.id) }),
      }).then(async (x) => ({ ok: x.ok, d: await x.json().catch(() => null) })).catch(() => ({ ok: false, d: null }));
      if (!rc.ok) { setSalvando(false); setErro(`Tabela salva, mas os contratos não: ${semPonto(rc.d?.erro ?? "sem conexão")}. Salve de novo.`); return; }
    }
    setSalvando(false);
    onSalvo(r.item);
  }

  return (
    <Drawer
      aberto={aberto} onFechar={onFechar} alteracoesNaoSalvas={mudouAlgo}
      titulo={item ? `Editar ${item.nome}` : "Nova tabela de preços"}
      largura="w-full sm:w-[62vw] sm:min-w-[560px] sm:max-w-[940px]"
      rodape={<>
        {/* No celular, com os dois botões do rascunho, o Cancelar fica no X do topo (os três não cabem numa linha) */}
        <Button type="button" variant="secondary" onClick={() => void fechar()} className={emRascunho ? "hidden sm:inline-flex" : undefined} data-cancelar-gaveta>Cancelar</Button>
        {emRascunho ? (<>
          <Button type="button" variant="secondary" loading={salvando} disabled={carregando} onClick={() => void salvar(true)} className="whitespace-nowrap" data-salvar-rascunho><FileText className="w-4 h-4 hidden sm:block" /> Salvar como rascunho</Button>
          <Button type="button" loading={salvando} disabled={carregando} onClick={() => void salvar(false)} className="whitespace-nowrap" data-publicar-tabela><Check className="w-4 h-4 hidden sm:block" /> Salvar e ativar</Button>
        </>) : (
          <Button type="button" loading={salvando} disabled={carregando} onClick={() => void salvar()}><Check className="w-4 h-4" /> Salvar</Button>
        )}
      </>}
    >
      <div className="space-y-4">
        {erro && <div role="alert" className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-3 py-2">{erro}</div>}
        {item && item.rascunho === true && item.ativo !== false && <p className="text-sm bg-atencao-claro border border-atencao/20 text-atencao-texto rounded-lg px-3 py-2" data-aviso-rascunho>Rascunho: a tabela ainda não vale para os clientes e contratos ligados. Ative quando estiver pronta.</p>}
        {item && item.ativo === false && <p className="text-sm bg-atencao-claro border border-atencao/20 text-atencao-texto rounded-lg px-3 py-2">Tabela inativa: os clientes ligados a ela usam os preços do catálogo até ela ser reativada.</p>}

        <SecaoRecolhivel titulo="Identificação">
          <div className="space-y-4">
            <FormField label="Nome da tabela de preços" required><Input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Contrato, Varejo" maxLength={120} /></FormField>
            <FormField label="Descrição"><Textarea value={descricao} onChange={(e) => setDescricao(e.target.value)} rows={2} /></FormField>
          </div>
        </SecaoRecolhivel>

        <RegraVigenciaTabela valor={regra} onMudar={setRegra} />

        {podeVerClientes && (
          <ClientesDaTabela tabelaId={item?.id ?? criada} clientes={clientes} onMudar={setClientes} podeEditar={podeEditarClientes && clientesOk} carregando={carregandoClientes} />
        )}
        {podeVerContratos && (
          <ContratosDaTabela tabelaId={item?.id ?? criada} contratos={contratos} onMudar={setContratos} podeEditar={podeEditarContratos && contratosOk} carregando={carregandoContratos} />
        )}

        <SecaoRecolhivel titulo="Itens da tabela">
          <div className="flex items-center justify-end gap-2 flex-wrap mb-2 empty:hidden">
            {podeReajustar && itensOk && itens.some((i) => i.dbId) && (
              <div className="flex items-center gap-2" data-acoes-reajuste>
                {sujo && <Dica texto={dicaSujo} rotulo="Reajuste" />}
                {ultimoLote && <DesfazerReajuste tabelaId={item!.id} lote={ultimoLote} disabled={sujo} onDesfeito={aposReajuste} />}
                <Button type="button" size="sm" variant="secondary" disabled={sujo} onClick={() => setReajustando(true)} data-reajustar-precos>
                  <Percent className="w-4 h-4" /> {idsReajuste.length ? `Reajustar selecionados (${idsReajuste.length})` : "Reajustar preços"}
                </Button>
              </div>
            )}
          </div>
          <SeletorCatalogo catalogo={catalogo} erroCatalogo={erroCatalogo} onTentar={() => setTentativaCatalogo((n) => n + 1)} jaAdicionados={itens.map((i) => i.catalogoId)} onAdicionar={adicionarDoCatalogo} />

          <div className="space-y-2 mt-3">
            {carregando && <p className="text-sm text-ink-subtle text-center py-4">Carregando itens…</p>}
            {!carregando && itens.length === 0 && ((camposRegraVigencia(regra).regraPercentual ?? camposRegraVigencia(regra).regraValor) != null
              ? <PrimeiraVez compacto frase="Nenhum item com preço próprio." texto="Vale a regra de ajuste para todo o catálogo." />
              : <PrimeiraVez compacto frase="Nenhum item." texto="Pesquise um serviço ou produto acima." />)}
            {itens.map((it) => {
              const valorFinal = calcularValorFinalTabela(it.tipoPreco, it.valorFixo === "" ? 0 : Number(it.valorFixo), it.descontoPercent === "" ? 0 : Number(it.descontoPercent), it.valorPadrao);
              return (
                <div key={it._id} className="border border-surface-border rounded-lg p-3 bg-white space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 min-w-0 flex-wrap">
                      {podeReajustar && it.dbId && (
                        <input type="checkbox" className="w-4 h-4" checked={selReajuste.has(it.dbId)} onChange={() => alternarReajuste(it.dbId!)}
                          aria-label={`Selecionar ${it.nome} para o reajuste`} data-sel-reajuste={it.dbId} />
                      )}
                      <span className={cn("text-[10px] font-semibold px-1.5 py-0.5 rounded", it.kind === "SERVICO" ? "bg-primary-50 text-primary-700" : "bg-acento-claro text-acento-hover")}>{it.kind === "SERVICO" ? "Serviço" : "Produto"}</span>
                      <span className="text-sm font-medium text-ink truncate">{it.nome}</span>
                      {it.inativo && <span className="text-[10px] font-semibold bg-atencao-claro text-atencao-texto px-1.5 py-0.5 rounded" title="Inativo no catálogo: o preço continua valendo nesta tabela">inativo</span>}
                      <span className="text-xs text-ink-subtle">(padrão {formatarMoeda(it.valorPadrao)})</span>
                    </div>
                    <button type="button" onClick={() => setItens((a) => a.filter((x) => x._id !== it._id))} className="p-1.5 text-ink-muted hover:text-atrasado" aria-label={`Tirar ${it.nome} da tabela`}><Trash2 className="w-3.5 h-3.5" /></button>
                  </div>
                  <FormGrid cols={3}>
                    <FormField label="Tipo de preço">
                      <Select value={it.tipoPreco} onChange={(e) => patch(it._id, { tipoPreco: e.target.value as ItemEdit["tipoPreco"] })}>
                        <option value="VALOR_FIXO">Valor fixo</option>
                        <option value="DESCONTO_PERCENTUAL">Desconto percentual</option>
                      </Select>
                    </FormField>
                    {it.tipoPreco === "VALOR_FIXO" ? (
                      <FormField label="Valor (R$)"><Input type="number" min="0" step="0.01" value={it.valorFixo} onChange={(e) => patch(it._id, { valorFixo: e.target.value })} /></FormField>
                    ) : (
                      <FormField label="Desconto (%)"><Input type="number" min="0" max="100" step="0.01" value={it.descontoPercent} onChange={(e) => patch(it._id, { descontoPercent: e.target.value })} /></FormField>
                    )}
                    <FormField label="Valor final">
                      <div className="input-base bg-surface-alt font-semibold text-success-700 flex items-center">{formatarMoeda(valorFinal)}</div>
                    </FormField>
                  </FormGrid>
                </div>
              );
            })}
          </div>
        </SecaoRecolhivel>
      </div>
      {podeReajustar && item && (
        <ModalReajuste aberto={reajustando} tabelaId={item.id} itemIds={idsReajuste} onFechar={() => setReajustando(false)} onAplicado={() => { setSelReajuste(new Set()); aposReajuste(); }} />
      )}
    </Drawer>
  );
}

/**
 * Escolher serviços e produtos para a tabela: busca + tipo, uma caixa por linha e "Selecionar todos" do filtro
 * atual; "Adicionar selecionados" põe todos de uma vez (lib/tabela-preco-selecao).
 */
function SeletorCatalogo({ catalogo, erroCatalogo = false, onTentar, jaAdicionados, onAdicionar }: { catalogo: CatalogoItem[]; erroCatalogo?: boolean; onTentar: () => void; jaAdicionados: string[]; onAdicionar: (cs: CatalogoItem[]) => void }) {
  const [q, setQ] = useState("");
  const [tipo, setTipo] = useState<FiltroTipo>("TODOS");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const jaNaTabela = useMemo(() => new Set(jaAdicionados), [jaAdicionados]);
  const visiveis = useMemo(() => filtrarCatalogo(catalogo, { q, tipo, jaNaTabela }), [catalogo, q, tipo, jaNaTabela]);
  const todos = estadoDeTodos(sel, visiveis);
  const marcados = escolhidos(catalogo, sel, jaNaTabela);
  const alternar = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  function adicionar() {
    if (!marcados.length) return;
    onAdicionar(marcados);
    setSel(new Set());
  }
  return (
    <div className="border border-surface-border rounded-lg" data-seletor-catalogo>
      <div className="flex flex-col sm:flex-row gap-2 p-2 border-b border-surface-border bg-surface-alt/40">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-subtle pointer-events-none" />
          <input
            value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filtrar por nome ou código" aria-label="Filtrar serviços e produtos"
            className="w-full bg-white border border-surface-border rounded-lg pl-9 pr-3 py-2 text-sm text-ink placeholder:text-ink-subtle focus:outline-none focus:border-primary-500 focus:ring-4 focus:ring-primary-500/10"
          />
        </div>
        <Select value={tipo} onChange={(e) => setTipo(e.target.value as FiltroTipo)} aria-label="Tipo" className="sm:w-40" data-filtro-tipo>
          <option value="TODOS">Serviços e produtos</option>
          <option value="SERVICO">Só serviços</option>
          <option value="PRODUTO">Só produtos</option>
        </Select>
      </div>
      <label className="flex items-center gap-2 px-3 min-h-[44px] border-b border-surface-border text-sm font-medium text-ink cursor-pointer">
        <input
          type="checkbox" className="w-4 h-4" data-selecionar-todos disabled={!visiveis.length}
          checked={todos === "todos"} ref={(el) => { if (el) el.indeterminate = todos === "alguns"; }}
          onChange={() => setSel((s) => alternarTodos(s, visiveis))}
        />
        Selecionar todos{q || tipo !== "TODOS" ? " do filtro" : ""} ({visiveis.length})
      </label>
      <ul className="max-h-64 overflow-y-auto divide-y divide-surface-border" data-lista-catalogo>
        {!visiveis.length && (erroCatalogo
          ? <li><ErroAoCarregar compacto oque="o catálogo" onTentar={onTentar} data-erro-catalogo /></li>
          : <li><SemResultado compacto frase="Nada para adicionar com este filtro." onLimpar={() => { setQ(""); setTipo("TODOS"); }} /></li>)}
        {visiveis.map((c) => (
          <li key={c.id}>
            <label className="flex items-center gap-2 px-3 min-h-[44px] cursor-pointer hover:bg-primary-50" data-opcao-catalogo={c.id}>
              <input type="checkbox" className="w-4 h-4" checked={sel.has(c.id)} onChange={() => alternar(c.id)} />
              <span className={cn("text-[10px] font-semibold px-1.5 py-0.5 rounded", c.kind === "SERVICO" ? "bg-primary-50 text-primary-700" : "bg-acento-claro text-acento-hover")}>{c.kind === "SERVICO" ? "Serviço" : "Produto"}</span>
              <span className="text-sm text-ink truncate flex-1">{c.nome}</span>
              <span className="text-xs font-mono text-ink-muted shrink-0">{formatarMoeda(c.valorPadrao)}</span>
            </label>
          </li>
        ))}
      </ul>
      <div className="flex items-center justify-between gap-2 px-3 py-2 border-t border-surface-border">
        <span className="text-xs text-ink-muted" data-contagem-selecionados>{marcados.length ? `${marcados.length} selecionado${marcados.length > 1 ? "s" : ""}` : "Nenhum selecionado"}</span>
        <Button type="button" size="sm" disabled={!marcados.length} onClick={adicionar} data-adicionar-selecionados>
          <Plus className="w-4 h-4" /> Adicionar selecionados
        </Button>
      </div>
    </div>
  );
}
