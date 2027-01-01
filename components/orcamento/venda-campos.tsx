"use client";

import { useMemo, useState, type ReactNode } from "react";
import { ChevronDown, Plus, X } from "lucide-react";
import { TipoDaVenda } from "@/components/orcamento/tipo-da-venda";
import { Button } from "@/components/ui/button";
import { FormField, FormGrid, FormSection } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { InputData } from "@/components/ui/input-data";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { SeletorCadastro } from "@/components/cadastros/seletor-cadastro";
import { SeletorCategoria } from "@/components/financeiro/seletor-categoria";
import { TabelaParcelas, mudarParcela } from "@/components/financeiro/editor-parcelas";
import { somaParcelas, type ParcelaPlano } from "@/lib/financeiro/parcelas";
import {
  MAX_OBSERVACAO_NOTA, MAX_OBSERVACAO_PAGAMENTO, motivoPlanoDaVenda, planoComValor, planoDaVenda, planoNoTotal, situacaoPadrao, vencimentoSugerido,
  type ModoVenda, type SituacaoVenda,
  LIMITES_CAMPOS, contador,
} from "@/lib/orcamentos/venda";
import { entradaDoPlano, motivoDaEntrada, planoComEntrada, planoComOutraEntrada, textoDaEntrada, valorDaEntrada, vencimentoDoSaldo, type EntradaDoPlano } from "@/lib/orcamentos/entrada";
import { formaPedeEntrada } from "@/lib/orcamentos/forma-pagamento";
import { EntradaDesconto } from "@/components/orcamento/entrada-desconto";
import { naturezaDoPerfil, type PerfilNfe } from "@/lib/nfe/natureza-sugerida";
import { chaveHojeBR } from "@/lib/fuso";
import { valorSemMoeda } from "@/lib/planilha";
import { LABELS_FORMA_PAGAMENTO, cn, formatarData, formatarMoeda } from "@/lib/utils";

/**
 * NOVA VENDA (23/12, comparada com o Conta Azul): os campos do formulário de orçamento, venda avulsa e venda
 * recorrente, em partes separadas (o Novo contrato pode usar as mesmas). As regras puras estão em lib/orcamentos/venda.ts.
 */
export interface VendaInicial {
  dataVenda?: string | null;
  /** A data do orçamento (a da lista); na venda, é a dataVenda */
  dataOrcamento?: string | null;
  naturezaId?: string | null;
  categoriaId?: string | null;
  centroCustoId?: string | null;
  contaBancariaId?: string | null;
  parcelasPlano?: ParcelaPlano[] | null;
  observacaoPagamento?: string | null;
  observacaoNota?: string | null;
}

/** O número (automático) e o vendedor: vêm do servidor (lib/orcamentos/venda-server › vendaParaOFormulario) */
export interface DadosDaVenda {
  codigo: string;
  vendedorId: string | null;
  vendedores: { id: string; nome: string }[];
  podeTrocar: boolean;
  /** As naturezas de operação da NF-e de produto (vazio = o campo não aparece) */
  naturezas?: { id: string; nome: string; tipo: string; destinatario: string | null }[];
  /** O módulo Financeiro ligado: sem ele, categoria, centro de custo e conta não aparecem */
  financeiro?: boolean;
  /** A categoria que a cobrança usa com o campo em branco (Categorias financeiras › Configurar categorias padrão) */
  categoriaPadrao?: { id: string; nome: string } | null;
  /** A mesma, quando a venda só tem produtos */
  categoriaProduto?: { id: string; nome: string } | null;
}

/** O que a pessoa escolheu nos campos da venda, para o rascunho do aparelho. O número só quando foi trocado à mão */
export interface VendaGuardada {
  situacao: SituacaoVenda | null; codigo: string | null; dataVenda: string; naturezaId: string; categoria: string | null; centroCustoId: string;
  contaBancariaId: string; observacaoPagamento: string; observacaoNota: string; vendedorId: string; vencimento: string | null;
  edicao: { plano: ParcelaPlano[]; total: number } | null;
  entrada?: EntradaNaTela | null;
}
/** A entrada do orçamento: quanto e quando */
type EntradaNaTela = EntradaDoPlano & { vencimento: string };

