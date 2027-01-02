"use client";

import { useCallback, useMemo, useState } from "react";
import { servicosVendidos } from "@/lib/servicos/tipo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField, FormGrid } from "@/components/ui/form-field";
import { SeletorCadastro, useCadastro } from "@/components/cadastros/seletor-cadastro";
import { CampoNumero } from "@/components/orcamento/itens-tabela";
import { EditarNoContexto, FaixaDaEdicao, type EdicaoDoSelecionado } from "@/components/ui/select-cadastro-rapido";
import { motivoDaLinhaDaOs, motivoDaTrava, numeroDoCampo, numeroParaCampo, rotuloDaEdicao, type SituacaoDoRegistro } from "@/lib/edicao-contexto";
import { MateriaisLinha } from "@/components/orcamento/materiais-linha";
import { useTabelaPrecoCliente } from "@/hooks/use-tabela-preco-cliente";
import { filtroDoCliente } from "@/lib/precos/catalogo-cliente";
import { partesItemDocumento } from "@/lib/orcamentos/proposta";
import type { ItemCadastro } from "@/lib/cadastros/opcoes";
import { quantidadeDaLinha, totalDoUnitario } from "@/lib/orcamentos/calculo";
import { materiaisDaLinha } from "@/lib/orcamentos/metros-linha";
import { valorDaLinha, type CobrancaMateriais, type MaterialOrcamento } from "@/lib/orcamentos/materiais";
import { linhasComFaixas } from "@/lib/orcamentos/grupos";
import { listaDeNomes } from "@/lib/orcamentos/equipamentos-do-item";
import { textoQtdMateriais, unitarioParaEdicao } from "@/lib/os/materiais";
import { cn, formatarMoeda } from "@/lib/utils";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { itensComPrecoDeTabelaAlterado } from "@/lib/precos/trava-tabela";
import { AirVent, Plus, X, Check, CheckCircle, Lock, Trash2, Package, Wrench } from "lucide-react";
import { MaterialCampoConferir } from "@/components/os/material-campo-conferir";
import { MateriaisDoContrato } from "@/components/os/materiais-do-contrato";
import { UsadoEmCampo, useUsadoEmCampo } from "@/components/os/usado-em-campo";
import type { ModoMateriaisCampo } from "@/lib/contratos/materiais-campo";
import { ETIQUETA_CAMPO, travaDoCampo } from "@/lib/os/material-campo-cobranca";
import { confirmar } from "@/components/ui/avisos";
import { PrimeiraVez } from "@/components/ui/sem-dado";
import { formatarQtd } from "@/lib/estoque/regras";
import { textoQuantidade, type ProdutoComUso } from "@/lib/estoque/unidade-uso";
import { avisoQuantidadeDoItem } from "@/lib/os/quantidade-item";

type Tipo = "SERVICO" | "PRODUTO";
interface ItemOs {
  id: string; descricao: string; quantidade: unknown; valorUnitario: unknown; valorTotal: unknown; executado: boolean;
  tipo?: Tipo | null; servicoId?: string | null; produtoId?: string | null; orcamentoServicoId?: string | null;
  valorBase?: unknown; ajusteMateriais?: unknown; valorManual?: boolean | null; materialId?: string | null;
  /** Parte 3: metros de linha */
  metrosLinha?: unknown; metrosPadrao?: unknown; valorMetroAdicional?: unknown;
  materiais?: (MaterialOrcamento & { id: string })[] | null; material?: { osItemId: string } | null;
  pecas?: ItemOs[];
  /** Leva I.2: veio do material lançado em campo ("Cobrado à parte") e se ainda espera a conferência */
  materialCampoId?: string | null; conferirCampo?: boolean | null;
  /** Grupo opcional, copiado do orçamento (lib/orcamentos/grupos) */
  pavimento?: string | null; ambiente?: string | null; ordem?: number | null;
  /** Equipamentos da linha, copiados do orçamento */
  equipamentoIds?: string[] | null;
}
/** O item em edição (novo ou existente): o unitário é o BASE quando há materiais */
interface Edicao {
  id?: string; tipo: Tipo; servicoId: string | null; produtoId: string | null; descricao: string; quantidade: number; valorUnitario: number; valorTotal?: number | null; valorManual: boolean; materiais?: MaterialOrcamento[]; origemPreco?: string;
  /** Parte 3: metros de linha (nulos = sem metros) */
  metrosLinha?: number | null; metrosPadrao?: number | null; valorMetroAdicional?: number | null;
  /** Preço da tabela do cliente (lib/precos/trava-tabela): travado sem a permissão; com ela, mudar pede motivo */
  valorTabela?: number; motivoPrecoTabela?: string;
  /** O servidor pediu o motivo (preço de tabela alterado num item já salvo) */
  pedeMotivo?: boolean;
}

const num = (v: unknown) => Number(v ?? 0) || 0;
const uid = () => Math.random().toString(36).slice(2);
/** O que identifica a edição da linha: USO — vale só nesta OS, o catálogo não muda */
const ALVO_LINHA = "este item da OS";

/**
 * Itens da OS (aba Comercial). E3.3b: além da linha livre, serviço e produto do catálogo com o preço do cliente; o
 * serviço com composição entra com o painel "Materiais e peças" (kit explodido, snapshot editável): material incluso
 * ajusta a linha do serviço; peça vira item PRODUTO derivado, cobrado à parte. Item que veio do orçamento aprovado é
 * só leitura (como sempre), com o snapshot copiado à vista. Marcar executado continua igual. Sem baixa de estoque.
 *
 * Leva 2 da padronização — a linha é USO: o lápis abre "Editando este item da OS" (descrição, quantidade e o
 * preço aplicado NESTA OS; o catálogo nunca muda). Registro fechado (OS assinada pelo cliente, faturada ou com
 * nota) trava as linhas: cadeado com o motivo no ⓘ, e nada entra nem sai. O servidor confere de novo.
 */
