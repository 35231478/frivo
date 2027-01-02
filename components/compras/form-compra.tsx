"use client";

/**
 * NOVA COMPRA e EDITAR COMPRA em tela cheia, no padrão do Conta Azul: primeiro as informações (tipo, movimento, datas,
 * fornecedor, categoria e centro), depois os itens com o total de cada linha, o Total da compra (desconto, frete, seguro,
 * impostos e outros custos), o pagamento com as parcelas, os anexos e, no pé, Cancelar e Salvar.
 *
 *  - Compra: salvar dá entrada no estoque e gera as contas a pagar, na hora;
 *  - Pedido de compra: entra como previsão no fluxo de caixa até a mercadoria chegar;
 *  - Cotação: só os itens são obrigatórios;
 *  - Pedido recorrente: o Pedido de compra com Repetir compra ligado;
 *  - Cancelada: só o registro, sem estoque nem financeiro. Na compra que já existe, só pede o motivo.
 * A compra nova também pode atender uma nota já lançada: ela se liga à nota ao salvar, e nada é lançado de novo.
 * Na compra que entrou pela nota, fornecedor, data, itens, valores e pagamento aparecem travados; o resto se edita.
 * O que falta em cada caso é a regra de lib/compras/movimento › faltaNaCompra, a mesma da rota.
 */
import { enviarConferindoRepetida } from "@/lib/ao-mesmo-tempo/enviar";
import { gravarConferindoMudanca } from "@/lib/ao-mesmo-tempo/gravar";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, Lock, Plus, Trash2 } from "lucide-react";
import { LINHAS_TECLADO, linhaDoTeclado } from "@/components/ui/linhas-teclado";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/ui/form-field";
import { InputData } from "@/components/ui/input-data";
import { InputHora } from "@/components/ui/input-hora";
import { InputDinheiro } from "@/components/ui/input-dinheiro";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { RodapeTelaCheia, useTelaCheia } from "@/components/ui/tela-cheia";
import { toast } from "@/components/ui/avisos";
import { PrimeiraVez } from "@/components/ui/sem-dado";
import { Dica } from "@/components/ui/dica";
import { SeletorCadastro, useCadastro } from "@/components/cadastros/seletor-cadastro";
import { CampoCadastro } from "@/components/cadastros/campo-cadastro";
import { SeletorCategoria } from "@/components/financeiro/seletor-categoria";
import { AnexosDaConta, EscolherAnexos, ListaAnexos, conferirArquivos, enviarAnexos } from "@/components/financeiro/lancamento/bloco-anexos";
import { BlocoPagamento, usePagamentoCompra } from "@/components/compras/pagamento-compra";
import { SugestoesCompra, useSugestoesCompra } from "@/components/compras/sugestoes-compra";
import { VincularNota } from "@/components/compras/vincular-nota";
import { abaPendente } from "@/components/orcamento/envio-proposta";
import { chaveHojeBR, horaBR } from "@/lib/fuso";
import { marcarFormularioSalvo } from "@/lib/ui/sair-sem-salvar";
import { cn, formatarData, formatarMoeda } from "@/lib/utils";
import { PLANILHA } from "@/lib/planilha";
import { comoComprou, fatorDigitadoVale, aceitaConversao, valorPelaConversao } from "@/lib/compras/item-medida";
import { ConversaoDoItem } from "@/components/compras/conversao-item";
import { formatarFator } from "@/lib/estoque/preco";
import { LABEL_MOVIMENTO, LABEL_TIPO_COMPRA, SEM_CUSTOS, TIPOS_COMPRA, faltaNaCompra, totaisDaCompra, totalDaLinha, type CustosCompra, type MovimentoTela, type TipoCompra } from "@/lib/compras/movimento";
import { FREQUENCIAS, LABEL_FREQUENCIA, somarPeriodo, type Frequencia } from "@/lib/compras/recorrencia";
import { descontoEmReais } from "@/lib/compras/recebimento";
import type { ProdutoParaComprar, SugestaoCompra } from "@/lib/compras/sugestao-compra";
import { MOTIVO_AVULSO_PADRAO, lerNumeroCampo, numeroParaCampo, textoUltimaCompra, type PedidoTela, type UltimaCompra } from "@/lib/compras/pedido";
import type { NotaDisponivel } from "@/lib/compras/notas-disponiveis-server";
import type { DadosDaNota } from "@/lib/compras/compra-com-nota-server";
import { round2 } from "@/lib/arredondar";
import { useSalvarUmaVez } from "@/components/ui/use-salvar-uma-vez";

interface ItemForm {
  _k: string; id: string | null; produtoId: string; descricao: string; quantidade: string; unidade: string; valor: number | null;
  /** Conversão de unidade de medida: 1 [unidade] = fator [unidade do produto] */
  fator: string; /** A unidade do produto, do pedido gravado (até a lista de produtos carregar) */ unidadeProduto?: string;
  /** Produto escolhido agora: o valor vem da última compra (até a pessoa mexer nele) */
  _auto: boolean;
}
let seq = 0;
const textoFator = (f: number) => formatarFator(f).replace(/\./g, "");
const novoItem = (): ItemForm => ({ _k: `c${++seq}`, id: null, produtoId: "", descricao: "", quantidade: "1", unidade: "un", valor: null, fator: "", _auto: false });
const doPedido = (i: PedidoTela["itens"][number], copia: boolean): ItemForm => ({
  _k: copia ? `c${++seq}` : i.id, id: copia ? null : i.id, produtoId: i.produtoId ?? "", descricao: i.descricao, quantidade: numeroParaCampo(comoComprou(i).quantidade), unidade: comoComprou(i).unidade,
  valor: valorDaCompra(i), fator: i.medida ? textoFator(i.medida.fator) : "", unidadeProduto: i.medida ? i.unidade : undefined, _auto: false,
});
/** O preço por unidade da compra: o do recebimento sem NF, que é por unidade do produto, volta ao rolo */
function valorDaCompra(i: PedidoTela["itens"][number]): number | null {
  const v = i.valorCompra ?? i.valorEstimado;
  return !i.medida || v == null ? v : i.valorEstimado != null && Math.abs(v - i.valorEstimado) < 1e-6 ? i.medida.valor : round2((v * i.quantidade) / i.medida.quantidade);
}
/** O item como veio na nota: a quantidade que chegou e o preço pago */
const comoVeio = (i: PedidoTela["itens"][number]): ItemForm => ({ ...doPedido(i, false), ...(i.recebido > 0 && { quantidade: numeroParaCampo(i.recebido), unidade: i.unidade, fator: "", valor: Math.round((i.valorPago ?? 0) * 100) / 100 }) });
const daNotaFiscal = (n: NotaDisponivel) => n.itens.map((i): ItemForm => ({ ...novoItem(), produtoId: i.produtoId ?? "", descricao: i.descricao, quantidade: numeroParaCampo(i.quantidade), unidade: i.unidade, valor: i.valorUnitario }));