export function useVenda({ modo = "AVULSA", guardada: g, inicial, dados, podeAprovar, retomar, aprovada = false, criarVenda = false, soProdutos = false, total, parcelas, diaFaturamento }: {
  /** O tipo da venda escolhido agora: decide a situação com que abre e se o vencimento é obrigatório */
  modo?: ModoVenda;
  /** O rascunho do aparelho: vale no lugar do gravado */
  guardada?: VendaGuardada;
  inicial?: VendaInicial;
  dados?: DadosDaVenda;
  podeAprovar: boolean;
  /** Registro que já existe (ou cópia): abre Em andamento, abrir nunca aprova nada sozinho */
  retomar: boolean;
  /** Editando a venda já aprovada: a situação não muda aqui */
  aprovada?: boolean;
  /** "Criar venda" a partir do orçamento: a data da venda é a de hoje, não a do orçamento */
  criarVenda?: boolean;
  /** Só peças na lista: a categoria sugerida é a de venda de produtos, até a pessoa escolher outra */
  soProdutos?: boolean;
  total: number;
  parcelas: number;
  diaFaturamento?: number | null;
}) {
  // Sem escolha, a situação é a do tipo (e volta a ser quando o tipo muda); sem a permissão de aprovar, sempre em andamento
  const [situacaoEscolhida, setSituacao] = useState<SituacaoVenda | null>(g?.situacao ?? null);
  const situacao: SituacaoVenda = aprovada ? "APROVADA" : !podeAprovar ? "EM_ANDAMENTO" : situacaoEscolhida ?? situacaoPadrao(modo, podeAprovar, retomar);
  const [codigo, setCodigo] = useState(g?.codigo ?? dados?.codigo ?? "");
  const [dataVenda, setDataVenda] = useState(g ? g.dataVenda : inicial?.dataVenda || (!criarVenda && inicial?.dataOrcamento) || chaveHojeBR());
  const [naturezaId, setNaturezaId] = useState(g?.naturezaId ?? inicial?.naturezaId ?? "");
  // Como no Conta Azul, o registro novo já abre com a categoria padrão. O contrato tem a dele, e o registro que já existe fica como está
  const [categoriaEscolhida, setCategoriaId] = useState<string | null>(g ? g.categoria : inicial?.categoriaId ?? (retomar ? "" : null));
  const categoriaPadrao = modo === "RECORRENTE" ? null : (soProdutos ? dados?.categoriaProduto : dados?.categoriaPadrao) ?? null;
  const categoriaId = categoriaEscolhida ?? categoriaPadrao?.id ?? "";
  const [centroCustoId, setCentroCustoId] = useState(g?.centroCustoId ?? inicial?.centroCustoId ?? "");
  const [contaBancariaId, setContaBancariaId] = useState(g?.contaBancariaId ?? inicial?.contaBancariaId ?? "");
  const [observacaoPagamento, setObservacaoPagamento] = useState(g?.observacaoPagamento ?? inicial?.observacaoPagamento ?? "");
  const [observacaoNota, setObservacaoNota] = useState(g?.observacaoNota ?? inicial?.observacaoNota ?? "");
  const [vendedorId, setVendedorId] = useState(g?.vendedorId ?? dados?.vendedorId ?? "");
  // O vencimento sugerido acompanha a data, a condição e o cliente até a pessoa escolher outro
  const entradaGravada = entradaDoPlano(inicial?.parcelasPlano);
  // Com entrada, o vencimento é o da primeira parcela do saldo
  const [vencimentoEscolhido, setVencimentoEscolhido] = useState<string | null>(g ? g.vencimento : inicial?.parcelasPlano?.[entradaGravada ? 1 : 0]?.vencimento ?? null);
  const [entradaEscolhida, setEntrada] = useState<EntradaNaTela | null>(
    g ? g.entrada ?? null : entradaGravada && { ...entradaGravada, vencimento: inicial!.parcelasPlano![0].vencimento },
  );
  // A recorrente é cobrada pelo contrato: sem entrada
  const entrada = modo === "RECORRENTE" ? null : entradaEscolhida;
  // Parcelas mexidas uma a uma: valem como estão; se o total da venda muda depois, seguem na proporção
  const [edicao, setEdicao] = useState<{ plano: ParcelaPlano[]; total: number } | null>(
    g ? g.edicao : inicial?.parcelasPlano && inicial.parcelasPlano.length > 1 ? { plano: inicial.parcelasPlano, total: somaParcelas(inicial.parcelasPlano) } : null,
  );
  // No orçamento em andamento o vencimento é opcional: em branco, a cobrança conta da aprovação
  const semVencimento = modo === "ORCAMENTO" && situacao === "EM_ANDAMENTO" && !vencimentoEscolhido && !edicao && !entrada;
  const vencimento = semVencimento ? "" : vencimentoEscolhido ?? (entrada ? vencimentoDoSaldo(entrada.vencimento) : vencimentoSugerido(dataVenda, parcelas, diaFaturamento));
  const linhas = entrada ? parcelas + 1 : parcelas;
  const plano = useMemo(() => {
    if (semVencimento) return [];
    if (edicao && edicao.plano.length === linhas) return Math.abs(edicao.total - total) < 0.005 ? edicao.plano : planoNoTotal(edicao.plano, total);
    if (entrada) return planoComEntrada({ total, entrada: { tipo: entrada.tipo, valor: entrada.valor }, vencimento: entrada.vencimento, parcelas, primeiroDoSaldo: vencimento });
    return planoDaVenda(total, parcelas, vencimento);
  }, [edicao, total, parcelas, linhas, vencimento, semVencimento, entrada]);
  const motivoEntrada = entrada && motivoDaEntrada(total, entrada, entrada.vencimento);
  const codigoDigitado = codigo.trim() && codigo.trim() !== (dados?.codigo ?? "") ? codigo.trim() : undefined;
  const paraGuardar: VendaGuardada = {
    situacao: situacaoEscolhida, codigo: codigoDigitado ?? null, dataVenda, naturezaId, categoria: categoriaEscolhida, centroCustoId, contaBancariaId,
    observacaoPagamento, observacaoNota, vendedorId, vencimento: vencimentoEscolhido, edicao, entrada: entradaEscolhida,
  };
  return {
    paraGuardar,
    aprovada, naturezaId, setNaturezaId, codigo, setCodigo,
    /** O número trocado à mão; igual ao sugerido, o servidor usa o próximo da sequência */
    codigoDigitado,
    /** O tipo mudou: a situação volta à do tipo */
    voltarSituacao: () => setSituacao(null),
    /** O que já foi escolhido no contrato (Mandar antes como proposta); em branco lá, fica o daqui */
    receber: (d: { categoriaId: string; centroCustoId: string; contaBancariaId: string; observacaoPagamento: string; observacaoNota: string; vendedorId: string }) => {
      if (d.categoriaId) setCategoriaId(d.categoriaId);
      if (d.centroCustoId) setCentroCustoId(d.centroCustoId);
      if (d.contaBancariaId) setContaBancariaId(d.contaBancariaId);
      if (d.observacaoPagamento.trim()) setObservacaoPagamento(d.observacaoPagamento);
      if (d.observacaoNota.trim()) setObservacaoNota(d.observacaoNota);
      if (d.vendedorId) setVendedorId(d.vendedorId);
    },
    vencimentoOpcional: modo === "ORCAMENTO" && situacao === "EM_ANDAMENTO" && !entrada,
    situacao, setSituacao, dataVenda, setDataVenda, categoriaId, setCategoriaId, categoriaPadrao, centroCustoId, setCentroCustoId, contaBancariaId, setContaBancariaId,
    observacaoPagamento, setObservacaoPagamento, observacaoNota, setObservacaoNota, vendedorId, setVendedorId,
    vencimento, plano, motivoPlano: semVencimento || motivoEntrada ? null : motivoPlanoDaVenda(total, plano),
    entrada, motivoEntrada,
    /** Põe a entrada (o saldo começa 30 dias depois dela) ou tira: o pagamento volta ao de antes */
    porEntrada: () => { setEntrada({ tipo: "PERCENTUAL", valor: 0, vencimento: vencimentoEscolhido ?? dataVenda }); setVencimentoEscolhido(null); setEdicao(null); },
    tirarEntrada: () => { setEntrada(null); setVencimentoEscolhido(null); setEdicao(null); },
    mudarEntrada: (m: Partial<EntradaNaTela>) => {
      if (!entrada) return;
      const nova = { ...entrada, ...m };
      setEntrada(nova);
      if (edicao && plano.length === linhas) setEdicao({ plano: planoComOutraEntrada(plano, { tipo: nova.tipo, valor: nova.valor }, nova.vencimento, total), total });
    },
    // As datas e os valores voltam a ser os do plano; a forma escolhida em cada parcela continua
    mudarVencimento: (v: string) => {
      setVencimentoEscolhido(v || (modo === "ORCAMENTO" ? null : v));
      if (entrada) {
        const novo = planoComEntrada({ total, entrada: { tipo: entrada.tipo, valor: entrada.valor }, vencimento: entrada.vencimento, parcelas, primeiroDoSaldo: v });
        setEdicao(v && plano.some((p) => p.forma) ? { plano: novo.map((p, i) => ({ ...p, forma: plano[i]?.forma ?? null })), total } : null);
        return;
      }
      setEdicao(v && plano.some((p) => p.forma) ? { plano: planoDaVenda(total, parcelas, v).map((p, i) => ({ ...p, forma: plano[i]?.forma ?? null })), total } : null);
    },
    mudarParcela: (i: number, campo: keyof ParcelaPlano, v: string) => {
      const novo = campo === "valor" ? planoComValor(plano, i, Number(v), total) : mudarParcela(plano, i, campo, v);
      // A linha 1 é a entrada: o valor digitado nela passa a ser o combinado, e os campos de cima acompanham
      if (entrada && i === 0 && campo === "valor") {
        novo[0] = { ...novo[0], entrada: { tipo: "VALOR", valor: Number(v) } };
        setEntrada({ ...entrada, tipo: "VALOR", valor: Number(v) });
      }
      if (entrada && i === 0 && campo === "vencimento") setEntrada({ ...entrada, vencimento: v });
      if (entrada && i === 1 && campo === "vencimento") setVencimentoEscolhido(v);
      setEdicao({ plano: novo, total });
    },
    /** A quantidade mudou: as parcelas voltam a ser iguais */
    refazerParcelas: () => setEdicao(null),
  };
}
export type VendaNaTela = ReturnType<typeof useVenda>;