export function OsOrcamento({ osId, itens: iniciais, clienteId = null, contratoId = null, situacao = null, verCusto = false, regraMateriais = null, modoMateriaisCampo = null, podeFaturarMateriais = false, materiaisAFaturar = 0, soTipo = null, onIrMovimentacoes, onMudou, nomesEquipamentos = {} }: {
  /**
   * OS igual ao Field (parte 4): a aba Serviços e a aba Produtos mostram só o seu tipo, com o cabeçalho do Field
   * ("Serviços (n)" e o botão de adicionar), a lista vazia com o zero e o total no rodapé. Sem ele, a lista de antes.
   */
  soTipo?: Tipo | null;
  /** Frente F (item 1): o contrato da OS; a tabela de preço dele vale no lugar da do cliente */
  contratoId?: string | null;
  /** Leva à aba Movimentações, onde fica o material lançado em campo */
  onIrMovimentacoes?: () => void;
  /** Id → nome dos equipamentos das linhas (o excluído não vem) */
  nomesEquipamentos?: Record<string, string>;
  /** Gravou algo: a tela recarrega os dados (a outra aba abre com os itens novos, como a peça que veio do serviço) */
  onMudou?: () => void;
  /** "Cobrança à parte": materiais conferidos ainda não faturados */
  materiaisAFaturar?: number;
  /** PJ4.2 (item 17): a opção do contrato da OS para o material de campo (null = sem contrato ou "como antes") */
  modoMateriaisCampo?: ModoMateriaisCampo | null;
  /** Financeiro › Medições: pode pedir a fatura dos materiais ("Cobrança à parte") */
  podeFaturarMateriais?: boolean;
  osId: string; itens: ItemOs[]; clienteId?: string | null;
  /** "Orçamento E2": regra de cobrança dos materiais da OS (A_PARTE: o Material também vira item com valor) */
  regraMateriais?: CobrancaMateriais | null;
  /** Custo na OS: mostra o custo dos materiais (só quem pode ver custo de compra; o servidor decide e nem manda) */
  verCusto?: boolean;
  /** A situação da OS para a trava de registro fechado (lib/edicao-contexto › situacaoDaOs) */
  situacao?: SituacaoDoRegistro | null;
}) {
  const fechada = motivoDaTrava(situacao);
  // RBAC: quem não edita OS vê os itens, sem lápis, lixeira nem "novo item" (o servidor recusa de qualquer jeito)
  const { pode } = usePermissoes();
  const podeEditar = pode("ordens", "editar");
  // Preço que vem da tabela do cliente: travado; com "Alterar preço de tabela", editável com motivo
  const podeAlterarPrecoTabela = pode("orcamentos", "alterarPrecoTabela");
  const [itens, setItens] = useState<ItemOs[]>(iniciais);
  const [edicao, setEdicao] = useState<Edicao | null>(null);
  const [modo, setModo] = useState<"livre" | "servico" | "produto" | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const produtos = useCadastro<ItemCadastro>("produtos");
  // A tabela de preço do cliente (a mesma do orçamento, hooks/use-tabela-preco-cliente): o item que está nela tem o
  // preço travado ao editar; e (Anotações 03/12) os seletores oferecem só o que o cliente pode ver — sem tabela, o
  // catálogo geral; com tabela, os dela primeiro; exclusivo de outra tabela, nunca (lib/precos/catalogo-cliente)
  const { tabela: tabelaCliente, tabelaId: tabelaDoClienteId } = useTabelaPrecoCliente(clienteId, contratoId);
  const tabela = tabelaCliente?.itens ?? null;
  const naTabela = (i: { servicoId?: string | null; produtoId?: string | null }) => {
    const id = i.servicoId ?? i.produtoId;
    return !!(id && tabela?.[id]);
  };
  const doCliente = useMemo(() => filtroDoCliente(tabelaDoClienteId, tabela), [tabelaDoClienteId, tabela]);
  const servicoDoCliente = useCallback((itens: ItemCadastro[], atual: string | null | undefined) => doCliente(servicosVendidos(itens), atual), [doCliente]);

  const total = itens.reduce((acc, i) => acc + num(i.valorTotal), 0);
  const totalExecutado = itens.filter((i) => i.executado).reduce((acc, i) => acc + num(i.valorTotal), 0);
  const totalServicos = itens.filter((i) => (i.tipo ?? "SERVICO") === "SERVICO").reduce((acc, i) => acc + num(i.valorTotal), 0);
  const totalProdutos = total - totalServicos;
  // Leva I.2: o material de campo a conferir (quem edita a OS confere; faturada ou com nota, só a lista)
  const aConferir = itens.filter((i) => i.conferirCampo);
  const podeConferir = podeEditar && !travaDoCampo(situacao);
  const conferido = (itemId: string, item: Record<string, unknown> | null) =>
    setItens((prev) => (item ? prev.map((i) => (i.id === itemId ? { ...i, ...item } : i)) : prev.filter((i) => i.id !== itemId)));
  // Aba Produtos: o que foi usado em campo aparece à parte; enquanto carrega, a aba ainda não diz que está vazia
  const usado = useUsadoEmCampo(osId, soTipo === "PRODUTO");
  const temUsado = !!usado.linhas?.length;
  const cobrados = useMemo(() => new Set(itens.flatMap((i) => (i.materialCampoId ? [i.materialCampoId] : []))), [itens]);
  const nomeDoServico = useMemo(() => new Map(itens.map((i) => [i.id, i.descricao])), [itens]);

  async function chamar(url: string, init: RequestInit) {
    setSalvando(true); setErro("");
    try {
      const res = await fetch(url, { headers: { "Content-Type": "application/json" }, ...init });
      const d = await res.json().catch(() => null);
      if (!res.ok) {
        setErro(d?.erro ?? "Não foi possível salvar. Tente de novo.");
        // Faltou o motivo do preço de tabela: o formulário passa a pedir
        if (d?.precoTabela && res.status === 400) setEdicao((a) => (a ? { ...a, pedeMotivo: true } : a));
        return null;
      }
      onMudou?.();
      return d;
    } catch { setErro("Sem conexão. Tente de novo."); return null; } finally { setSalvando(false); }
  }
  const corpo = (e: Edicao) => ({
    tipo: e.tipo, servicoId: e.servicoId, produtoId: e.produtoId, descricao: e.descricao.trim(), quantidade: e.quantidade, valorUnitario: e.valorUnitario,
    ...(e.motivoPrecoTabela?.trim() ? { motivoPrecoTabela: e.motivoPrecoTabela.trim() } : {}),
    ...(e.materiais?.length ? { valorTotal: valorDaLinha(e, regraMateriais).valorTotal, valorManual: e.valorManual, materiais: e.materiais.map(({ id: _id, ...m }) => ({ ...m, kitNome: m.kitNome ?? null, custoUnit: m.custoUnit ?? null })), metrosLinha: e.metrosLinha ?? null, metrosPadrao: e.metrosPadrao ?? null, valorMetroAdicional: e.valorMetroAdicional ?? null } : {}),
  });
  /** Resposta do servidor (item + peças derivadas) → lista: substitui o item e as peças dele */
  const aplicar = (d: ItemOs & { pecas?: ItemOs[] }, idAntigo?: string) => {
    const { pecas = [], ...item } = d;
    setItens((prev) => {
      const sem = prev.filter((i) => i.id !== (idAntigo ?? item.id) && i.material?.osItemId !== (idAntigo ?? item.id));
      const idx = idAntigo ? prev.findIndex((i) => i.id === idAntigo) : -1;
      const novos = [item, ...pecas];
      if (idx < 0) return [...sem, ...novos];
      const pos = sem.findIndex((i) => prev.indexOf(i) > idx);
      return pos < 0 ? [...sem, ...novos] : [...sem.slice(0, pos), ...novos, ...sem.slice(pos)];
    });
  };

  async function salvar() {
    if (!edicao) return;
    if (!edicao.descricao.trim()) { setErro("Preencha a descrição."); return; }
    if (!(edicao.quantidade > 0)) { setErro("Quantidade deve ser maior que zero."); return; }
    const d = edicao.id
      ? await chamar(`/api/ordens/${osId}/orcamento/${edicao.id}`, { method: "PUT", body: JSON.stringify(corpo(edicao)) })
      : await chamar(`/api/ordens/${osId}/orcamento`, { method: "POST", body: JSON.stringify(corpo(edicao)) });
    if (!d) return;
    aplicar(d, edicao.id);
    setEdicao(null); setModo(null);
  }
  async function remover(item: ItemOs) {
    // auditoria 05/12, N10: confirmação da casa antes de excluir (as peças derivadas saem junto)
    const pecas = itens.filter((i) => i.material?.osItemId === item.id).length;
    const ok = await confirmar({
      titulo: "Excluir item da OS?",
      mensagem: `${item.descricao} sai dos itens desta OS${pecas ? `, com ${pecas === 1 ? "a peça cobrada à parte que veio dele" : `as ${pecas} peças cobradas à parte que vieram dele`}` : ""}.`,
      confirmarTexto: "Excluir", perigo: true,
    });
    if (!ok) return;
    const d = await chamar(`/api/ordens/${osId}/orcamento/${item.id}`, { method: "DELETE" });
    if (d) setItens((prev) => prev.filter((i) => i.id !== item.id && i.material?.osItemId !== item.id));
  }
  async function marcarExecutado(itemId: string, executado = true) {
    const d = await chamar(`/api/ordens/${osId}/orcamento/${itemId}`, { method: "PUT", body: JSON.stringify({ executado }) });
    if (d) setItens((p) => p.map((i) => (i.id === itemId ? { ...i, ...d } : i)));
  }
  async function doCatalogo(p: { servicoId?: string; produtoId?: string }) {
    const qs = p.servicoId ? `servicoId=${encodeURIComponent(p.servicoId)}` : `produtoId=${encodeURIComponent(p.produtoId!)}`;
    const d = await chamar(`/api/ordens/${osId}/orcamento/catalogo?${qs}`, { method: "GET" });
    if (!d) return;
    setEdicao({
      tipo: d.tipo, servicoId: d.servicoId ?? null, produtoId: d.produtoId ?? null, descricao: d.descricao, quantidade: 1, valorUnitario: num(d.valorUnitario), valorManual: false, origemPreco: d.origemPreco,
      valorTabela: d.origemPreco === "contrato" ? num(d.valorUnitario) : undefined,
      materiais: d.tipo === "SERVICO" && Array.isArray(d.materiais) && d.materiais.length ? d.materiais.map((m: MaterialOrcamento) => ({ ...m, id: uid() })) : undefined,
      // Parte 3: os metros de linha do kit (padrão = o comprimento do kit)
      ...(d.metrosPadrao != null && { metrosLinha: num(d.metrosLinha), metrosPadrao: num(d.metrosPadrao), valorMetroAdicional: num(d.valorMetroAdicional) }),
    });
  }
  const editar = (i: ItemOs) => {
    setModo(null);
    setEdicao({
      id: i.id, tipo: i.tipo ?? "SERVICO", servicoId: i.servicoId ?? null, produtoId: i.produtoId ?? null, descricao: i.descricao, quantidade: num(i.quantidade),
      valorUnitario: unitarioParaEdicao(i), valorTotal: num(i.valorTotal), valorManual: !!i.valorManual,
      // Item da tabela do cliente: o editor trava o preço sem a permissão (e mostra "Preço da tabela do cliente")
      origemPreco: naTabela(i) ? "contrato" : undefined,
      materiais: i.materiais?.length ? i.materiais.map((m) => ({ ...m, quantidade: num(m.quantidade), quantidadePadrao: num(m.quantidadePadrao), valorVendaUnit: num(m.valorVendaUnit), custoUnit: m.custoUnit == null ? null : num(m.custoUnit), quantidadePorMetro: m.quantidadePorMetro == null ? null : num(m.quantidadePorMetro) })) : (i.tipo ?? "SERVICO") === "SERVICO" && i.servicoId ? [] : undefined,
      ...(i.metrosPadrao != null && { metrosLinha: num(i.metrosLinha), metrosPadrao: num(i.metrosPadrao), valorMetroAdicional: num(i.valorMetroAdicional) }),
    });
  };
  const buscarAvulso = async (produtoId: string) => {
    const res = await fetch(`/api/ordens/${osId}/orcamento/catalogo?produtoId=${encodeURIComponent(produtoId)}`, { cache: "no-store" });
    const d = await res.json().catch(() => null);
    return res.ok && d?.material ? { material: d.material } : { erro: d?.erro ?? "Não foi possível adicionar o material. Tente de novo." };
  };

  /** A edição da linha como USO, no painel da leva 1: só o que mudou vai para o servidor */
  const edicaoDaLinha = (i: ItemOs, motivo: string | null): EdicaoDoSelecionado => {
    // QA-38: o material do produto avulso é só o físico (separação); o preço é o da linha
    const comMateriais = (i.tipo ?? "SERVICO") === "SERVICO" && !!i.materiais?.length;
    // Sem o campo de preço: total digitado à mão (muda em "Materiais e peças") ou item da tabela sem "Alterar preço de tabela"
    const semPreco = (i.valorManual && comMateriais) || (naTabela(i) && !podeAlterarPrecoTabela);
    return {
      escopo: "uso", alvo: ALVO_LINHA, travado: motivo, permissao: { modulo: "ordens", acao: "editar" }, mensagemSucesso: "Item da OS atualizado.",
      campos: [
        { nome: "descricao", label: "Descrição", obrigatorio: true, tipo: "textarea", maxLength: 500 },
        { nome: "quantidade", label: "Quantidade", obrigatorio: true, colunas: 3, inputMode: "decimal" },
        // Linha com total digitado à mão: o preço é esse total (muda em "Materiais e peças")
        ...(semPreco ? [] : [{ nome: "valorUnitario", label: comMateriais ? "Unit. base (R$)" : "Valor unitário (R$)", obrigatorio: true, colunas: 3 as const, inputMode: "decimal" as const }]),
        // Preço que veio da tabela do cliente: mudar pede o motivo (vai para o histórico); sem a permissão, o servidor recusa.
        // Sem o campo de preço (total digitado à mão), não há preço a mudar aqui: sem motivo (como no orçamento)
        ...(podeAlterarPrecoTabela && !semPreco ? [{ nome: "motivoPrecoTabela", label: "Motivo (se alterar preço de tabela)", maxLength: 300 }] : []),
      ],
      valores: () => ({ descricao: i.descricao, quantidade: numeroParaCampo(num(i.quantidade)), valorUnitario: numeroParaCampo(unitarioParaEdicao(i), 2), motivoPrecoTabela: "" }),
      async salvar(id, valores, alterados) {
        const corpo: Record<string, unknown> = {};
        for (const k of alterados) corpo[k] = k === "descricao" ? valores[k] : k === "motivoPrecoTabela" ? valores[k] || null : numeroDoCampo(valores[k]);
        if ("quantidade" in corpo && !(Number(corpo.quantidade) > 0)) throw new Error("Quantidade deve ser maior que zero.");
        if ("valorUnitario" in corpo && corpo.valorUnitario === null) throw new Error("Valor unitário inválido. Confira o campo.");
        const res = await fetch(`/api/ordens/${osId}/orcamento/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
        const d = await res.json().catch(() => null);
        if (!res.ok || !d?.id) throw new Error(d?.erro ?? "Não foi possível salvar o item. Tente de novo.");
        aplicar(d, id);
      },
      // O serviço com (ou que pode ter) materiais: o editor completo continua nesta tela
      acaoSecundaria: () => ((i.tipo ?? "SERVICO") === "SERVICO" ? { rotulo: "Materiais deste item", onClick: () => editar(i) } : null),
    };
  };

  const v = edicao ? valorDaLinha(edicao, regraMateriais) : null;
  const totalEdicao = v ? (edicao!.materiais?.length ? v.valorTotal : totalDoUnitario(quantidadeDaLinha(edicao!.quantidade || 0), edicao!.valorUnitario)) : 0;

  // A quantidade com a unidade do produto (e a de uso, quando tem): "0,62 kg" sozinho não diz quantos metros são
  const produtoPorId = useMemo(() => new Map(produtos.itens.map((p) => [p.id, p as ItemCadastro & ProdutoComUso])), [produtos.itens]);
  const textoDaQuantidade = (q: number, produtoId?: string | null) => {
    const p = produtoId ? produtoPorId.get(produtoId) : null;
    return p ? textoQuantidade(q, p) : formatarQtd(q);
  };

  // A aba do Field (Serviços ou Produtos): só os itens do tipo, com o total deles
  const visiveis = soTipo ? itens.filter((i) => (i.tipo ?? "SERVICO") === soTipo) : itens;
  const totalDoTipo = soTipo === "SERVICO" ? totalServicos : totalProdutos;
  const servico = soTipo === "SERVICO";
  /** O vazio só aparece quando não há item nem material de campo */
  const semNada = visiveis.length === 0 && !edicao && !modo && (servico || (!temUsado && (!!usado.linhas || usado.falhou)));
  const podeAdicionar = !fechada && podeEditar && !modo && !edicao;
  // Os nomes do Field: "Adicionar serviço" e, em Produtos, "Registrar uso do produto"
  const botaoAdicionar = (
    <Button type="button" size="sm" onClick={() => setModo(servico ? "servico" : "produto")} data-acao={servico ? "adicionar-servico" : "adicionar-produto"}>
      {servico ? "Adicionar serviço" : "Registrar uso do produto"} <Plus className="w-4 h-4" />
    </Button>
  );
  const linhaLivre = () => setEdicao({ tipo: "SERVICO", servicoId: null, produtoId: null, descricao: "", quantidade: 1, valorUnitario: 0, valorManual: false });

  return (
    <div className="space-y-4" data-itens-os data-so-tipo={soTipo ?? undefined}>
      {/* Field: com itens, "Serviços (n)" e o botão no alto; vazio, o botão fica no centro do vazio, sem o cabeçalho */}
      {soTipo && (visiveis.length > 0 || !!edicao || !!modo || temUsado) && (
        <div className="flex flex-wrap items-center justify-between gap-2" data-cabecalho-itens>
          <h3 className="text-base font-semibold text-ink" data-titulo-itens>{servico ? "Serviços" : "Produtos"} ({visiveis.length})</h3>
          {podeAdicionar && botaoAdicionar}
        </div>
      )}
      {!soTipo && <div className="flex flex-wrap items-center justify-between gap-2 bg-surface-page rounded-lg p-3 text-sm">
        <div><span className="text-ink-muted">Total:</span> <span className="font-bold text-ink" data-total-os>{formatarMoeda(total)}</span>
          {totalProdutos > 0 && <span className="text-ink-muted"> · serviços <span data-total-servicos>{formatarMoeda(totalServicos)}</span> · peças/produtos <span data-total-produtos>{formatarMoeda(totalProdutos)}</span></span>}
        </div>
        <div><span className="text-ink-muted">Executado:</span> <span className="font-bold text-ok-texto">{formatarMoeda(totalExecutado)}</span></div>
      </div>}

      {/* O material de campo é produto: na aba Serviços não aparece */}
      {!servico && <MaterialCampoConferir osId={osId} itens={aConferir} podeConferir={podeConferir} onConferido={conferido} />}
      {!servico && <MateriaisDoContrato osId={osId} modo={modoMateriaisCampo} aConferir={aConferir.length} aFaturar={materiaisAFaturar} podeFaturar={podeFaturarMateriais} />}

      {erro && <p className="text-sm text-atrasado bg-atrasado-claro border border-atrasado/20 rounded-lg px-3 py-2" data-erro-orcamento>{erro}</p>}

      {!soTipo && itens.length === 0 && !edicao && !modo && (
        <PrimeiraVez compacto frase="Nenhum item na OS." />
      )}
      {temUsado && visiveis.length === 0 && !edicao && !modo && <p className="text-sm text-ink-muted" data-sem-cobranca>Nenhum produto na cobrança.</p>}
      <div hidden={!semNada} data-vazio-da-aba>
      {soTipo && visiveis.length === 0 && !edicao && !modo && (
        <PrimeiraVez zero frase={servico ? "Nenhum serviço adicionado." : "Nenhum produto adicionado."} texto={servico ? "Os serviços feitos nesta OS aparecem aqui." : "O material lançado em campo fica em Movimentações."} data-itens-vazio
          acao={(podeAdicionar || (!servico && onIrMovimentacoes)) && (
            <span className="flex flex-wrap items-center justify-center gap-2">
              {podeAdicionar && botaoAdicionar}
              {!servico && onIrMovimentacoes && <Button type="button" size="sm" variant="outline" onClick={onIrMovimentacoes} data-acao="ir-movimentacoes">Ver movimentações</Button>}
            </span>
          )} />
      )}
      </div>

      <div className={cn("divide-y divide-surface-linha border border-surface-border rounded-lg overflow-hidden", soTipo && visiveis.length === 0 && "hidden")}>
        {linhasComFaixas(visiveis, (x) => num(x.valorTotal)).map(({ item: i, faixas }) => {
          const derivada = !!i.materialId;
          const doOrcamento = !!i.orcamentoServicoId;
          // Por que esta linha não se edita (registro fechado ou motivo da própria linha) — null = edita
          const motivo = motivoDaLinhaDaOs(i, situacao);
          const emEdicao = edicao?.id === i.id;
          return (
            <div key={i.id} className={cn(i.executado && "bg-ok-claro/60", derivada && "bg-surface-page/60")} data-item-os={i.id} data-tipo-item={i.tipo ?? "SERVICO"} data-linha-derivada={derivada ? "true" : undefined}>
              {faixas.map((f) => (
                <div key={f.nivel} className={cn("flex items-baseline justify-between gap-3 border-b border-surface-linha px-3 py-1.5 text-sm", f.nivel === "pavimento" ? "bg-surface-alt font-semibold text-ink" : "bg-white pl-8 font-medium text-ink-muted")} data-faixa-grupo={f.nivel}>
                  <span className="min-w-0 break-words">{f.nome}</span><span className="shrink-0 tabular-nums" data-subtotal-faixa>{formatarMoeda(f.subtotal)}</span>
                </div>
              ))}
              <div className="px-3 py-2 text-sm sm:flex sm:items-center sm:gap-3">
                <div className="min-w-0 flex-1 flex flex-wrap items-center gap-1.5">
                  {(i.tipo ?? "SERVICO") === "PRODUTO" ? <Package className="w-3.5 h-3.5 text-ink-subtle shrink-0" aria-hidden /> : <Wrench className="w-3.5 h-3.5 text-ink-subtle shrink-0" aria-hidden />}
                  {/* Anotações 03/12: o nome do item; a descrição útil fica no título, sem o "Cód. Field: … · categoria" da
                      importação que vinha junto do orçamento (lib/orcamentos/proposta › partesItemDocumento) */}
                  <TextoDoItemOs item={i} equipamentos={listaDeNomes((i.equipamentoIds ?? []).flatMap((id) => nomesEquipamentos[id] ?? []))} />
                  {derivada && <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-acento-claro text-acento" data-peca-de={nomeDoServico.get(i.material?.osItemId ?? "") ?? ""}>Peça · {nomeDoServico.get(i.material?.osItemId ?? "") ?? "serviço"}</span>}
                  {doOrcamento && <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-surface-alt text-ink-muted">Do orçamento</span>}
                  {i.materialCampoId && <span className={cn("text-[10px] font-semibold px-1.5 py-0.5 rounded", i.conferirCampo ? "bg-atencao-claro text-atencao-texto" : "bg-surface-alt text-ink-muted")} data-item-campo={i.conferirCampo ? "conferir" : "conferido"}>{ETIQUETA_CAMPO}{i.conferirCampo ? " · a conferir" : ""}</span>}
                  {(i.tipo ?? "SERVICO") === "SERVICO" && !!i.materiais?.length && <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-surface-alt text-ink-muted" data-com-materiais>{textoQtdMateriais(i.materiais.length)} · ajuste {formatarMoeda(num(i.ajusteMateriais))}</span>}
                  {i.valorManual && <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-atencao-claro text-atencao-texto">Valor manual</span>}
                </div>
                <div className="mt-1 sm:mt-0 flex flex-wrap items-center gap-x-4 gap-y-1 sm:justify-end shrink-0">
                <span className="text-ink-muted tabular-nums"><span className="text-[10px] uppercase text-ink-subtle mr-1">Qtd</span>{" "}<span data-qtd-item>{textoDaQuantidade(num(i.quantidade), i.produtoId)}</span></span>
                <span className="text-ink-muted tabular-nums"><span className="text-[10px] uppercase text-ink-subtle mr-1">Unit.</span>{" "}{formatarMoeda(num(i.valorUnitario))}</span>
                <span className="font-medium text-ink tabular-nums" data-total-item><span className="text-[10px] uppercase text-ink-subtle mr-1">Total</span>{" "}{formatarMoeda(num(i.valorTotal))}</span>
                <span className="text-center">
                  {i.executado ? (
                    <span className="inline-flex items-center gap-1">
                      <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-ok-texto bg-ok-claro px-1.5 py-0.5 rounded-full"><CheckCircle className="w-3 h-3" /> Executado</span>
                      {/* Desmarcar: corrige o "executado" (inclusive o marcado ao concluir a última atividade no app). Registro fechado não desmarca */}
                      {podeEditar && !fechada && !i.conferirCampo && (
                        <button type="button" onClick={() => marcarExecutado(i.id, false)} className="text-[10px] text-ink-muted hover:text-atrasado underline-offset-2 hover:underline" data-desmarcar-executado>Desmarcar</button>
                      )}
                    </span>
                  ) : podeEditar && (
                    <Button type="button" variant="ghost" onClick={() => marcarExecutado(i.id)} className="text-[10px] h-6 px-2 text-acento">Marcar executado</Button>
                  )}
                </span>
                <span className="flex items-center justify-end gap-0.5" data-acoes-item>
                  {/* USO: "Editando este item da OS". Travada: cadeado com o motivo no ⓘ */}
                  {!emEdicao && <EditarNoContexto id={i.id} rotulo={`Editar ${i.descricao}`} edicao={edicaoDaLinha(i, motivo)} />}
                  {!motivo && podeEditar && <button type="button" onClick={() => remover(i)} className="p-1 text-ink-muted hover:text-atrasado" aria-label={`Excluir ${i.descricao}`}><Trash2 className="w-3.5 h-3.5" /></button>}
                </span>
                </div>
              </div>
              {/* Snapshot do item que veio do orçamento: à vista, sem edição */}
              {doOrcamento && !!i.materiais?.length && (
                <div className="px-3 pb-2"><MateriaisLinha item={{ id: i.id, descricao: i.descricao, quantidade: num(i.quantidade), valorUnitario: unitarioParaEdicao(i), valorTotal: num(i.valorTotal), valorManual: !!i.valorManual, ...(i.metrosPadrao != null && { metrosLinha: num(i.metrosLinha), metrosPadrao: num(i.metrosPadrao), valorMetroAdicional: num(i.valorMetroAdicional) }), materiais: i.materiais.map((m) => ({ ...m, quantidade: num(m.quantidade), quantidadePadrao: num(m.quantidadePadrao), valorVendaUnit: num(m.valorVendaUnit), custoUnit: m.custoUnit == null ? null : num(m.custoUnit) })) }} clienteId={clienteId} tabelaDoClienteId={tabelaDoClienteId} catalogoProdutos={produtos.itens} onChange={() => {}} somenteLeitura verCusto={verCusto} regra={regraMateriais} /></div>
              )}
              {emEdicao && edicao && <FormItem edicao={edicao} setEdicao={setEdicao} total={totalEdicao} salvar={salvar} cancelar={() => setEdicao(null)} salvando={salvando} clienteId={clienteId} tabelaDoClienteId={tabelaDoClienteId} produtos={produtos.itens} buscarAvulso={buscarAvulso} verCusto={verCusto} regra={regraMateriais} podeAlterarPrecoTabela={podeAlterarPrecoTabela} />}
            </div>
          );
        })}
      </div>

      {/* Novo item */}
      {!edicao?.id && (modo || edicao) && (
        <div className="border border-frivo-200 bg-frivo-50/30 rounded-lg p-4 space-y-3" data-novo-item>
          {!edicao && modo === "servico" && (
            <FormField label="Serviço do catálogo" dica="Preço da tabela do cliente, se ele tiver uma (senão o valor padrão). Serviço com composição entra com os materiais e peças.">
              <SeletorCadastro entidade="servicos" filtrar={servicoDoCliente} valor="" onChange={(v) => v && void doCatalogo({ servicoId: v })} nome="servicoId" placeholder={salvando ? "Carregando…" : "Escolha o serviço…"} disabled={salvando} />
            </FormField>
          )}
          {!edicao && modo === "produto" && (
            <FormField label="Produto do catálogo" dica="Preço da tabela do cliente, se ele tiver uma (senão o valor padrão). Entra como item de produto, cobrado à parte.">
              <SeletorCadastro entidade="produtos" itens={produtos.itens} filtrar={doCliente} valor="" onChange={(v) => v && void doCatalogo({ produtoId: v })} nome="produtoId" placeholder={salvando ? "Carregando…" : "Escolha o produto…"} disabled={salvando} />
            </FormField>
          )}
          {!edicao && modo === "livre" && (
            <Button type="button" variant="secondary" size="sm" onClick={() => setEdicao({ tipo: "SERVICO", servicoId: null, produtoId: null, descricao: "", quantidade: 1, valorUnitario: 0, valorManual: false })} data-acao="linha-livre">Linha livre</Button>
          )}
          {edicao && <FormItem edicao={edicao} setEdicao={setEdicao} total={totalEdicao} salvar={salvar} cancelar={() => { setEdicao(null); setModo(null); }} salvando={salvando} clienteId={clienteId} tabelaDoClienteId={tabelaDoClienteId} produtos={produtos.itens} buscarAvulso={buscarAvulso} verCusto={verCusto} regra={regraMateriais} podeAlterarPrecoTabela={podeAlterarPrecoTabela} />}
          {!edicao && <div className="flex justify-end gap-2">
            {/* Sem catálogo (a empresa que começa): o serviço digitado, sem fechar e procurar o outro botão */}
            {modo === "servico" && <Button type="button" variant="ghost" size="sm" onClick={linhaLivre} data-acao="livre-no-catalogo"><Plus className="w-4 h-4" /> Linha livre</Button>}
            <Button type="button" variant="secondary" size="sm" onClick={() => setModo(null)}><X className="w-4 h-4" /> Fechar</Button></div>}
        </div>
      )}

      {/* Registro fechado: não entra linha nova (o servidor recusa de qualquer jeito) */}
      {fechada && podeEditar && !modo && !edicao && (
        <p className="flex items-center gap-2 text-sm text-ink-muted bg-surface-page border border-surface-border rounded-lg px-3 py-2.5" data-itens-travados>
          <Lock className="w-4 h-4 shrink-0" aria-hidden /> {fechada}
        </p>
      )}
      {/* O rodapé do Field: o total do tipo (e o executado, que o Frivo acompanha) */}
      {soTipo && visiveis.length > 0 && (
        <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-1 text-sm border-t border-surface-linha pt-3" data-rodape-itens>
          <span className="text-ink-muted">Executado: <span className="font-medium text-ok-texto">{formatarMoeda(visiveis.filter((i) => i.executado).reduce((a, i) => a + num(i.valorTotal), 0))}</span></span>
          <span className="text-ink-muted">{servico ? "Valor total dos serviços:" : "Valor total dos produtos:"} <span className="font-bold text-ink" data-total-tipo>{formatarMoeda(totalDoTipo)}</span></span>
        </div>
      )}
      {soTipo === "PRODUTO" && <UsadoEmCampo linhas={usado.linhas} falhou={usado.falhou} onTentar={() => void usado.carregar()} cobrados={cobrados} />}
      {soTipo && podeAdicionar && servico && (
        <div className="flex justify-end">
          <Button type="button" variant="ghost" size="sm" onClick={linhaLivre} data-acao="novo-livre"><Plus className="w-4 h-4" /> Linha livre</Button>
        </div>
      )}
      {!soTipo && podeAdicionar && (
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" onClick={() => setModo("servico")} className="flex-1 justify-center border-dashed" data-acao="novo-servico"><Wrench className="w-4 h-4" /> Serviço do catálogo</Button>
          <Button type="button" variant="secondary" onClick={() => setModo("produto")} className="flex-1 justify-center border-dashed" data-acao="novo-produto"><Package className="w-4 h-4" /> Produto do catálogo</Button>
          <Button type="button" variant="secondary" onClick={() => setEdicao({ tipo: "SERVICO", servicoId: null, produtoId: null, descricao: "", quantidade: 1, valorUnitario: 0, valorManual: false })} className="flex-1 justify-center border-dashed" data-acao="novo-livre"><Plus className="w-4 h-4" /> Linha livre</Button>
        </div>
      )}
    </div>
  );
}

function FormItem({ edicao: e, setEdicao, total, salvar, cancelar, salvando, clienteId, tabelaDoClienteId, produtos, buscarAvulso, verCusto, regra, podeAlterarPrecoTabela = false }: {
  edicao: Edicao; setEdicao: (f: (e: Edicao | null) => Edicao | null) => void; total: number; salvar: () => void; cancelar: () => void; salvando: boolean;
  clienteId: string | null; tabelaDoClienteId: string | null; produtos: ItemCadastro[]; buscarAvulso: (produtoId: string) => Promise<{ material?: MaterialOrcamento; erro?: string }>;
  verCusto: boolean;
  /** "Orçamento E2": regra de cobrança dos materiais da OS */
  regra?: CobrancaMateriais | null;
  podeAlterarPrecoTabela?: boolean;
}) {
  const comMateriais = !!e.materiais?.length;
  const produto = e.produtoId ? produtos.find((p) => p.id === e.produtoId) as (ItemCadastro & ProdutoComUso) | undefined : undefined;
  const avisoDaQuantidade = avisoQuantidadeDoItem(e.quantidade, produto);
  // Preço de tabela: travado sem a permissão; com ela, alterado pede o motivo (lib/precos/trava-tabela)
  const precoTravado = e.origemPreco === "contrato" && !podeAlterarPrecoTabela;
  const pedeMotivo = !!e.pedeMotivo || itensComPrecoDeTabelaAlterado([e]).length > 0;
  const patch = (p: Partial<Edicao>) => setEdicao((atual) => (atual ? { ...atual, ...p } : atual));
  return (
    <div className="space-y-3 px-3 py-3 bg-white border-t border-surface-border" data-form-item>
      {/* USO: o que se muda aqui vale só nesta OS — o serviço e o produto do catálogo ficam como estão */}
      <FaixaDaEdicao escopo="uso" rotulo={e.id ? rotuloDaEdicao("uso", ALVO_LINHA) : "Novo item da OS"} />
      <FormGrid cols={3}>
        <FormField label="Descrição" required className="sm:col-span-3">
          <Input value={e.descricao} onChange={(ev) => patch({ descricao: ev.target.value })} placeholder="Item ou serviço" data-descricao-item />
        </FormField>
        <FormField label={produto ? `Quantidade (${produto.unidade || "un"})` : "Quantidade"} hint={avisoDaQuantidade ? <span data-aviso-quantidade>{avisoDaQuantidade}</span> : undefined}><CampoNumero valor={e.quantidade} onValor={(q) => patch({ quantidade: q, ...(e.materiais && { materiais: materiaisDaLinha(e.materiais, { ...e, quantidade: q }) }) })} data-quantidade-item className="!bg-white !border-surface-border !py-2" /></FormField>
        <FormField label={comMateriais ? "Unit. base (R$)" : "Valor unitário (R$)"} dica={comMateriais ? "Preço antes dos materiais. O total = base + materiais inclusos (digite o total para fixar um valor manual)." : undefined}>
          <CampoNumero valor={e.valorUnitario} casas={2} onValor={(u) => patch({ valorUnitario: u })} data-unitario-item className="!bg-white !border-surface-border !py-2"
            disabled={precoTravado} title={precoTravado ? "Preço da tabela do cliente: só quem tem a permissão Alterar preço de tabela muda" : undefined} />
        </FormField>
        <FormField label="Total (R$)">
          {comMateriais ? (
            <CampoNumero valor={total} casas={2} onValor={(t) => patch({ valorTotal: t, valorManual: true })} data-total-item-edicao className="!bg-white !border-surface-border !py-2 font-semibold" title="Digitar aqui fixa um valor manual" />
          ) : (
            <p className="text-sm font-medium text-ink py-2 tabular-nums" data-total-item-edicao>{formatarMoeda(total)}</p>
          )}
        </FormField>
      </FormGrid>
      {e.tipo === "SERVICO" && (e.materiais ? (
        <MateriaisLinha item={e} clienteId={clienteId} tabelaDoClienteId={tabelaDoClienteId} catalogoProdutos={produtos} onChange={(p) => patch(p as Partial<Edicao>)} buscarAvulso={buscarAvulso} verCusto={verCusto} regra={regra} abertoInicial />
      ) : (
        <button type="button" onClick={() => patch({ materiais: [] })} className="text-[11px] font-medium text-primary-600 hover:text-primary-700" data-adicionar-materiais>+ Materiais</button>
      ))}
      {e.origemPreco === "contrato" && <p className="text-[11px] text-ok-texto" data-preco-tabela>{precoTravado ? "Preço da tabela do cliente (travado)." : "Preço da tabela do cliente."}</p>}
      {pedeMotivo && (
        <FormField label="Motivo da alteração do preço de tabela" required hint="Fica no histórico da OS.">
          <Input value={e.motivoPrecoTabela ?? ""} onChange={(ev) => patch({ motivoPrecoTabela: ev.target.value })} maxLength={300} placeholder="Ex.: desconto negociado com o cliente" data-motivo-preco-tabela />
        </FormField>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={cancelar}>Cancelar</Button>
        <Button type="button" loading={salvando} onClick={salvar} data-acao="salvar-item"><Check className="w-4 h-4" /> Salvar</Button>
      </div>
    </div>
  );
}

/** O texto da linha do item da OS: o nome e, em uma linha menor, a descrição sem a marca da importação (o ambiente do orçamento) */
function TextoDoItemOs({ item, equipamentos }: { item: { descricao: string; servicoId?: string | null; produtoId?: string | null }; equipamentos: string }) {
  const { nome, detalhe } = partesItemDocumento(item.descricao, { vinculado: !!(item.servicoId || item.produtoId) });
  return (
    <span className="min-w-0 max-w-full" title={detalhe ? `${nome} — ${detalhe}` : undefined}>
      <span className="block truncate text-ink" data-nome-item-os>{nome}</span>
      {detalhe && <span className="block truncate text-xs text-ink-muted" data-detalhe-item-os>{detalhe}</span>}
      {equipamentos && <span className="flex items-center gap-1 text-xs text-ink-muted" data-equipamentos-item-os><AirVent className="h-3 w-3 shrink-0" aria-hidden /><span className="min-w-0 [overflow-wrap:anywhere]">{equipamentos}</span></span>}
    </span>
  );
}