/** As opções do Tipo de movimento: as do Conta Azul. O recorrente é o Pedido de compra com Repetir compra ligado */
type Escolha = MovimentoTela | "RECORRENTE";
const CUSTOS: { id: keyof CustosCompra; rotulo: string }[] = [
  { id: "desconto", rotulo: "Desconto" }, { id: "frete", rotulo: "Frete" }, { id: "seguro", rotulo: "Seguro" }, { id: "impostos", rotulo: "Impostos" }, { id: "outrasDespesas", rotulo: "Outros custos" },
];

/** O desconto em R$ ou %, com o seletor de dois lados antes do campo, como no Conta Azul */
function CampoDesconto({ valor, percentual, onValor, onTipo, ...campo }: { valor: number; percentual: boolean; onValor: (v: number) => void; onTipo: (percentual: boolean) => void; id?: string }) {
  return (
    <div className="flex" data-desconto-compra>
      <div className="flex shrink-0 overflow-hidden rounded-l-lg border border-r-0 border-surface-border bg-white" role="group" aria-label="Desconto em">
        {[false, true].map((pct) => (
          <button key={String(pct)} type="button" aria-pressed={percentual === pct} onClick={() => { if (pct !== percentual) onTipo(pct); }} data-desconto-tipo={pct ? "%" : "R$"}
            className={cn("w-11 text-xs font-semibold transition-colors", pct && "border-l border-surface-border", percentual === pct ? "bg-acento text-white" : "text-ink-muted hover:bg-surface-alt")}>
            {pct ? "%" : "R$"}
          </button>
        ))}
      </div>
      <div className="min-w-0 flex-1"><InputDinheiro {...campo} valor={valor || null} onChange={(v) => onValor(v ?? 0)} semPrefixo className="rounded-l-none" data-custo="desconto" /></div>
    </div>
  );
}
(CampoDesconto as unknown as { campoDeFormulario: boolean }).campoDeFormulario = true;

const DICA_MOVIMENTO = "Cotação: sem efeito no estoque nem no financeiro. Pedido: previsão no fluxo de caixa. Compra: entra no estoque e gera as contas a pagar ao salvar.";
const DICA_DATA = "A data da compra é a competência das contas a pagar.";
const DICA_CUSTOS = "Frete, seguro, impostos e outros custos, menos o desconto, entram no custo de cada item pelo valor dele.";

const DICA_TRAVA = "O que veio da nota não muda aqui. Para lançar de novo, exclua a compra: a nota volta a ficar por lançar.";
const DICA_NOTA = "A nota já lançada deu a entrada no estoque e as contas a pagar: a compra só se liga a ela.";

const CARD = "bg-white rounded-card shadow-card border border-surface-border p-5 sm:p-6 space-y-5";
const TITULO = "text-base font-semibold text-ink";
const fmtDica = { moeda: formatarMoeda, data: (d: string | Date) => formatarData(d) };