/** O que vai no corpo do salvar. A data da venda só na venda avulsa (é ela que faz do registro uma venda) */
export function corpoDaVenda(v: VendaNaTela, modo: ModoVenda) {
  return {
    dataVenda: modo === "AVULSA" ? v.dataVenda || null : null,
    // Orçamento e recorrente: a data do registro (a lista filtra e ordena por ela)
    ...(modo !== "AVULSA" && v.dataVenda && { dataOrcamento: v.dataVenda }),
    ...(v.codigoDigitado && !v.aprovada && { codigo: v.codigoDigitado }),
    naturezaId: v.naturezaId || null,
    parcelasPlano: modo !== "RECORRENTE" && v.plano.length ? v.plano : null,
    categoriaId: v.categoriaId || null,
    centroCustoId: v.centroCustoId || null,
    contaBancariaId: v.contaBancariaId || null,
    observacaoPagamento: v.observacaoPagamento.trim() || null,
    observacaoNota: v.observacaoNota.trim() || null,
  };
}

const DICA_SITUACAO: Record<ModoVenda, string> = {
  ORCAMENTO: "Em andamento: vai ao cliente e aguarda a aprovação. Aprovado: ao salvar, registra a aprovação e gera a OS e a cobrança.",
  AVULSA: "Aprovada: ao salvar, gera a OS e a cobrança. Em andamento: só grava a venda, sem OS e sem cobrança, até a aprovação.",
  RECORRENTE: "Aprovada: ao salvar, cria o contrato em Contratos. Em andamento: vai ao cliente como proposta antes de virar contrato.",
};

