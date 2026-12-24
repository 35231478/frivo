"use client";

import { numeroDigitado } from "@/lib/forms/erros";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, FileText, Percent } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/ui/form-field";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { SecaoRecolhivel } from "@/components/ui/secao-recolhivel";
import { Drawer } from "@/components/ui/drawer";
import { useFecharComPergunta } from "@/components/ui/fechar-com-pergunta";
import { salvarCadastro, type EditorCadastroProps } from "@/components/cadastros/cadastro-padrao";
import { carregarCatalogo, itensParaEdicao, ItensTabelaPreco, type CatalogoItem, type ItemEdit } from "@/components/cadastros/editores/itens-tabela-preco";
import { podeVerCustoDeCompra } from "@/lib/estoque/custo-acesso";
import { regraDaTabela } from "@/lib/precos/tabela-vigente";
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

/** O item como a rota recebe */
const paraGravar = (i: ItemEdit) => ({
  servicoId: i.kind === "SERVICO" ? i.catalogoId : null,
  produtoId: i.kind === "PRODUTO" ? i.catalogoId : null,
  tipoPreco: i.tipoPreco,
  valorFixo: i.tipoPreco === "VALOR_FIXO" ? i.valorFixo : null,
  descontoPercent: i.tipoPreco === "DESCONTO_PERCENTUAL" ? i.descontoPercent : null,
  bloqueado: false,
});
/** Os preços dos itens, para saber se a lista mudou desde que carregou (o reajuste exige a tabela salva) */
const assinatura = (itens: ItemEdit[]) => JSON.stringify(itens.map((i) => [i.catalogoId, i.tipoPreco, numeroDigitado(i.valorFixo) ?? i.valorFixo, numeroDigitado(i.descontoPercent) ?? i.descontoPercent]));

/**
 * Editor de tabela de preços (CadastroPadrao › tabelas-preco): nome, descrição e os itens (adicionados em massa).
 * D4 (05/12): sem o campo Tipo (não mandado: a tabela nova grava o padrão da coluna; a edição não mexe no gravado).
 * Em tela cheia, como no Conta Azul: os itens ficam numa tabela só (itens-tabela-preco). `copiaDe` = clonar: a tabela
 * nova vem com a descrição, a regra e os preços da outra; o nome, a vigência, os clientes e os contratos, não.
 * Grava pela rota genérica; o valor final de cada item é recalculado no servidor. Não há mais "bloquear preço"
 * aqui: o preço que vem da tabela fica SEMPRE travado no orçamento e na OS, e quem pode mudar é decidido pela
 * permissão "Alterar preço de tabela" do perfil (lib/precos/trava-tabela).
 *
 * Frente F (item 1): regra automática (% sobre o catálogo para os itens sem linha), vigência, rascunho (a tabela nova
 * pode ser guardada sem valer: "Salvar rascunho" / "Salvar e ativar") e os contratos da tabela (lib/precos/tabela-vigente).
 */