export function FormCompra({ pedido, modelo, inicial, itensIniciais, notaFixa, daNotaLancada, movimentoInicial = "PEDIDO", temFinanceiro, podeLancar }: {
  /** Editando esta compra; sem ela, uma nova */
  pedido?: PedidoTela;
  /** Duplicar: a compra nova começa com os dados desta */
  modelo?: PedidoTela;
  /** A nota importada em PDF: o fornecedor, a data e o número já preenchidos */
  inicial?: { fornecedorId: string; codigoReferencia: string; dataCompra: string };
  /** Situação do estoque › Comprar: os produtos escolhidos, com o que falta de cada um */
  itensIniciais?: ProdutoParaComprar[];
  /** Editar na nota lançada sem pedido: a compra nasce ligada a esta nota, com o que veio dela travado */
  notaFixa?: NotaDisponivel & { fornecedorId: string };
  /** Compra com nota: a categoria, o centro e as contas a pagar que a nota gerou */
  daNotaLancada?: DadosDaNota;
  movimentoInicial?: "COTACAO" | "PEDIDO" | "COMPRA";
  /** Módulo Financeiro ligado: sem ele, não há categoria nem pagamento */
  temFinanceiro: boolean;
  /** Compras › gerenciar: pode escolher Compra */
  podeLancar: boolean;
}) {
  const router = useRouter();
  const telaCheia = useTelaCheia();
  const erros = useErrosDoFormulario();
  const hoje = chaveHojeBR();
  const de = pedido ?? modelo, c = de?.compra;
  const editando = !!pedido;
  const recebida = editando && !!c?.recebidaEm;
  const parcial = pedido?.status === "PARCIAL";
  /** Entrou pela nota: o que veio dela fica à vista, travado */
  const pelaNota = !!notaFixa || (editando && !!c?.pelaNota);
  const avulso = !de || de.origem.tipo === "AVULSO";

  const { itens: produtos } = useCadastro("produtos");
  const [compradores, setCompradores] = useState<{ id: string; nome: string }[] | null>(null);
  const [ultimas, setUltimas] = useState<Record<string, UltimaCompra | null>>({});

  const [tipo, setTipo] = useState<TipoCompra>(c?.tipoCompra ?? "PRODUTO");
  // A cópia de uma compra começa como Pedido: a mercadoria nova ainda não chegou
  const [movimento, setMovimento] = useState<MovimentoTela>(pedido ? c!.movimento : modelo ? (c?.movimento === "COTACAO" ? "COTACAO" : "PEDIDO") : movimentoInicial);
  const [fornecedorId, setFornecedorId] = useState(de?.fornecedor?.id ?? notaFixa?.fornecedorId ?? inicial?.fornecedorId ?? "");
  const [prazo, setPrazo] = useState(pedido?.prazoNecessario ?? "");
  const [dataCompra, setDataCompra] = useState(pedido ? c?.dataCompra ?? pedido.criadoEm.slice(0, 10) : notaFixa?.dataEmissao || inicial?.dataCompra || hoje);
  const [recebidoEm, setRecebidoEm] = useState(c?.recebidaEm && editando ? c.recebidaEm.data : hoje);
  const [recebidoHora, setRecebidoHora] = useState(() => (c?.recebidaEm && editando ? c.recebidaEm.hora : horaBR(new Date())));
  const [codigo, setCodigo] = useState(editando ? c?.codigoReferencia ?? "" : inicial?.codigoReferencia ?? "");
  const [centro, setCentro] = useState(c?.centroCusto?.id ?? daNotaLancada?.centroCusto?.id ?? "");
  const [categoria, setCategoria] = useState(c?.categoria?.id ?? daNotaLancada?.categoria?.id ?? "");
  const [itens, setItens] = useState<ItemForm[]>(() => (notaFixa ? daNotaFiscal(notaFixa) : pelaNota && pedido ? pedido.itens.map(comoVeio) : de?.itens.length ? de.itens.map((i) => doPedido(i, !editando))
    : itensIniciais?.length ? itensIniciais.map((i) => ({ ...novoItem(), ...i, quantidade: numeroParaCampo(i.quantidade), _auto: i.valor === null })) : [novoItem()]));
  const [digitados, setCustos] = useState<CustosCompra>(c?.custos ?? SEM_CUSTOS);
  // O desconto em % (null = em R$): vale sobre os itens e acompanha a quantidade e o valor; grava em reais, como no Receber
  const [descontoPct, setDescontoPct] = useState<number | null>(null);
  const [repetir, setRepetir] = useState(false);
  const [frequencia, setFrequencia] = useState<Frequencia>("MENSAL");
  const [intervalo, setIntervalo] = useState("1");
  const [proximaEm, setProximaEm] = useState(() => somarPeriodo(hoje, "MENSAL", 1));
  const [fimEm, setFimEm] = useState("");
  const [compradorId, setCompradorId] = useState(de?.comprador?.id ?? "");
  const [motivo, setMotivo] = useState(de?.motivo ?? "");
  const [observacao, setObservacao] = useState(de?.observacao ?? "");
  const [motivoCancelamento, setMotivoCancelamento] = useState("");
  const [arquivos, setArquivos] = useState<File[]>([]);
  const { salvando, comecar, terminar, vaiSair } = useSalvarUmaVez();
  const [notas, setNotas] = useState(pedido?.notas ?? []);
  /** Compra nova: a nota já lançada que ela atende. Liga ao salvar; a entrada e as contas são as da nota */
  const [nota, setNota] = useState<NotaDisponivel | null>(notaFixa ?? null);

  const unidadeProduto = (it: ItemForm) => produtos.find((p) => p.id === it.produtoId)?.unidade ?? it.unidadeProduto;
  const fatorDe = (it: ItemForm) => { const f = lerNumeroCampo(it.fator); return !pelaNota && aceitaConversao(it.produtoId, it.unidade, unidadeProduto(it)) && fatorDigitadoVale(f) ? f : null; };
  const comFator = (it: ItemForm) => { const f = fatorDe(it); return f != null && { fatorConversao: f }; };
  const linhas = useMemo(() => itens.filter((i, k) => i.descricao.trim() || i.produtoId || k === 0)
    .map((i) => ({ _k: i._k, id: i.id, produtoId: i.produtoId || null, descricao: i.descricao.trim(), quantidade: lerNumeroCampo(i.quantidade) ?? 0, unidade: i.unidade.trim() || "un", valorEstimado: i.valor, ...comFator(i) })), // eslint-disable-next-line react-hooks/exhaustive-deps -- fatorDe lê só itens e produtos
  [itens, produtos]);
  const custos = useMemo<CustosCompra>(() => (descontoPct == null ? digitados
    : { ...digitados, desconto: descontoEmReais(totaisDaCompra(linhas, SEM_CUSTOS).itens, { percentual: descontoPct }) }), [digitados, descontoPct, linhas]);
  /** Com nota, o total é o dela: o que passa dos itens (IPI, ICMS ST, frete e desconto da nota) vai numa linha só */
  const totalNota = !pelaNota ? null : notaFixa ? { total: notaFixa.valorTotal, daNota: notaFixa.valorTotal - totaisDaCompra(linhas, SEM_CUSTOS).itens } : c?.resumo ?? null;
  const totais = useMemo(() => totaisDaCompra(linhas, custos), [linhas, custos]);
  const pagamento = usePagamentoCompra({
    formaPagamento: c?.formaPagamento, contaBancariaId: c?.conta?.id, gerarFinanceiro: c?.gerarFinanceiro,
    ...(editando ? { parcelas: c?.parcelas } : { condicao: c && c.parcelas.length > 1 ? c.parcelas.length : undefined }),
  }, Math.max(0, totais.total), dataCompra);

  const escolha: Escolha = movimento === "PEDIDO" && repetir ? "RECORRENTE" : movimento;
  const cotacao = movimento === "COTACAO", compra = movimento === "COMPRA", cancelada = movimento === "CANCELADA";
  /** A compra que já existe só pede o motivo para virar Cancelada; a nova é registrada inteira */
  /** Nada valendo no estoque nem nas contas (cancelada, concluída sem NF): enquanto o tipo não muda, o resto não se edita */
  const mesmoTipo = editando && !!c?.soTipo && movimento === c.movimento;
  const soMotivo = (cancelada && editando) || mesmoTipo;
  const trava = editando ? c?.travaMovimento ?? null : null;
  const ligaNota = podeLancar && !editando && !cotacao && !cancelada;
  const daNota = ligaNota && !!nota, compraDaNota = daNota && compra;
  const comFinanceiro = temFinanceiro && !cotacao && !cancelada && !compraDaNota && !pelaNota;
  const sugestoes = useSugestoesCompra(!editando && !modelo && !pelaNota && tipo === "PRODUTO");

  useEffect(() => {
    fetch("/api/compras/compradores").then((r) => r.json()).then((d) => setCompradores(Array.isArray(d) ? d : [])).catch(() => setCompradores([]));
  }, []);

  useEffect(() => {
    if (inicial?.fornecedorId) escolherFornecedor(inicial.fornecedorId);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só ao abrir
  }, []);

  // A categoria e o centro do fornecedor entram sozinhos só no que ainda está vazio
  function escolherFornecedor(id: string) {
    if (id !== fornecedorId) { setNota(null); erros.limpar("notaCompraId"); }
    setFornecedorId(id);
    if (!id || !temFinanceiro || (categoria && centro)) return;
    fetch(`/api/compras/padrao-fornecedor?fornecedorId=${encodeURIComponent(id)}`).then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (d?.categoriaId) { setCategoria((v) => v || d.categoriaId); erros.limpar("categoriaId"); }
      if (d?.centroCustoId) setCentro((v) => v || d.centroCustoId);
    }).catch(() => {});
  }

  // Última compra dos produtos escolhidos (busca só os que ainda não vieram)
  const ids = useMemo(() => [...new Set(itens.map((i) => i.produtoId).filter(Boolean))].sort().join(","), [itens]);
  useEffect(() => {
    const faltam = ids.split(",").filter((id) => id && !(id in ultimas));
    if (!faltam.length) return;
    let vivo = true;
    fetch(`/api/compras/ultima-compra?produtoIds=${encodeURIComponent(faltam.join(","))}`).then((r) => (r.ok ? r.json() : {}))
      .then((d: Record<string, UltimaCompra>) => { if (vivo) setUltimas((u) => ({ ...u, ...Object.fromEntries(faltam.map((id) => [id, d?.[id] ?? null])) })); })
      .catch(() => {});
    return () => { vivo = false; };
  }, [ids, ultimas]);
  useEffect(() => {
    setItens((lista) => {
      let mudou = false;
      const nova = lista.map((it) => {
        const u = it._auto && it.produtoId ? ultimas[it.produtoId] : undefined;
        if (u === undefined) return it;
        mudou = true;
        return { ...it, _auto: false, valor: it.valor ?? sugerido(it, u) };
      });
      return mudou ? nova : lista;
    });
  }, [ultimas]);

  /** O preço da última compra é por unidade do produto: na linha convertida, vale o do rolo */
  function sugerido(it: ItemForm, u: UltimaCompra | null | undefined) { return u && u.valorUnitario > 0 ? round2(u.valorUnitario * (fatorDe(it) ?? 1)) : null; }
  /** Mudou a unidade ou o fator: o valor que veio da última compra acompanha; o digitado fica */
  const mudarMedida = (k: string, p: Pick<Partial<ItemForm>, "unidade" | "fator">) => setItens((l) => l.map((it) => {
    if (it._k !== k) return it;
    const novo = { ...it, ...p };
    return { ...novo, valor: valorPelaConversao(it.valor, ultimas[it.produtoId]?.valorUnitario ?? null, fatorDe(it) ?? 1, fatorDe(novo) ?? 1) };
  }));
  const patch = (k: string, p: Partial<ItemForm>) => setItens((l) => l.map((it) => (it._k === k ? { ...it, ...p } : it)));
  function escolherProduto(k: string, produtoId: string) {
    const prod = produtos.find((p) => p.id === produtoId);
    patch(k, { produtoId, ...(prod && { descricao: String(prod.nome), unidade: typeof prod.unidade === "string" ? prod.unidade : "un", fator: "", valor: null }), _auto: !!produtoId });
  }
  function usarSugestao(sg: SugestaoCompra) {
    const linha: ItemForm = { ...novoItem(), produtoId: sg.produtoId, descricao: sg.nome, unidade: sg.unidade, quantidade: sg.faltam > 0 ? numeroParaCampo(sg.faltam) : "1", valor: sg.valorUnitario ?? null };
    setItens((l) => {
      const vazia = l.findIndex((it) => !it.produtoId && !it.descricao.trim());
      return vazia < 0 ? [...l, linha] : l.map((it, k) => (k === vazia ? { ...linha, _k: it._k } : it));
    });
  }
  // A compra ainda sem itens começa com os da nota
  function escolherNota(n: NotaDisponivel) {
    setNota(n); erros.limpar("notaCompraId");
    if (itens.some((i) => i.produtoId || i.descricao.trim()) || !n.itens.length) return;
    setItens(daNotaFiscal(n));
  }
  function escolherMovimento(v: Escolha) {
    if (v === "RECORRENTE") { setMovimento("PEDIDO"); setRepetir(true); }
    else { setMovimento(v); if (v === "PEDIDO" || v === "CANCELADA") setRepetir(false); }
    erros.limparTudo();
  }

  const jaRepete = c?.recorrencia && editando ? c.recorrencia : null;
  const dados = () => ({
    tipoCompra: tipo, movimento, motivoCancelamento: motivoCancelamento.trim() || null, dataCompra: dataCompra || null, codigoReferencia: codigo.trim() || null,
    categoriaId: categoria || null, centroCustoId: centro || null, ...pagamento.corpo(), ...custos, parcelas: comFinanceiro && pagamento.gerar ? pagamento.plano : [],
    dataRecebimento: compra ? recebidoEm || null : null, horaRecebimento: compra && recebidoHora ? recebidoHora : null,
    repetir: repetir && !cancelada && !jaRepete ? { frequencia, intervalo: Math.min(12, Math.max(1, Math.trunc(Number(intervalo)) || 1)), proximaEm, fimEm: fimEm || null } : null,
    fornecedorId: fornecedorId || null, prazoNecessario: prazo || null, compradorId: compradorId || null, observacao: observacao.trim() || null,
    motivo: avulso ? motivo.trim() || MOTIVO_AVULSO_PADRAO : null,
    itens: linhas.map(({ _k, ...i }) => i),
    // A rota não troca nada disto na compra com nota: vai o que já está gravado
    ...(pelaNota && editando && { itens: pedido.itens.map((i) => ({ id: i.id, produtoId: i.produtoId, descricao: i.descricao, quantidade: i.quantidade, unidade: i.unidade, valorEstimado: i.valorEstimado })) }),
  });
  /** A compra com nota não confere o que está travado: só a categoria das contas e a repetição */
  function faltaComNota(): Record<string, string> {
    const e: Record<string, string> = {};
    if (temFinanceiro && !categoria && daNotaLancada?.categoria) e.categoriaId = "Escolha a categoria.";
    const f = faltaNaCompra({ ...dados(), custos, gerarFinanceiro: false }, chaveHojeBR(), false);
    for (const campo of ["proximaEm", "fimEm"]) if (f[campo]) e[campo] = f[campo];
    return e;
  }

  async function salvar() {
    const d = dados();
    const falta = mesmoTipo ? { movimento: "Escolha outro tipo de movimento." } : pelaNota ? faltaComNota() : faltaNaCompra({ ...d, nova: !editando, custos, gerarFinanceiro: pagamento.gerar && !compraDaNota }, chaveHojeBR(), temFinanceiro);
    if (!erros.validar((descontoPct ?? 0) > 100 ? { ...falta, desconto: "O desconto em % vai de 0 a 100." } : falta)) return;
    if (!comecar()) return;
    // Compra nova com comprador: o aviso dele abre no WhatsApp (a aba nasce no clique, senão o navegador bloqueia)
    const aba = !editando && !cancelada && compradorId ? abaPendente() : null;
    try {
      const res = editando ? await gravarConferindoMudanca(`/api/pedidos-compra/${pedido.id}`, { ...d, versao: pedido.versao })
        : await enviarConferindoRepetida("/api/pedidos-compra", {
          ...d, notaCompraId: daNota ? nota!.id : null, ...(notaFixa && { classificarContas: true }), ordemServicoId: modelo?.origem.os?.id ?? null, orcamentoId: modelo?.origem.os ? null : modelo?.origem.orcamento?.id ?? null, projetoId: modelo?.origem.obra?.id ?? null,
        }, "POST", () => aba?.fechar());
      const r = await res.json().catch(() => ({}));
      if (!res.ok) { aba?.fechar(); erros.erroDaApi(r, "Não foi possível salvar a compra. Tente de novo."); return; }
      if (r.whatsappUrl) aba?.ir(r.whatsappUrl); else aba?.fechar();
      const { falhas } = arquivos.length ? await enviarAnexos(r.id, arquivos, "/api/pedidos-compra") : { falhas: [] };
      toast(cancelada && editando ? "Compra cancelada." : "Compra salva.");
      for (const a of (r.avisos ?? []) as string[]) toast(a, "info");
      for (const f of falhas) toast(`O arquivo “${f.nome}” não foi anexado: ${f.erro}`, "erro");
      vaiSair();
      if (telaCheia) telaCheia.voltar({ salvo: true }); else { router.push("/compras/pedidos"); router.refresh(); }
    } catch { aba?.fechar(); erros.definirGeral("Sem conexão. Tente de novo."); } finally { terminar(); }
  }

  const opcoesComprador = compradores && de?.comprador && !compradores.some((x) => x.id === de.comprador!.id)
    ? [...compradores, { id: de.comprador.id, nome: `${de.comprador.nome} (sem acesso a Compras)` }] : compradores ?? [];
  const podeRepetir = !jaRepete && !cancelada;
  const botoes = (
    <div className="flex items-center justify-between gap-3" data-rodape-compra>
      <Button type="button" variant="secondary" disabled={salvando} onClick={() => (telaCheia ? telaCheia.voltar() : router.push("/compras/pedidos"))}>Cancelar</Button>
      <Button type="button" loading={salvando} onClick={salvar} data-salvar-pedido>Salvar</Button>
    </div>
  );

  return (
    <ErrosDoFormulario valor={erros}>
      <div ref={erros.ref} className="space-y-5 pb-4" data-form-compra={pedido?.id ?? "nova"}>
        <ResumoDeErros />
        {pelaNota && (
          <p className="flex items-start gap-2 text-sm text-ink bg-surface-alt border border-surface-border rounded-lg px-3 py-2" data-aviso-compra-com-nota>
            <Lock className="w-4 h-4 mt-0.5 shrink-0 text-ink-muted" aria-hidden />
            <span>Fornecedor, data, itens, valores e pagamento vêm da nota e ficam travados. <Dica texto={DICA_TRAVA} rotulo="Compra com nota" /></span>
          </p>
        )}
        {recebida && !cancelada && (
          <p className="flex items-start gap-2 text-sm text-atencao-texto bg-atencao-claro border border-atencao/30 rounded-lg px-3 py-2" data-aviso-compra-lancada>
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden /> Compra já lançada: mudar itens, valores ou pagamento refaz a entrada no estoque e as contas a pagar.
          </p>
        )}

        <section className={CARD} aria-labelledby="titulo-info-compra" data-bloco="informacoes">
          <h2 id="titulo-info-compra" className={TITULO}>Informações da compra</h2>
          {/* Como no Conta Azul, o Repetir compra fecha a linha do código; no celular, código e centro de custo dividem a linha */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <FormField label="Tipo de compra" className="max-sm:col-span-2">
              <div className="flex rounded-lg border border-surface-border overflow-hidden" role="radiogroup" aria-label="Tipo de compra" data-tipo-compra={tipo}>
                {TIPOS_COMPRA.map((t) => (
                  <button key={t} type="button" role="radio" aria-checked={tipo === t} disabled={parcial || soMotivo || pelaNota} onClick={() => setTipo(t)}
                    className={cn("flex-1 px-1 sm:px-2 py-2 text-sm whitespace-nowrap disabled:opacity-60", tipo === t ? "bg-acento-claro text-acento font-semibold" : "bg-white text-ink-muted hover:bg-surface-alt")}>
                    <span className="sm:hidden xl:inline">{LABEL_TIPO_COMPRA[t]}</span><span className="hidden sm:inline xl:hidden">{t === "PRODUTO" ? "Produtos" : "Serviços"}</span>
                  </button>
                ))}
              </div>
            </FormField>
            <FormField label="Tipo de movimento" name="movimento" valor={escolha} required dica={DICA_MOVIMENTO} hint={trava} className="max-sm:col-span-2">
              <Select value={escolha} onChange={(e) => escolherMovimento(e.target.value as Escolha)} disabled={pelaNota || !!trava} data-tipo-movimento>
                {!parcial && <option value="COTACAO">{LABEL_MOVIMENTO.COTACAO}</option>}
                {!jaRepete && !recebida && <option value="RECORRENTE">Pedido recorrente</option>}
                <option value="PEDIDO">{LABEL_MOVIMENTO.PEDIDO}</option>
                {podeLancar && !parcial && <option value="COMPRA">{LABEL_MOVIMENTO.COMPRA}</option>}
                {!parcial && <option value="CANCELADA">{LABEL_MOVIMENTO.CANCELADA}</option>}
              </Select>
            </FormField>
            <FormField label="Número do pedido" className="max-sm:col-span-2"><Input value={pedido?.numero ?? "Gerado ao salvar"} disabled data-numero-pedido /></FormField>
            {soMotivo && !mesmoTipo ? (
              <FormField label="Motivo do cancelamento" name="motivoCancelamento" required className="max-sm:col-span-2">
                <Input value={motivoCancelamento} onChange={(e) => setMotivoCancelamento(e.target.value)} maxLength={500} data-motivo-cancelamento />
              </FormField>
            ) : (
              <FormField label="Fornecedor" name="fornecedorId" valor={fornecedorId} required={!cotacao} className="max-sm:col-span-2">
                <CampoCadastro papel="fornecedor" value={fornecedorId} placeholder={cotacao ? "A definir" : "Selecione…"} editavel={!pelaNota && !mesmoTipo} disabled={pelaNota || mesmoTipo} initialLabel={de?.fornecedor?.nome} onChange={escolherFornecedor} nome="fornecedorId" />
              </FormField>
            )}
          </div>
          {!soMotivo && (
            <>
              {cancelada && (
                <FormField label="Motivo do cancelamento" name="motivoCancelamento" required>
                  <Input value={motivoCancelamento} onChange={(e) => setMotivoCancelamento(e.target.value)} maxLength={500} data-motivo-cancelamento />
                </FormField>
              )}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <FormField label={compra ? "Data prevista" : "Data prevista para recebimento"} name="prazoNecessario" valor={prazo} required={movimento === "PEDIDO"}>
                  <InputData value={prazo} onChange={setPrazo} aria-label="Data prevista para recebimento" />
                </FormField>
                <FormField label="Data da compra" name="dataCompra" valor={dataCompra} required={!cotacao} dica={DICA_DATA}>
                  <InputData value={dataCompra} onChange={setDataCompra} disabled={pelaNota} aria-label="Data da compra" />
                </FormField>
                {compra && !daNota && !pelaNota && (
                  <>
                    <FormField label="Data de recebimento" name="dataRecebimento" valor={recebidoEm} required>
                      <InputData value={recebidoEm} onChange={setRecebidoEm} aria-label="Data de recebimento" />
                    </FormField>
                    <FormField label="Hora de recebimento" name="horaRecebimento" valor={recebidoHora}>
                      <InputHora value={recebidoHora} onChange={setRecebidoHora} aria-label="Hora de recebimento" />
                    </FormField>
                  </>
                )}
              </div>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 max-sm:items-end">
                <FormField label="Código de referência" name="codigoReferencia"><Input value={codigo} onChange={(e) => setCodigo(e.target.value)} maxLength={60} placeholder="Opcional" data-codigo-referencia /></FormField>
                {temFinanceiro && (
                  <>
                    <FormField label="Centro de custo" name="centroCustoId" valor={centro}>
                      <SeletorCadastro entidade="centros-custo" valor={centro} vazio="Opcional" editavel onChange={(v) => setCentro(v)} nome="centroCustoId" />
                    </FormField>
                    <FormField label="Categoria de despesa" name="categoriaId" valor={categoria} required={comFinanceiro ? pagamento.gerar : pelaNota && !!daNotaLancada?.categoria} className="max-sm:col-span-2">
                      <SeletorCategoria tipo="DESPESA" valor={categoria} placeholder="Selecione…" onChange={setCategoria} nome="categoriaId" />
                    </FormField>
                  </>
                )}
                {podeRepetir && (
                  <div className="max-sm:col-span-2 self-end w-fit sm:[&>label]:py-[7px]" data-repetir-compra><ToggleSwitch checked={repetir} onChange={setRepetir} label="Repetir compra" dica="Cria o pedido recorrente com estes itens, a categoria, os custos e o pagamento. Cada repetição é um pedido de compra." /></div>
                )}
              </div>
              {jaRepete ? (
                <p className="text-sm text-ink-muted" data-ja-repete>Compra do pedido recorrente <Link href="/compras/pedidos?mov=recorrente" className="text-acento hover:underline">{jaRepete.nome}</Link>.</p>
              ) : podeRepetir && repetir && (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4" data-repeticao-compra>
                  <FormField label="Repetir"><Select value={frequencia} onChange={(e) => { const f = e.target.value as Frequencia; setFrequencia(f); setProximaEm(somarPeriodo(hoje, f, Number(intervalo) || 1)); }}>
                    {FREQUENCIAS.map((f) => <option key={f} value={f}>{LABEL_FREQUENCIA[f]}</option>)}
                  </Select></FormField>
                  <FormField label="Intervalo" name="repetir.intervalo"><Input value={intervalo} inputMode="numeric" onChange={(e) => setIntervalo(e.target.value.replace(/\D/g, "").slice(0, 2))} aria-label="Intervalo da repetição" /></FormField>
                  <FormField label="Próxima data" name="proximaEm" valor={proximaEm} required><InputData value={proximaEm} onChange={setProximaEm} aria-label="Próxima data" /></FormField>
                  <FormField label="Fim" name="fimEm" valor={fimEm}><InputData value={fimEm} onChange={setFimEm} aria-label="Fim da repetição" /></FormField>
                </div>
              )}
            </>
          )}
        </section>

        {!soMotivo && (
          <>
            <section className={CARD} aria-labelledby="titulo-itens-compra" data-bloco="itens" {...LINHAS_TECLADO}>
              <h2 id="titulo-itens-compra" className={TITULO}>Itens da compra</h2>
              {tipo === "PRODUTO" && !pelaNota && <SugestoesCompra itens={sugestoes} jaNaLista={(sg) => itens.some((it) => it.produtoId === sg.produtoId)} onUsar={usarSugestao} />}
              <FormField label="Itens" name="itens" rotuloOculto>
                <fieldset disabled={pelaNota} className="min-w-0 space-y-3 lg:space-y-2" data-itens-travados={pelaNota || undefined}>
                  <div className={cn("hidden lg:grid gap-3 text-xs font-semibold text-ink-muted px-0.5", GRADE[tipo])} aria-hidden>
                    {tipo === "PRODUTO" ? <><span>Produto</span><span>Detalhes do item</span></> : <span>Serviço</span>}
                    <span className="text-right">Quantidade</span><span>Un.</span><span className="text-right">Valor unitário (R$)</span><span className="text-right">Total (R$)</span><span />
                  </div>
                  {itens.map((it, k) => {
                    const j = linhas.findIndex((l) => l._k === it._k);
                    const campo = (c: string) => (j >= 0 ? `itens.${j}.${c}` : undefined);
                    const u = it.produtoId ? ultimas[it.produtoId] : undefined;
                    const semRotulo = "lg:[&_label]:sr-only";
                    return (
                      <div key={it._k} className="border border-surface-border lg:border-0 rounded-lg p-3 lg:p-0" data-item-compra={k + 1} {...linhaDoTeclado(!!it.produtoId || !!it.descricao.trim())}>
                        <div className={cn("grid grid-cols-2 gap-3 items-start", GRADE[tipo])}>
                          {tipo === "PRODUTO" && (
                            <FormField label="Produto" name={campo("produtoId")} valor={it.produtoId} className={cn("col-span-2 lg:col-span-1 min-w-0", semRotulo)}>
                              <SeletorCadastro entidade="produtos" itens={produtos} valor={it.produtoId} vazio={compra ? undefined : "Sem cadastro"} placeholder="Selecione…" editavel={!pelaNota} disabled={pelaNota} onChange={(v) => escolherProduto(it._k, v)} />
                            </FormField>
                          )}
                          <FormField label={tipo === "PRODUTO" ? "Detalhes do item" : "Serviço"} name={campo("descricao")} className={cn("col-span-2 lg:col-span-1 min-w-0", semRotulo)}>
                            <Input value={it.descricao} onChange={(e) => patch(it._k, { descricao: e.target.value })} data-campo="descricao" />
                          </FormField>
                          <FormField label="Quantidade" name={campo("quantidade")} className={semRotulo}>
                            <Input inputMode="decimal" className={PLANILHA.numero} value={it.quantidade} onChange={(e) => patch(it._k, { quantidade: e.target.value })} data-campo="quantidade" />
                          </FormField>
                          <FormField label="Un." className={semRotulo}>
                            <Input value={it.unidade} onChange={(e) => mudarMedida(it._k, { unidade: e.target.value })} data-campo="unidade" />
                          </FormField>
                          <FormField label="Valor unitário" name={campo("valorEstimado")} valor={it.valor} className={semRotulo}>
                            <InputDinheiro semPrefixo valor={it.valor} onChange={(v) => patch(it._k, { valor: v, _auto: false })} data-campo="valorEstimado" />
                          </FormField>
                          <div className="flex items-end justify-between gap-2 lg:contents">
                            <p className="lg:text-right text-sm tabular-nums font-medium text-ink lg:py-2" data-total-item>
                              <span className="lg:hidden block text-sm font-medium text-ink-muted mb-1.5">Total</span>
                              {formatarMoeda(totalDaLinha(lerNumeroCampo(it.quantidade) ?? 0, it.valor ?? 0))}
                            </p>
                            {!pelaNota && <button type="button" aria-label="Excluir item" title="Excluir item" onClick={() => setItens((l) => (l.length > 1 ? l.filter((x) => x._k !== it._k) : [novoItem()]))}
                              className="p-2 text-ink-muted hover:text-atrasado justify-self-center" data-excluir-item><Trash2 className="w-4 h-4" /></button>}
                          </div>
                        </div>
                        {!pelaNota && <ConversaoDoItem produtoId={it.produtoId} unidade={it.unidade} unidadeProduto={unidadeProduto(it)} fator={it.fator} quantidade={lerNumeroCampo(it.quantidade) ?? 0}
                          fornecedorId={fornecedorId} onFator={(fator) => mudarMedida(it._k, { fator })} name={campo("fatorConversao")} />}
                        {u && !pelaNota && (
                          <p className="text-[11px] text-ink-muted mt-1" data-dica-ultima-compra={it.produtoId}>
                            {textoUltimaCompra(u, fmtDica)}
                            {sugerido(it, u) !== it.valor && (
                              <button type="button" className="ml-2 font-semibold text-acento hover:underline" onClick={() => patch(it._k, { valor: sugerido(it, u), _auto: false })} data-usar-ultima-compra>usar</button>
                            )}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </fieldset>
              </FormField>
              {!pelaNota && <button type="button" onClick={() => setItens((l) => [...l, novoItem()])} className="inline-flex items-center gap-1.5 text-sm font-medium text-acento hover:underline py-1" data-adicionar-item data-nova-linha>
                <Plus className="w-4 h-4" /> Adicionar nova linha
              </button>}
            </section>

            <section className={CARD} aria-labelledby="titulo-total-compra" data-bloco="total">
              <h2 id="titulo-total-compra" className={TITULO}>Total da compra</h2>
              {!pelaNota && <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
                <FormField label="Desconto" name="desconto" valor={custos.desconto} className="col-span-2 lg:col-span-1">
                  <CampoDesconto valor={descontoPct ?? digitados.desconto} percentual={descontoPct != null}
                    onValor={(v) => (descontoPct == null ? setCustos((s) => ({ ...s, desconto: v })) : setDescontoPct(v))}
                    onTipo={(pct) => { const v = descontoPct ?? digitados.desconto; setDescontoPct(pct ? v : null); if (!pct) setCustos((s) => ({ ...s, desconto: v })); erros.limpar("desconto"); }} />
                </FormField>
                {CUSTOS.filter((x) => x.id !== "desconto").map((x) => (
                  <FormField key={x.id} label={x.rotulo} name={x.id} valor={custos[x.id]} dica={x.id === "frete" ? DICA_CUSTOS : undefined}>
                    <InputDinheiro valor={custos[x.id] || null} onChange={(v) => setCustos((s) => ({ ...s, [x.id]: v ?? 0 }))} data-custo={x.id} />
                  </FormField>
                ))}
              </div>}
              <dl className="text-sm space-y-1 lg:max-w-sm lg:ml-auto" data-resumo-compra>
                <div className="flex justify-between"><dt className="text-ink-muted">Itens</dt><dd className="tabular-nums text-ink" data-total-itens>{formatarMoeda(totais.itens)}</dd></div>
                {totalNota && Math.abs(totalNota.total - totais.itens) >= 0.005 && (
                  <div className="flex justify-between" data-outros-da-nota><dt className="text-ink-muted">Impostos, frete e desconto da nota</dt><dd className="tabular-nums text-ink">{totalNota.total < totais.itens ? "− " : "+ "}{formatarMoeda(Math.abs(totalNota.total - totais.itens))}</dd></div>
                )}
                {!pelaNota && CUSTOS.filter((x) => custos[x.id] > 0).map((x) => (
                  <div key={x.id} className="flex justify-between"><dt className="text-ink-muted">{x.rotulo}{x.id === "desconto" && descontoPct != null && ` (${numeroParaCampo(descontoPct)}%)`}</dt><dd className="tabular-nums text-ink">{x.id === "desconto" ? "− " : "+ "}{formatarMoeda(custos[x.id])}</dd></div>
                ))}
                <div className="flex justify-between font-semibold text-ink border-t border-surface-border pt-1.5 text-base"><dt>Total da compra</dt><dd className="tabular-nums" data-total-compra={totalNota?.total ?? totais.total}>{formatarMoeda(totalNota?.total ?? totais.total)}</dd></div>
              </dl>
            </section>

            {comFinanceiro && (
              <section className={CARD} aria-labelledby="titulo-pagamento-compra" data-bloco="pagamento">
                <BlocoPagamento p={pagamento} titulo={<h2 id="titulo-pagamento-compra" className={TITULO}>Informações de pagamento</h2>} />
              </section>
            )}
            {pelaNota && temFinanceiro && !!daNotaLancada?.contas.length && (
              <section className={CARD} aria-labelledby="titulo-pagamento-compra" data-bloco="pagamento-da-nota">
                <h2 id="titulo-pagamento-compra" className={TITULO}>Informações de pagamento</h2>
                <ul className="text-sm divide-y divide-surface-border border border-surface-border rounded-lg">
                  {daNotaLancada.contas.map((x) => (
                    <li key={x.id} className="flex flex-wrap items-center justify-between gap-x-3 px-3 py-2" data-conta-da-nota={x.id}>
                      <span className="text-ink-muted">{x.numero}{x.vencimento && <> · vence {formatarData(x.vencimento)}</>} · {x.situacao}</span>
                      <span className="tabular-nums font-medium text-ink">{formatarMoeda(x.valor)}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {editando && pedido.podeDesvincular && (
              <section className={CARD} aria-labelledby="titulo-fiscal-compra" data-bloco="documento-fiscal">
                <h2 id="titulo-fiscal-compra" className={TITULO}>Documento fiscal vinculado</h2>
                {notas.length > 0 ? (
                  <ul className="text-sm space-y-1">{notas.map((n) => <li key={n.notaId}><Link href={`/estoque/notas/${n.notaId}`} className="font-medium text-acento hover:underline">NF {n.numero}</Link><span className="text-ink-muted"> · {n.emitente} · {formatarData(n.dataEmissao)}</span></li>)}</ul>
                ) : <PrimeiraVez compacto frase="Nenhuma nota vinculada." />}
                {!pelaNota && (!recebida || pedido.podeVincularNaLancada && !notas.length) && pedido.fornecedor && <VincularNota pedidoId={pedido.id} valorCompra={pedido.podeVincularNaLancada ? c?.total : undefined} onFeito={() => { setNotas([]); marcarFormularioSalvo(); window.location.reload(); }} />}
              </section>
            )}

            {ligaNota && (
              <section className={CARD} aria-labelledby="titulo-fiscal-compra" data-bloco="documento-fiscal">
                <h2 id="titulo-fiscal-compra" className={cn(TITULO, "flex items-center gap-1.5")}>Documento fiscal vinculado <Dica texto={DICA_NOTA} /></h2>
                <FormField label="Nota vinculada" name="notaCompraId" valor={nota?.id ?? ""} rotuloOculto>
                  {nota ? (
                    <div className="flex items-center justify-between gap-3 text-sm" data-nota-escolhida={nota.id}>
                      <span className="min-w-0"><span className="font-medium text-ink">NF {nota.numero}</span><span className="text-ink-muted"> · {formatarData(nota.dataEmissao)} · {formatarMoeda(nota.valorTotal)}</span></span>
                      {!notaFixa && <Button type="button" variant="secondary" size="sm" onClick={() => { setNota(null); erros.limpar("notaCompraId"); }} data-soltar-nota>Desvincular</Button>}
                    </div>
                  ) : fornecedorId ? <VincularNota fornecedorId={fornecedorId} onEscolher={escolherNota} /> : <p className="text-sm text-ink-muted">Escolha o fornecedor para ver as notas.</p>}
                </FormField>
              </section>
            )}

            <section className={CARD} aria-labelledby="titulo-outras-compra" data-bloco="outras">
              <h2 id="titulo-outras-compra" className={TITULO}>Observações e anexos</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <FormField label="Comprador responsável" name="compradorId" valor={compradorId}>
                  <Select value={compradorId} onChange={(e) => setCompradorId(e.target.value)} placeholder={compradores === null ? "Carregando…" : "Sem comprador"} data-campo="comprador">
                    {opcoesComprador.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
                  </Select>
                </FormField>
                {avulso && <FormField label="Motivo" name="motivo"><Input value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={200} placeholder={MOTIVO_AVULSO_PADRAO} data-campo="motivo" /></FormField>}
              </div>
              <FormField label="Observações" name="observacao"><Textarea value={observacao} onChange={(e) => setObservacao(e.target.value)} rows={3} placeholder="Opcional" data-campo="observacao" /></FormField>
              <div className="space-y-3" data-anexos-compra>
                <h3 className="text-sm font-medium text-ink">Anexos</h3>
                {editando ? <AnexosDaConta contaId={pedido.id} rota="/api/pedidos-compra" /> : (
                  <>
                    <FormField label="Anexos" name="anexos" rotuloOculto>
                      <EscolherAnexos ocupado={salvando} onEscolher={(fs) => { const r = conferirArquivos(fs); setArquivos((xs) => [...xs, ...r.aceitos]); erros.definirCampo("anexos", r.erro); }} />
                    </FormField>
                    <ListaAnexos itens={arquivos.map((a, i) => ({ chave: String(i), nome: a.name, tamanho: a.size, tipo: a.type }))}
                      onRemover={salvando ? undefined : (chave) => setArquivos((xs) => xs.filter((_, i) => String(i) !== chave))} />
                  </>
                )}
              </div>
            </section>
          </>
        )}

        <RodapeTelaCheia fora={<div className="sticky bottom-0 lg:bottom-4 z-20 bg-white border border-surface-border rounded-card shadow-lg px-4 py-3">{botoes}</div>}>{botoes}</RodapeTelaCheia>
      </div>
    </ErrosDoFormulario>
  );
}

/** As colunas da linha do item no computador (o serviço não tem a coluna Produto) */
const GRADE: Record<TipoCompra, string> = {
  PRODUTO: "lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1.2fr)_110px_72px_140px_130px_36px]",
  SERVICO: "lg:grid-cols-[minmax(0,1fr)_110px_72px_140px_130px_36px]",
};