/**
 * O tipo da venda e a situação: as duas primeiras células das Informações. O Novo contrato só mostra o tipo (como no
 * Conta Azul, linha 397): ele nasce ativo, sem perguntar a situação.
 */
function TipoESituacao({ venda: v, modo, onModo, tipoTravado = false, podeVender, podeContrato, contratoDireto = false }: {
  venda: VendaNaTela; modo: ModoVenda; onModo: (m: ModoVenda) => void; tipoTravado?: boolean; podeVender: boolean; podeContrato: boolean;
  /** O contrato nasce direto em Contratos (só Contratos › Criar), sem passar pela aprovação de um orçamento */
  contratoDireto?: boolean;
}) {
  const podeAprovar = podeAprovarNoTipo(modo, { podeVender, podeContrato, contratoDireto });
  const motivo = podeAprovar ? "" : modo === "RECORRENTE" ? ` Criar o contrato direto pede ${contratoDireto ? "" : "Orçamentos › Aprovar e "}Contratos › Criar.` : " Aprovar pede a permissão Orçamentos › Aprovar.";
  return (
    <>
      <div className="sm:col-span-2" data-meia-linha><TipoDaVenda valor={modo} onChange={(m) => { onModo(m); v.voltarSituacao(); }} podeAprovar={podeVender} travado={tipoTravado} /></div>
      <FormField label="Situação da negociação" required name="situacaoVenda" valor={v.situacao} dica={DICA_SITUACAO[modo] + motivo}>
        <Select value={v.situacao} onChange={(e) => v.setSituacao(e.target.value as SituacaoVenda)} disabled={v.aprovada} data-situacao-venda>
          <option value="APROVADA" disabled={!podeAprovar}>{modo === "ORCAMENTO" ? "Aprovado" : "Aprovada"}</option>
          <option value="EM_ANDAMENTO">Em andamento</option>
        </Select>
      </FormField>
    </>
  );
}

