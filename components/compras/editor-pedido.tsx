"use client";

import { gravarConferindoMudanca } from "@/lib/ao-mesmo-tempo/gravar";
import { useEffect, useMemo, useState } from "react";
import { AlertCircle, Plus, Trash2 } from "lucide-react";
import { LINHAS_TECLADO, linhaDoTeclado } from "@/components/ui/linhas-teclado";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/ui/form-field";
import { InputData } from "@/components/ui/input-data";
import { SeletorCadastro, useCadastro } from "@/components/cadastros/seletor-cadastro";
import { semKits } from "@/lib/produtos/formato";
import { CampoCadastro } from "@/components/cadastros/campo-cadastro";
import { SugestoesCompra, useSugestoesCompra } from "@/components/compras/sugestoes-compra";
import { abaPendente } from "@/components/orcamento/envio-proposta";
import { cn, formatarData, formatarMoeda } from "@/lib/utils";
import { PLANILHA } from "@/lib/planilha";
import { Dica } from "@/components/ui/dica";
import type { Faltante } from "@/lib/orcamentos/compra-faltantes";
import { round2 } from "@/lib/arredondar";
import { MSG_CASAS, comoComprou, fatorDigitadoVale, aceitaConversao, quantidadeCabe, valorPelaConversao } from "@/lib/compras/item-medida";
import { ConversaoDoItem } from "@/components/compras/conversao-item";
import { formatarFator } from "@/lib/estoque/preco";
import type { SugestaoCompra } from "@/lib/compras/sugestao-compra";
import { lerNumeroCampo, MOTIVO_AVULSO_PADRAO, numeroParaCampo, textoUltimaCompra, veValoresDoPedido, type PedidoTela, type UltimaCompra } from "@/lib/compras/pedido";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { LABEL_TIPO_COMPRA, TIPOS_COMPRA, type TipoCompra } from "@/lib/compras/movimento";

interface ItemForm {
  _k: string;
  id: string | null;
  produtoId: string;
  descricao: string;
  quantidade: string;
  unidade: string;
  valorEstimado: string;
  /** Conversão de unidade de medida: 1 [unidade] = fator [unidade do produto] */
  fator: string;
  /** A unidade do produto, do pedido gravado (até a lista de produtos carregar) */
  unidadeProduto?: string;
  /** Produto escolhido agora: o estimado vem da última compra (até a pessoa mexer nele) */
  _auto: boolean;
}

let seq = 0;
const novoItem = (): ItemForm => ({ _k: `n${++seq}`, id: null, produtoId: "", descricao: "", quantidade: "1", unidade: "un", valorEstimado: "", fator: "", _auto: false });
const reais = (v: number | null | undefined) => (v == null ? "" : v.toFixed(2).replace(".", ","));
const doPedido = (i: PedidoTela["itens"][number]): ItemForm => ({
  _k: i.id, id: i.id, produtoId: i.produtoId ?? "", descricao: i.descricao, quantidade: numeroParaCampo(comoComprou(i).quantidade), unidade: comoComprou(i).unidade,
  valorEstimado: reais(i.medida ? i.medida.valor : i.valorEstimado), fator: i.medida ? formatarFator(i.medida.fator).replace(/\./g, "") : "", unidadeProduto: i.medida ? i.unidade : undefined, _auto: false,
});

const fmtDica = { moeda: formatarMoeda, data: (d: string | Date) => formatarData(d) };

/**
 * Editor do pedido de compra — o mesmo para criar (na OS, no orçamento ou avulso) e para editar
 * inline depois de "Solicitado": itens (produto, descrição, qtd, un.), valor estimado com a dica da
 * última compra, prazo, comprador (só quem tem Compras), fornecedor, motivo (avulso) e observação.
 */