export function EditorTabelaPreco({ item, aberto, onFechar, onSalvo, copiaDe = null }: EditorCadastroProps) {
  const [catalogo, setCatalogo] = useState<CatalogoItem[]>([]);
  const [erroCatalogo, setErroCatalogo] = useState(false);
  const [tentativaCatalogo, setTentativaCatalogo] = useState(0);
  const [nome, setNome] = useState("");
  const [descricao, setDescricao] = useState("");
  const [itens, setItens] = useState<ItemEdit[]>([]);
  const [abertos, setAbertos] = useState<ItemEdit[]>([]);
  const erros = useErrosDoFormulario();
  const { limparTudo, definirGeral, focar } = erros;
  const setErro = useCallback((m: string) => { definirGeral(m); if (m) focar(); }, [definirGeral, focar]);
  const [salvando, setSalvando] = useState(false);

  const [carregando, setCarregando] = useState(false);
  // Só grava os itens depois de carregá-los: salvar com a lista vazia apagaria os preços da tabela
  const [itensOk, setItensOk] = useState(false);

  // Reajuste em massa (lib/precos/reajuste-tabela): só na tabela já criada, para quem edita tabela de preço
  const { pode } = usePermissoes();
  const veCusto = podeVerCustoDeCompra(pode);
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
  const [clientesAbertos, setClientesAbertos] = useState<string[]>([]);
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
  const [contratosAbertos, setContratosAbertos] = useState<string[]>([]);
  const [contratosCarregados, setContratosCarregados] = useState("");
  const [contratosOk, setContratosOk] = useState(false);
  const [carregandoContratos, setCarregandoContratos] = useState(false);
  const mudouContratos = contratosOk && assinaturaClientes(contratos) !== contratosCarregados;
  const regraInicial = useMemo(() => (item || !copiaDe ? regraVigenciaDoItem(item) : { ...regraVigenciaDoItem(copiaDe), inicio: "", fim: "" }), [item, copiaDe]);
  const mudouRegra = assinaturaRegra(regra) !== assinaturaRegra(regraInicial);
  const camposRegra = camposRegraVigencia(regra);
  const regraAtual = regraDaTabela(camposRegra);

  // PJ4.2 (decisão 16): fechar com mudança não salva (nome, descrição, os preços ou os clientes) pergunta antes
  const mudouCabecalho = nome !== (item?.nome ?? "") || descricao !== (((item ?? copiaDe)?.descricao as string | null) ?? "") || mudouRegra;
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
      .then((d) => { if (cancelado) return; const cs: ContratoDaTabela[] = Array.isArray(d?.contratos) ? d.contratos : []; setContratos(cs); setContratosAbertos(cs.map((c) => c.id)); setContratosCarregados(assinaturaClientes(cs)); setContratosOk(true); })
      .catch(() => { if (!cancelado) setErro("Não foi possível carregar os contratos da tabela. Tente de novo."); })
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
      .then((d) => { if (cancelado) return; const cs: ClienteDaTabela[] = Array.isArray(d?.clientes) ? d.clientes : []; setClientes(cs); setClientesAbertos(cs.map((c) => c.id)); setClientesCarregados(assinaturaClientes(cs)); setClientesOk(true); })
      .catch(() => { if (!cancelado) setErro("Não foi possível carregar os clientes da tabela. Tente de novo."); })
      .finally(() => { if (!cancelado) setCarregandoClientes(false); });
    return () => { cancelado = true; };
  }, [aberto, item, podeVerClientes]);

  useEffect(() => {
    if (!aberto) return;
    setErro("");
    setNome(item?.nome ?? (copiaDe ? `${copiaDe.nome} (cópia)` : "")); setDescricao(((item ?? copiaDe)?.descricao as string | null) ?? ""); setRegra(regraInicial);
    setItens([]); setItensOk(!item && !copiaDe); setSelReajuste(new Set()); setUltimoLote(null); setCarregados(assinatura([])); setRecarga(0);
  }, [aberto, item, copiaDe, regraInicial]);

  // Os itens (a lista não os traz: busca o registro completo) e o último reajuste. `recarga`: depois de reajustar ou
  // desfazer, vêm de novo do servidor (nome e descrição digitados ficam)
  useEffect(() => {
    const id = item?.id ?? copiaDe?.id;
    if (!aberto || !id) return;
    let cancelado = false;
    setCarregando(true);
    fetch(`/api/cadastros/tabelas-preco/${id}`, { cache: "no-store" })
      .then(async (r) => { const d = await r.json().catch(() => null); if (cancelado) return; if (r.ok && d) { const lista = itensParaEdicao(d.itens).map((i) => (item ? i : { ...i, dbId: undefined })); setItens(lista); setAbertos(lista); setCarregados(assinatura(lista)); setItensOk(true); } else setErro(d?.erro ?? "Não foi possível carregar os itens da tabela. Tente de novo."); })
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
    // Só os ativos (itens já na tabela trazem os próprios dados, mesmo inativos). Falhou carregar: a tela diz isso
    let vivo = true;
    void carregarCatalogo(veCusto).then((c) => { if (!vivo) return; setCatalogo(c.itens); setErroCatalogo(c.erro); });
    return () => { vivo = false; };
  }, [aberto, catalogo.length, veCusto, tentativaCatalogo]);

  /** `rascunho`: true = guarda sem valer; false = publica; undefined = não mexe (tabela já publicada) */
  async function salvar(rascunho?: boolean) {
    if (!erros.validar(nome.trim() ? {} : { nome: "Informe o nome da tabela." })) return;
    const erroRegra = erroRegraVigencia(regra);
    if (erroRegra) { setErro(erroRegra); return; }
    if (!itensOk) { setErro("Os itens da tabela não carregaram: feche e abra de novo antes de salvar."); return; }
    setSalvando(true); limparTudo();
    // `criada`: a tabela nova já foi gravada numa tentativa em que os clientes falharam; salvar de novo edita ela
    const r = await salvarCadastro("tabelas-preco", item?.id ?? criada, {
      // precosBloqueados/bloqueado vão sempre falsos: a trava agora é a regra do sistema + a permissão do perfil
      nome: nome.trim(), descricao: descricao.trim() || null, precosBloqueados: false,
      ...camposRegra, ...(rascunho !== undefined && { rascunho }),
      itens: itens.map(paraGravar),
      // Como a lista estava ao abrir: o preço que outra pessoa mudou enquanto isso continua (lib/precos/juntar-itens)
      ...(item && { itensAntes: abertos.map(paraGravar) }),
    }, item);
    if (!r.ok) { setSalvando(false); erros.erroDaApi(r); return; }
    // Os clientes depois da tabela (a tabela nova só tem id agora). Falhou: a tabela ficou salva e o editor
    // continua aberto com a lista, para tentar de novo
    if (podeEditarClientes && clientesOk && (mudouClientes || (!item && clientes.length))) {
      const tabelaId = (r.item as { id: string }).id;
      if (!item) setCriada(tabelaId);
      const rc = await fetch(`/api/cadastros/tabelas-preco/${tabelaId}/clientes`, {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clienteIds: clientes.map((c) => c.id), ...(item && { clienteIdsAntes: clientesAbertos }) }),
      }).then(async (x) => ({ ok: x.ok, d: await x.json().catch(() => null) })).catch(() => ({ ok: false, d: null }));
      if (!rc.ok) { setSalvando(false); setErro(`Tabela salva, mas os clientes não: ${semPonto(rc.d?.erro ?? "sem conexão")}. Salve de novo.`); return; }
    }
    if (podeEditarContratos && contratosOk && (mudouContratos || (!item && contratos.length))) {
      const tabelaId = (r.item as { id: string }).id;
      if (!item) setCriada(tabelaId);
      const rc = await fetch(`/api/cadastros/tabelas-preco/${tabelaId}/contratos`, {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ contratoIds: contratos.map((c) => c.id), ...(item && { contratoIdsAntes: contratosAbertos }) }),
      }).then(async (x) => ({ ok: x.ok, d: await x.json().catch(() => null) })).catch(() => ({ ok: false, d: null }));
      if (!rc.ok) { setSalvando(false); setErro(`Tabela salva, mas os contratos não: ${semPonto(rc.d?.erro ?? "sem conexão")}. Salve de novo.`); return; }
    }
    setSalvando(false);
    onSalvo(r.item);
  }

  return (
    <Drawer
      aberto={aberto} onFechar={onFechar} alteracoesNaoSalvas={mudouAlgo}
      titulo={item ? `Editar ${item.nome}` : copiaDe ? `Clonar ${copiaDe.nome}` : "Nova tabela de preços"}
      telaCheia
      rodape={<>
        {/* No celular, com os dois botões do rascunho, o Cancelar fica no X do topo (os três não cabem numa linha) */}
        <Button type="button" variant="secondary" onClick={() => void fechar()} className={emRascunho ? "hidden sm:inline-flex mr-auto" : "mr-auto"} data-cancelar-gaveta>Cancelar</Button>
        {emRascunho ? (<>
          <Button type="button" variant="secondary" loading={salvando} disabled={carregando} onClick={() => void salvar(true)} className="whitespace-nowrap" data-salvar-rascunho><FileText className="w-4 h-4 hidden sm:block" /> Salvar como rascunho</Button>
          <Button type="button" loading={salvando} disabled={carregando} onClick={() => void salvar(false)} className="whitespace-nowrap" data-publicar-tabela><Check className="w-4 h-4 hidden sm:block" /> Salvar e ativar</Button>
        </>) : (
          <Button type="button" loading={salvando} disabled={carregando} onClick={() => void salvar()}><Check className="w-4 h-4" /> Salvar</Button>
        )}
      </>}
    >
      <ErrosDoFormulario valor={erros}>
      <div ref={erros.ref} className="space-y-4">
        <ResumoDeErros />
        {item && item.rascunho === true && item.ativo !== false && <p className="text-sm bg-atencao-claro border border-atencao/20 text-atencao-texto rounded-lg px-3 py-2" data-aviso-rascunho>Rascunho: a tabela ainda não vale para os clientes e contratos ligados. Ative quando estiver pronta.</p>}
        {item && item.ativo === false && <p className="text-sm bg-atencao-claro border border-atencao/20 text-atencao-texto rounded-lg px-3 py-2">Tabela inativa: os clientes ligados a ela usam os preços do catálogo até ela ser reativada.</p>}

        <SecaoRecolhivel titulo="Identificação">
          <div className="space-y-4">
            <FormField label="Nome da tabela de preços" name="nome" required><Input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Contrato, Varejo" maxLength={120} /></FormField>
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
          <ItensTabelaPreco
            catalogo={catalogo} erroCatalogo={erroCatalogo} onTentarCatalogo={() => setTentativaCatalogo((n) => n + 1)} itens={itens} onMudar={setItens} regra={regraAtual} veCusto={veCusto} carregando={carregando}
            selecao={podeReajustar && itens.some((i) => i.dbId) ? { marcados: selReajuste, alternar: alternarReajuste } : undefined}
            acoes={podeReajustar && itensOk && itens.some((i) => i.dbId) && (
              <div className="flex items-center gap-2" data-acoes-reajuste>
                {sujo && <Dica texto={dicaSujo} rotulo="Reajuste" />}
                {ultimoLote && <DesfazerReajuste tabelaId={item!.id} lote={ultimoLote} disabled={sujo} onDesfeito={aposReajuste} />}
                <Button type="button" size="sm" variant="secondary" disabled={sujo} onClick={() => setReajustando(true)} data-reajustar-precos>
                  <Percent className="w-4 h-4" /> {idsReajuste.length ? `Reajustar selecionados (${idsReajuste.length})` : "Reajustar preços"}
                </Button>
              </div>
            )}
          />
        </SecaoRecolhivel>
      </div>
      </ErrosDoFormulario>
      {podeReajustar && item && (
        <ModalReajuste aberto={reajustando} tabelaId={item.id} itemIds={idsReajuste} onFechar={() => setReajustando(false)} onAplicado={() => { setSelReajuste(new Set()); aposReajuste(); }} />
      )}
    </Drawer>
  );
}