/** Quem pode deixar aprovado: a recorrente cria contrato; o contrato direto não passa pela aprovação do orçamento */
export const podeAprovarNoTipo = (modo: ModoVenda, p: { podeVender: boolean; podeContrato: boolean; contratoDireto?: boolean }) =>
  modo === "RECORRENTE" ? p.podeContrato && (p.podeVender || !!p.contratoDireto) : p.podeVender;

/**
 * As Informações, na ordem do Conta Azul: tipo, situação, número, cliente e data; depois validade, vendedor, categoria e
 * centro de custo. O cliente (`cliente`) e o que vier no fim da grade (`children`) são de quem usa: o Novo contrato pode
 * passar os dele.
 */
export function VendaInformacoes({ venda: v, modo, onModo, tipoTravado = false, podeVender, podeContrato, contratoDireto, dados, novo, cliente, validade, children }: {
  venda: VendaNaTela; modo: ModoVenda; onModo: (m: ModoVenda) => void; tipoTravado?: boolean;
  /** Orçamentos › Aprovar: sem ela, nada nasce aprovado e a Venda avulsa fica travada */
  podeVender: boolean;
  /** Contratos › Criar: a recorrente aprovada cria o contrato ao salvar */
  podeContrato: boolean;
  contratoDireto?: boolean;
  dados?: DadosDaVenda; novo: boolean;
  cliente: ReactNode; validade?: ReactNode; children?: ReactNode;
}) {
  const orcamento = modo === "ORCAMENTO";
  const daVenda = orcamento ? "do orçamento" : "da venda";
  const nomeData = modo === "AVULSA" ? "dataVenda" : "dataOrcamento";
  const comFinanceiro = dados?.financeiro !== false;
  return (
    <FormGrid cols={3}>
      <TipoESituacao venda={v} modo={modo} onModo={onModo} tipoTravado={tipoTravado} podeVender={podeVender} podeContrato={podeContrato} contratoDireto={contratoDireto} />
      <FormField label={`Número ${daVenda}`} required curto name="codigo" valor={v.codigo} hint={v.aprovada ? undefined : contador(v.codigo, LIMITES_CAMPOS.numero)}
        dica="Segue a sequência dos orçamentos. Pode ser trocado enquanto o registro é rascunho. Sem o prefixo, ele entra ao salvar.">
        <Input value={v.codigo} onChange={(e) => v.setCodigo(e.target.value)} readOnly={v.aprovada} maxLength={LIMITES_CAMPOS.numero} placeholder="Automático"
          className={cn("font-mono", v.aprovada && "bg-surface-alt/60")} data-numero-venda />
      </FormField>
      {/* O cliente tem o dobro do número: o nome aparece inteiro */}
      <div className="sm:col-span-2" data-meia-linha>{cliente}</div>
      <FormField label={`Data ${daVenda}`} required name={nomeData} valor={v.dataVenda}
        dica={modo === "AVULSA" ? "Vira a competência da conta a receber." : "A lista filtra e ordena por esta data."}>
        <InputData value={v.dataVenda} onChange={v.setDataVenda} aria-label={`Data ${daVenda}`} />
      </FormField>
      {validade}
      {/* Categoria, centro de custo e vendedor: a ordem do Conta Azul */}
      {comFinanceiro && <CamposClassificacao venda={v} />}
      {dados && <CampoVendedor venda={v} dados={dados} novo={novo} />}
      {children}
    </FormGrid>
  );
}