export function EditorPedido({ pedido, modelo, ordemServicoId, orcamentoId, projetoId, avulso, onSalvo, onCancelar }: {
  /** Editando este pedido; sem ele, cria um novo */
  pedido?: PedidoTela;
  /** Duplicar: um pedido novo que começa com os itens deste */
  modelo?: PedidoTela;
  ordemServicoId?: string;
  orcamentoId?: string;
  /** Projetos O-3: o pedido nasce na aba Materiais da obra */
  projetoId?: string;
  /** Novo PC avulso (sem OS/orçamento): pede o motivo */
  avulso?: boolean;
  onSalvo: (p: PedidoTela & { whatsappUrl?: string | null; mudancas?: string[] }) => void;
  onCancelar: () => void;
}) {
  const editando = !!pedido;
  // Quem não vê os valores (lib/compras/pedido › veValoresDoPedido) pede e edita itens e prazo; o preço fica com Compras
  const { permissoes, role } = usePermissoes();
  const comValores = editando ? pedido.veValores !== false
    : veValoresDoPedido({ id: "", role, permissoes }, { ordemServicoId: ordemServicoId ?? null, orcamentoId: orcamentoId ?? null, projetoId: projetoId ?? null, compradorId: null });
  const ehAvulso = editando ? pedido.origem.tipo === "AVULSO" : !!avulso;
  const { itens: produtos } = useCadastro("produtos");
  const [compradores, setCompradores] = useState<{ id: string; nome: string }[] | null>(null);
  const [ultimas, setUltimas] = useState<Record<string, UltimaCompra | null>>({});
  // Sugestão do estoque: só no pedido avulso novo, que é o de reposição
  const sugestoes = useSugestoesCompra(!editando && ehAvulso);

  const [itens, setItens] = useState<ItemForm[]>(() => (pedido ? pedido.itens.map(doPedido) : modelo ? modelo.itens.map((i) => ({ ...doPedido(i), id: null })) : [novoItem()]));
  const [prazo, setPrazo] = useState(pedido?.prazoNecessario ?? "");
  const [compradorId, setCompradorId] = useState((pedido ?? modelo)?.comprador?.id ?? "");
  const [fornecedorId, setFornecedorId] = useState((pedido ?? modelo)?.fornecedor?.id ?? "");
  const [motivo, setMotivo] = useState((pedido ?? modelo)?.motivo ?? (ehAvulso ? MOTIVO_AVULSO_PADRAO : ""));
  const [observacao, setObservacao] = useState((pedido ?? modelo)?.observacao ?? "");
  // O serviço de terceiro (o parceiro que atende a OS): não tem produto nem entra no estoque, e assim dá para receber e pagar
  const [tipoCompra, setTipoCompra] = useState<TipoCompra>((pedido ?? modelo)?.compra?.tipoCompra ?? "PRODUTO");
  const servico = tipoCompra === "SERVICO";
  const daCompra = (i: ItemForm) => !servico || !i.produtoId || !!i.id;
  const jaChegou = !!pedido?.itens.some((i) => i.recebido > 0);
  function trocarTipo(t: TipoCompra) {
    setTipoCompra(t);
    // As peças que a OS trouxe saem da vista no serviço, e voltam se a compra for de produtos
    if (t === "SERVICO") setItens((l) => (l.some((i) => !i.produtoId || i.id) ? l : [...l, novoItem()]));
  }
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");

  useEffect(() => {
    fetch("/api/compras/compradores").then((r) => r.json()).then((d) => setCompradores(Array.isArray(d) ? d : [])).catch(() => setCompradores([]));
  }, []);

  // Pedido novo pela OS: abre com as peças dela que o estoque não cobre e que ainda não foram pedidas
  const [faltantes, setFaltantes] = useState<Faltante[]>([]);
  const daOs = !editando && !modelo && ordemServicoId ? ordemServicoId : null;
  useEffect(() => {
    if (!daOs) return;
    let vivo = true;
    fetch(`/api/ordens/${daOs}/compra-faltantes`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { faltantes?: Faltante[] } | null) => {
        if (!vivo || !d?.faltantes?.length) return;
        setFaltantes(d.faltantes);
        const linhas = d.faltantes.filter((x) => x.aSolicitar > 0).map((x): ItemForm => ({
          ...novoItem(), produtoId: x.produtoId, descricao: x.descricao, unidade: x.unidade, quantidade: numeroParaCampo(x.aSolicitar), _auto: true,
        }));
        // Quem já começou a digitar não perde a linha dele
        if (linhas.length) setItens((l) => [...linhas, ...l.filter((it) => it.produtoId || it.descricao.trim())]);
      })
      .catch(() => {});
    return () => { vivo = false; };
  }, [daOs]);
  const jaPedidos = [...new Set(faltantes.flatMap((x) => (x.solicitado > 0 ? x.pedidos.map((p) => p.numero) : [])))].join(", ");
  const avisoDaOs = faltantes.some((x) => x.aSolicitar > 0)
    ? `Preenchido com o que falta no estoque para a OS.${jaPedidos ? ` O já pedido em ${jaPedidos} ficou de fora.` : ""}`
    : jaPedidos ? `O que falta para a OS já está pedido em ${jaPedidos}.` : "";

  // Última compra dos produtos escolhidos (busca só os que ainda não vieram)
  const ids = useMemo(() => [...new Set(itens.map((i) => i.produtoId).filter(Boolean))].sort().join(","), [itens]);
  useEffect(() => {
    const faltam = ids.split(",").filter((id) => id && !(id in ultimas));
    if (!faltam.length) return;
    let vivo = true;
    fetch(`/api/compras/ultima-compra?produtoIds=${encodeURIComponent(faltam.join(","))}`)
      .then((r) => (r.ok ? r.json() : {}))
      .then((d: Record<string, UltimaCompra>) => {
        if (!vivo) return;
        // Sem histórico também fica guardado (null), para não buscar de novo
        setUltimas((u) => ({ ...u, ...Object.fromEntries(faltam.map((id) => [id, d?.[id] ?? null])) }));
      })
      .catch(() => {});
    return () => { vivo = false; };
  }, [ids, ultimas]);

  // Produto escolhido agora + histórico chegou: o estimado vira o da última compra (sugestão, editável)
  useEffect(() => {
    setItens((lista) => {
      let mudou = false;
      const nova = lista.map((it) => {
        const u = it._auto && it.produtoId ? ultimas[it.produtoId] : undefined;
        if (u === undefined) return it;
        mudou = true;
        return { ...it, _auto: false, valorEstimado: it.valorEstimado || sugerido(it, u) };
      });
      return mudou ? nova : lista;
    });
  }, [ultimas]);

  const unidadeProduto = (it: ItemForm) => produtos.find((p) => p.id === it.produtoId)?.unidade ?? it.unidadeProduto;
  const fatorDe = (it: ItemForm) => { const f = lerNumeroCampo(it.fator); return aceitaConversao(it.produtoId, it.unidade, unidadeProduto(it)) && fatorDigitadoVale(f) ? f : null; };
  const comFator = (it: ItemForm) => { const f = fatorDe(it); return f != null && { fatorConversao: f }; };
  /** O preço da última compra é por unidade do produto: na linha convertida, vale o do rolo */
  function sugerido(it: ItemForm, u: UltimaCompra | null | undefined) { return u && u.valorUnitario > 0 ? reais(round2(u.valorUnitario * (fatorDe(it) ?? 1))) : ""; }
  /** Mudou a unidade ou o fator: o valor que veio da última compra acompanha; o digitado fica */
  const mudarMedida = (k: string, p: Pick<Partial<ItemForm>, "unidade" | "fator">) => setItens((l) => l.map((it) => {
    if (it._k !== k) return it;
    const novo = { ...it, ...p }, antes = lerNumeroCampo(it.valorEstimado);
    const valor = valorPelaConversao(antes, ultimas[it.produtoId]?.valorUnitario ?? null, fatorDe(it) ?? 1, fatorDe(novo) ?? 1);
    return { ...novo, ...(valor !== antes && { valorEstimado: reais(valor) }) };
  }));

  function patch(k: string, p: Partial<ItemForm>) {
    setItens((l) => l.map((it) => (it._k === k ? { ...it, ...p } : it)));
  }
  function escolherProduto(k: string, produtoId: string) {
    const prod = produtos.find((p) => p.id === produtoId);
    patch(k, {
      produtoId,
      descricao: prod ? String(prod.nome) : "",
      unidade: typeof prod?.unidade === "string" ? prod.unidade : "un",
      fator: "",
      valorEstimado: "",
      _auto: !!produtoId,
    });
  }

  /** Sugestão aceita: entra como linha (quantidade = o que falta, valor = o da última compra) e segue editável. */
  function usarSugestao(sg: SugestaoCompra) {
    const linha: ItemForm = {
      ...novoItem(),
      produtoId: sg.produtoId,
      descricao: sg.nome,
      unidade: sg.unidade,
      quantidade: sg.faltam > 0 ? numeroParaCampo(sg.faltam) : "1",
      valorEstimado: sg.valorUnitario == null ? "" : sg.valorUnitario.toFixed(2).replace(".", ","),
    };
    // Aproveita a primeira linha ainda em branco, em vez de deixar uma linha vazia sobrando
    setItens((l) => {
      const vazia = l.findIndex((it) => !it.produtoId && !it.descricao.trim());
      if (vazia < 0) return [...l, linha];
      const nova = [...l];
      nova[vazia] = { ...linha, _k: l[vazia]._k };
      return nova;
    });
  }

  /** O erro leva o foco ao campo dele */
  const falha = (texto: string, id: string) => { setErro(texto); document.getElementById(id)?.focus(); };

  async function salvar() {
    setErro("");
    const validos = itens.filter((i) => daCompra(i) && i.descricao.trim());
    if (!validos.length) return falha("Adicione ao menos um item com descrição.", `item-${itens[0]?._k}-descricao`);
    const qtdRuim = validos.findIndex((i) => !((lerNumeroCampo(i.quantidade) ?? 0) > 0));
    if (qtdRuim >= 0) return falha(`Item ${qtdRuim + 1}: a quantidade precisa ser um número maior que zero.`, `item-${validos[qtdRuim]._k}-quantidade`);
    const casasRuim = validos.findIndex((i) => !quantidadeCabe(lerNumeroCampo(i.quantidade)!));
    if (casasRuim >= 0) return falha(`Item ${casasRuim + 1}: ${MSG_CASAS.toLowerCase()}`, `item-${validos[casasRuim]._k}-quantidade`);
    const valorRuim = validos.findIndex((i) => i.valorEstimado.trim() !== "" && !((lerNumeroCampo(i.valorEstimado) ?? -1) >= 0));
    if (valorRuim >= 0) return falha(`Item ${valorRuim + 1}: o valor estimado não é um número válido.`, `item-${validos[valorRuim]._k}-estimado`);
    const corpo = {
      ...(editando ? { versao: pedido.versao } : { ordemServicoId: ordemServicoId ?? null, orcamentoId: orcamentoId ?? null, projetoId: projetoId ?? null }),
      compradorId: compradorId || null,
      fornecedorId: fornecedorId || null,
      prazoNecessario: prazo || null,
      observacao: observacao.trim() || null,
      ...(tipoCompra !== (pedido?.compra?.tipoCompra ?? "PRODUTO") && { tipoCompra }),
      motivo: ehAvulso ? motivo.trim() || MOTIVO_AVULSO_PADRAO : null,
      itens: validos.map((i) => ({
        id: i.id, produtoId: servico ? null : i.produtoId || null, descricao: i.descricao.trim(),
        quantidade: lerNumeroCampo(i.quantidade)!, unidade: i.unidade.trim() || "un",
        valorEstimado: i.valorEstimado.trim() === "" ? null : lerNumeroCampo(i.valorEstimado), ...(!servico && comFator(i)),
      })),
    };
    // Pedido novo com comprador: o servidor devolve o WhatsApp do aviso. A aba abre já no clique (depois do await o
    // navegador bloqueia o pop-up) e vai para o wa.me quando a resposta chega, ou fecha
    const aba = !editando && compradorId ? abaPendente() : null;
    setSalvando(true);
    try {
      const res = await gravarConferindoMudanca(editando ? `/api/pedidos-compra/${pedido.id}` : "/api/pedidos-compra", corpo, editando ? "PUT" : "POST");
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { aba?.fechar(); setErro(d.erro ?? "Não foi possível salvar o pedido. Tente de novo."); return; }
      if (d.whatsappUrl) aba?.ir(d.whatsappUrl); else aba?.fechar();
      onSalvo(d);
    } catch { aba?.fechar(); setErro("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }

  const semComprador = compradores !== null && compradores.length === 0;
  // Comprador já gravado que perdeu o acesso continua aparecendo (para não sumir sem querer)
  const opcoesComprador = compradores && pedido?.comprador && !compradores.some((c) => c.id === pedido.comprador!.id)
    ? [...compradores, { id: pedido.comprador.id, nome: `${pedido.comprador.nome} (sem acesso a Compras)` }]
    : compradores ?? [];

  return (
    <div className="space-y-4" data-form-secao data-editor-pedido={pedido?.id ?? "novo"}>
      {erro && (
        <div className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-3 py-2 flex items-center gap-2" role="alert" data-erro-pedido>
          <AlertCircle className="w-4 h-4 shrink-0" />{erro}
        </div>
      )}

      <div className="space-y-2" {...LINHAS_TECLADO}>
        {avisoDaOs && (
          <p className="flex items-center gap-1 text-xs text-ink-muted" role="status" data-compra-da-os>
            {avisoDaOs}
            <Dica rotulo="Itens preenchidos" texto="O material da OS, menos o que já foi separado, usado ou pedido e menos o saldo disponível. Entra só produto que controla estoque." />
          </p>
        )}
        <SugestoesCompra
          itens={sugestoes}
          jaNaLista={(sg) => itens.some((it) => it.produtoId === sg.produtoId)}
          onUsar={usarSugestao}
        />
        {itens.filter(daCompra).map((it) => {
          const u = it.produtoId ? ultimas[it.produtoId] : undefined;
          return (
            <div key={it._k} className="grid grid-cols-12 gap-2 items-end bg-white border border-surface-border rounded-lg p-2" data-item-editor {...linhaDoTeclado(!!it.produtoId || !!it.descricao.trim())}>
              {/* min-w-0: o nome longo do produto não invade a Descrição (VO-22) */}
              <div className={servico ? "hidden" : "col-span-12 md:col-span-4 min-w-0"}>
                <label className="text-[11px] text-ink-muted">Produto</label>
                <SeletorCadastro entidade="produtos" itens={produtos} filtrar={semKits} valor={it.produtoId} vazio="Manual / digitar" editavel onChange={(v) => escolherProduto(it._k, v)} />
              </div>
              <div className={cn("col-span-12 min-w-0", servico ? (comValores ? "md:col-span-7" : "md:col-span-9") : comValores ? "md:col-span-3" : "md:col-span-5")}>
                <label htmlFor={`item-${it._k}-descricao`} className="text-[11px] text-ink-muted">Descrição</label>
                <Input id={`item-${it._k}-descricao`} value={it.descricao} onChange={(e) => patch(it._k, { descricao: e.target.value })} placeholder={servico ? "Serviço contratado" : "Descrição do material"} data-campo="descricao" />
              </div>
              <div className={cn("md:col-span-1", comValores ? "col-span-3" : "col-span-5")}>
                <label htmlFor={`item-${it._k}-quantidade`} className="text-[11px] text-ink-muted">Qtd</label>
                <Input id={`item-${it._k}-quantidade`} inputMode="decimal" className={PLANILHA.numero} value={it.quantidade} onChange={(e) => patch(it._k, { quantidade: e.target.value })} data-campo="quantidade" />
              </div>
              <div className={cn("md:col-span-1", comValores ? "col-span-3" : "col-span-6")}>
                <label htmlFor={`item-${it._k}-unidade`} className="text-[11px] text-ink-muted">Un.</label>
                <Input id={`item-${it._k}-unidade`} value={it.unidade} onChange={(e) => mudarMedida(it._k, { unidade: e.target.value })} data-campo="unidade" />
              </div>
              {comValores && <div className="col-span-5 md:col-span-2">
                <label htmlFor={`item-${it._k}-estimado`} className="text-[11px] text-ink-muted">Estimado (R$/un.)</label>
                <Input id={`item-${it._k}-estimado`} inputMode="decimal" className={PLANILHA.numero} value={it.valorEstimado} onChange={(e) => patch(it._k, { valorEstimado: e.target.value, _auto: false })} placeholder="—" data-campo="valorEstimado" />
              </div>}
              <div className="col-span-1 flex justify-center pb-1.5">
                <button type="button" aria-label="Excluir item" title="Excluir item" onClick={() => setItens((l) => (l.length > 1 ? l.filter((x) => x._k !== it._k) : [novoItem()]))} className="p-1.5 text-ink-muted hover:text-atrasado">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
              {!servico && <ConversaoDoItem className="col-span-12" produtoId={it.produtoId} unidade={it.unidade} unidadeProduto={unidadeProduto(it)} fator={it.fator} quantidade={lerNumeroCampo(it.quantidade) ?? 0}
                  fornecedorId={fornecedorId} onFator={(fator) => mudarMedida(it._k, { fator })} />}
              {u && (
                <p className="col-span-12 text-[11px] text-ink-muted -mt-1" data-dica-ultima-compra={it.produtoId}>
                  {textoUltimaCompra(u, fmtDica)}
                  {sugerido(it, u) !== it.valorEstimado && (
                    <button type="button" className="ml-2 font-semibold text-acento hover:underline" onClick={() => patch(it._k, { valorEstimado: sugerido(it, u), _auto: false })} data-usar-ultima-compra>
                      usar
                    </button>
                  )}
                </p>
              )}
            </div>
          );
        })}
        <button type="button" onClick={() => setItens((l) => [...l, novoItem()])} className="inline-flex items-center gap-1.5 text-sm font-medium text-acento hover:underline px-2 py-1" data-adicionar-item data-nova-linha>
          <Plus className="w-4 h-4" /> Adicionar item
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3" data-form-grade="3">
        <FormField label="Tipo de compra" dica="Serviço de terceiro não entra no estoque: recebido, vira conta a pagar e custo da OS.">
          <Select value={tipoCompra} onChange={(e) => trocarTipo(e.target.value as TipoCompra)} disabled={jaChegou} aria-label="Tipo de compra" data-campo="tipoCompra">
            {TIPOS_COMPRA.map((t) => <option key={t} value={t}>{LABEL_TIPO_COMPRA[t]}</option>)}
          </Select>
        </FormField>
        <FormField label="Prazo necessário"><InputData value={prazo} onChange={setPrazo} aria-label="Prazo necessário" /></FormField>
        <FormField label="Comprador responsável">
          {semComprador && !pedido?.comprador ? (
            <p className="text-xs text-atencao-texto bg-atencao-claro border border-atencao/30 rounded-lg px-3 py-2" data-sem-comprador>
              Nenhum usuário ativo tem acesso a Compras. Conceda a permissão em Configurações › Perfis de acesso.
            </p>
          ) : (
            <Select value={compradorId} onChange={(e) => setCompradorId(e.target.value)} placeholder={compradores === null ? "Carregando…" : "Sem comprador"} data-campo="comprador">
              {opcoesComprador.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </Select>
          )}
        </FormField>
        <FormField label="Fornecedor" hint="Quem recebe o PC por e-mail/WhatsApp">
          {/* Cadastro único, fase 2: busca em todos os cadastros; quem é só Cliente ganha a etiqueta Fornecedor ao salvar */}
          <CampoCadastro papel="fornecedor" value={fornecedorId} placeholder="A definir" editavel onChange={(v) => setFornecedorId(v)} nome="fornecedorId" />
        </FormField>
        {ehAvulso && (
          <FormField label="Motivo (pedido avulso)">
            <Input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder={MOTIVO_AVULSO_PADRAO} data-campo="motivo" />
          </FormField>
        )}
      </div>
      <FormField label="Observação"><Textarea value={observacao} onChange={(e) => setObservacao(e.target.value)} rows={2} data-campo="observacao" /></FormField>

      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
        <Button variant="secondary" onClick={onCancelar} disabled={salvando}>Cancelar</Button>
        <Button loading={salvando} onClick={salvar} data-salvar-pedido>{editando ? "Salvar alterações" : "Solicitar compra"}</Button>
      </div>
    </div>
  );
}