/** O vendedor: quem cria; outro só com Orçamentos › Trocar vendedor. No registro salvo, troca-se na tela do orçamento */
export function CampoVendedor({ venda: v, dados, novo }: { venda: Pick<VendaNaTela, "vendedorId" | "setVendedorId">; dados: DadosDaVenda; novo: boolean }) {
  const travado = !novo || !dados.podeTrocar;
  return (
    <FormField label="Vendedor responsável" curto name="vendedorId" valor={v.vendedorId}
      dica={novo ? "Quem recebe a comissão. Escolher outra pessoa pede a permissão Orçamentos › Trocar vendedor." : "A troca é feita no registro salvo, em Trocar vendedor, com o motivo."}>
      <Select value={v.vendedorId} onChange={(e) => v.setVendedorId(e.target.value)} disabled={travado} data-vendedor-venda>
        {!v.vendedorId && <option value="">Sem vendedor</option>}
        {dados.vendedores.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
      </Select>
    </FormField>
  );
}

/** Categoria financeira e centro de custo: duas células da grade das Informações */
export function CamposClassificacao({ venda: v }: { venda: VendaNaTela }) {
  return (
    <>
      <FormField label="Categoria financeira" curto name="categoriaId" valor={v.categoriaId} dica="A categoria da conta a receber. A padrão se escolhe em Categorias financeiras.">
        <SeletorCategoria tipo="RECEITA" valor={v.categoriaId} onChange={v.setCategoriaId} vazio={v.categoriaPadrao ? `Padrão: ${v.categoriaPadrao.nome}` : "Sem categoria"} nome="categoriaId" />
      </FormField>
      <FormField label="Centro de custo" curto name="centroCustoId" valor={v.centroCustoId}>
        <SeletorCadastro entidade="centros-custo" valor={v.centroCustoId} vazio="Sem centro de custo" onChange={(id) => v.setCentroCustoId(id)} nome="centroCustoId" />
      </FormField>
    </>
  );
}

/** Forma, conta, percentual, valor, condição e vencimento numa linha, como no Conta Azul, e as parcelas. Na recorrente, só a forma e a conta: a condição é a do contrato */
export function VendaPagamento({ venda: v, recorrente = false, campoForma, comConta = true, forma, onForma, parcelas, onParcelas, opcoesParcelas, total, erroPlano, erroEntrada, erroDataEntrada }: {
  venda: VendaNaTela; recorrente?: boolean;
  /** No orçamento, a forma é o texto do documento (ex.: 50% na aprovação): o campo vem de quem usa */
  campoForma?: ReactNode;
  comConta?: boolean;
  /** O texto gravado (o do documento); fora da lista, continua como opção */
  forma: string; onForma: (texto: string) => void;
  parcelas: number; onParcelas: (n: number) => void; opcoesParcelas: number[];
  total: number;
  /** O erro do salvar (parcelas que não somam o total, sem vencimento) */
  erroPlano?: string | null;
  erroEntrada?: string | null;
  erroDataEntrada?: string | null;
}) {
  const [aberto, setAberto] = useState(false);
  const formas = Object.values(LABELS_FORMA_PAGAMENTO);
  const { pode } = usePermissoes(); // a conta é do Financeiro: quem só vende não a escolhe
  const n = v.plano.length;
  const rotuloVencimento = v.entrada ? (parcelas > 1 ? "Primeiro vencimento do saldo" : "Vencimento do saldo") : parcelas > 1 ? "Primeiro vencimento" : "Vencimento";
  const aVista = !recorrente && parcelas === 1 && !v.entrada;
  return (
    <div className="card-padded" data-pagamento-venda>
      <FormSection title="Informações de pagamento">
        <div className={cn("grid grid-cols-1 gap-4 sm:grid-cols-2", !recorrente && (aVista && comConta ? "lg:grid-cols-6" : aVista ? "lg:grid-cols-5" : "lg:grid-cols-4"))} data-form-grade={recorrente ? 2 : undefined}>
          <FormField label="Forma de pagamento" name="formaPagamento" valor={forma}>
            {campoForma ?? (
              <Select value={forma} onChange={(e) => onForma(e.target.value)} data-forma-venda>
                <option value="">Não definida</option>
                {forma && !formas.includes(forma) && <option value={forma}>{forma}</option>}
                {formas.map((f) => <option key={f} value={f}>{f}</option>)}
              </Select>
            )}
          </FormField>
          {comConta && (pode("financeiro", "visualizar") || pode("configuracoes", "visualizar")) && (
            <FormField label="Conta de recebimento" name="contaBancariaId" valor={v.contaBancariaId}>
              <SeletorCadastro entidade="contas-bancarias" valor={v.contaBancariaId} vazio="Não definida" onChange={(id) => v.setContaBancariaId(id)} nome="contaBancariaId" />
            </FormField>
          )}
          {/* À vista é uma parcela só, com o total; com mais de uma, o percentual e o valor de cada uma ficam em Editar parcelas */}
          {aVista && (
            <>
              <FormField label="Percentual (%)" name="percentualAVista" valor="100,00"><Input value="100,00" readOnly disabled data-percentual-a-vista /></FormField>
              <FormField label="Valor (R$)" name="valorAVista" valor={valorSemMoeda(total)}><Input value={valorSemMoeda(total)} readOnly disabled data-valor-a-vista /></FormField>
            </>
          )}
          {!recorrente && (
            <FormField label={v.entrada ? "Parcelas do saldo" : "Condição de pagamento"} required name="parcelas" valor={parcelas}>
              <Select value={String(parcelas)} onChange={(e) => { onParcelas(Number(e.target.value)); v.refazerParcelas(); }} data-parcelas-orcamento>
                <option value="1">{v.entrada ? "1 parcela" : "À vista"}</option>
                {opcoesParcelas.map((q) => <option key={q} value={q}>{q} parcelas mensais</option>)}
              </Select>
            </FormField>
          )}
          {!recorrente && (
            <FormField label={rotuloVencimento} required={!v.vencimentoOpcional} name="parcelasPlano" valor={v.vencimento} error={erroPlano ?? undefined}
              dica={v.entrada ? "Sugerido para 30 dias depois da entrada." : v.vencimentoOpcional ? "Em branco, a cobrança conta da data da aprovação."
                : "Sugerido pelo dia de faturamento do cliente ou, sem ele, pela data da venda."}>
              <InputData value={v.vencimento} onChange={v.mudarVencimento} aria-label={rotuloVencimento} />
            </FormField>
          )}
        </div>
        {!recorrente && <Entrada venda={v} total={total} erro={erroEntrada} erroData={erroDataEntrada} onTirar={() => { v.tirarEntrada(); if (formaPedeEntrada(forma)) onForma(""); }} />}
        {!recorrente && n > 1 && total > 0 && (
          <div className="space-y-2" data-parcelas-da-venda={n}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-ink-muted" data-resumo-parcelas>
                {v.entrada ? `${textoDaEntrada(v.plano)}. ${ultimaParcela(v.plano)}` : `${n} parcelas, de ${formatarData(v.plano[0].vencimento)} a ${formatarData(v.plano[n - 1].vencimento)}. Última: ${formatarMoeda(v.plano[n - 1].valor)}`}
              </p>
              <Button type="button" variant="secondary" size="sm" aria-expanded={aberto} onClick={() => setAberto((a) => !a)} data-editar-parcelas>
                {aberto ? "Ocultar parcelas" : "Editar parcelas"}
              </Button>
            </div>
            {(aberto || !!erroPlano) && <div className="lg:w-3/4"><TabelaParcelas plano={v.plano} total={total} onMudar={v.mudarParcela} comForma comPercentual /></div>}
          </div>
        )}
      </FormSection>
    </div>
  );
}

const ultimaParcela = (plano: readonly ParcelaPlano[]) => {
  const p = plano[plano.length - 1];
  return `Última em ${formatarData(p.vencimento)}: ${formatarMoeda(p.valor)}`;
};

/** A entrada, opcional e recolhida: um botão até a pessoa pedir; aberta, o valor em R$ ou % e a data dela */
function Entrada({ venda: v, total, erro, erroData, onTirar }: { venda: VendaNaTela; total: number; erro?: string | null; erroData?: string | null; onTirar: () => void }) {
  const e = v.entrada;
  if (!e) return (
    <Button type="button" variant="secondary" size="sm" onClick={v.porEntrada} data-por-entrada><Plus className="h-3.5 w-3.5" aria-hidden /> Entrada</Button>
  );
  const emReais = e.valor > 0 && total > 0 ? valorDaEntrada(e, total) : 0;
  const parte = emReais && (e.tipo === "PERCENTUAL" ? formatarMoeda(emReais) : `${((emReais / total) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}% do total`);
  return (
    <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2 lg:grid-cols-4" data-entrada>
      <FormField label="Entrada" required name="entrada" valor={e.valor} error={erro ?? undefined} hint={parte || undefined}
        dica="As parcelas dividem só o saldo. O cliente lê a entrada e cada vencimento no link e na impressão, e a cobrança sai igual.">
        <EntradaDesconto rotulo="Entrada" valor={{ tipo: e.tipo, valor: e.valor }} onChange={(d) => v.mudarEntrada({ tipo: d.tipo, valor: d.valor })} />
      </FormField>
      <FormField label="Data da entrada" required name="dataEntrada" valor={e.vencimento} error={erroData ?? undefined} dica="Se passar antes da aprovação, a entrada vence no dia da aprovação.">
        <InputData value={e.vencimento} onChange={(d) => v.mudarEntrada({ vencimento: d })} aria-label="Data da entrada" />
      </FormField>
      <Button type="button" variant="ghost" size="sm" onClick={onTirar} className="justify-self-start sm:mt-7" data-tirar-entrada><X className="h-3.5 w-3.5" aria-hidden /> Remover entrada</Button>
    </div>
  );
}

/** Um bloco que abre e fecha (o que se usa pouco fica fechado, como no Conta Azul). Já preenchido, abre aberto */
export function BlocoRecolhido({ titulo, aberto = false, dado, resumo, children }: { titulo: string; aberto?: boolean; dado: string; /** O que há dentro, à direita, para não precisar abrir */ resumo?: string; children: ReactNode }) {
  const [abriu, setAbriu] = useState(aberto);
  return (
    <details className="card group" open={abriu} onToggle={(e) => setAbriu(e.currentTarget.open)} data-bloco-recolhido={dado}>
      <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-semibold text-ink sm:px-6 [&::-webkit-details-marker]:hidden">
        <span className="shrink-0">{titulo}</span>
        <span className="flex min-w-0 items-center gap-2">
          {resumo && <span className="truncate text-xs font-normal text-ink-muted group-open:hidden" data-resumo-bloco>{resumo}</span>}
          <ChevronDown className="h-4 w-4 shrink-0 text-ink-muted transition-transform group-open:rotate-180" aria-hidden />
        </span>
      </summary>
      <div className="space-y-6 px-4 pb-4 pt-2 sm:px-6 sm:pb-6">{children}</div>
    </details>
  );
}

/**
 * Observações de pagamento e informações fiscais da venda. A natureza de operação (só com produto) vem preenchida com a
 * que combina com o cliente, a mesma que a emissão sugere; escolher outra grava na venda.
 */
export function VendaObservacoes({ venda: v, recorrente, naturezas = [], perfilNfe, comProduto = false }: {
  venda: VendaNaTela; recorrente: boolean; naturezas?: DadosDaVenda["naturezas"]; perfilNfe?: PerfilNfe | null; comProduto?: boolean;
}) {
  const sugerida = naturezaDoPerfil(naturezas, perfilNfe ?? "NAO_CONTRIBUINTE");
  const comNatureza = comProduto && !!sugerida;
  return (
    <>
      <BlocoRecolhido titulo="Observações de pagamento" aberto={!!v.observacaoPagamento} dado="observacoes-pagamento">
        <FormField label="Observações de pagamento" dica={recorrente ? "Vai na observação de cada conta a receber do contrato." : "Vai no documento da venda e na observação da conta a receber."}>
          <Textarea value={v.observacaoPagamento} onChange={(e) => v.setObservacaoPagamento(e.target.value)} rows={3} maxLength={MAX_OBSERVACAO_PAGAMENTO} data-observacao-pagamento />
        </FormField>
      </BlocoRecolhido>
      <BlocoRecolhido titulo="Informações fiscais" aberto dado="informacoes-fiscais">
        {comNatureza && (
          <FormField label="Natureza de operação" name="naturezaId" valor={v.naturezaId || sugerida.id} dica="Da NF-e de produto. Vem do perfil fiscal do cliente e pode ser trocada aqui ou na emissão.">
            <Select value={v.naturezaId || sugerida.id} onChange={(e) => v.setNaturezaId(e.target.value === sugerida.id ? "" : e.target.value)} data-natureza-venda>
              {v.naturezaId && !naturezas.some((n) => n.id === v.naturezaId) && <option value={v.naturezaId}>Natureza atual (inativa)</option>}
              {naturezas.map((n) => <option key={n.id} value={n.id}>{n.nome}</option>)}
            </Select>
          </FormField>
        )}
        <FormField label="Observações complementares da nota fiscal" dica="Vai no fim da discriminação da NFS-e e nas informações complementares da NF-e.">
          <Textarea value={v.observacaoNota} onChange={(e) => v.setObservacaoNota(e.target.value)} rows={3} maxLength={MAX_OBSERVACAO_NOTA} data-observacao-nota />
        </FormField>
      </BlocoRecolhido>
    </>
  );
}
