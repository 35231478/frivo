"use client";

import { aVista } from "@/components/ui/a-vista";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { useEffect, useMemo, useRef, useState } from "react";
import { useIdDoForm } from "@/components/ui/use-id-do-form";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputNumero } from "@/components/ui/input-numero";
import { Select } from "@/components/ui/select";
import { BuscaSelect } from "@/components/ui/busca-select";
import { Textarea } from "@/components/ui/textarea";
import { FormField, FormGrid, FormSection } from "@/components/ui/form-field";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { RodapeTelaCheia, TelaCheia, useTelaCheia } from "@/components/ui/tela-cheia";
import { ItensTabela, type ItemTabela, type CatalogoItem } from "@/components/orcamento/itens-tabela";
import { useTabelaPrecoCliente } from "@/hooks/use-tabela-preco-cliente";
import { LABELS_TIPO_MEDICAO, MESES_PT, formatarMoeda } from "@/lib/utils";
import { AlertCircle } from "lucide-react";
import { gravarConferindoMudanca } from "@/lib/ao-mesmo-tempo/gravar";
import { itensComPrecoDeTabelaAlterado, marcarItensDaTabela, MOTIVO_MIN } from "@/lib/precos/trava-tabela";
import { MotivoPrecoTabela, SeloTabelaCliente } from "@/components/orcamento/preco-tabela-tela";
import { fraseDoErro } from "@/lib/forms/erros";
import { anoBR, mesBR } from "@/lib/fuso";
import { hrefContaReceber } from "@/lib/financeiro/conta-receber-gestao";
import { numeroFatura } from "@/lib/faturamento/fatura";
import { calcularTotaisMedicao } from "@/lib/medicao-helpers";
import { useSalvarUmaVez } from "@/components/ui/use-salvar-uma-vez";

interface ClienteOpt {
  id: string;
  nome: string;
  nomeFantasia?: string | null;
}

interface ContratoOpt {
  id: string;
  numero: string;
  clienteId: string;
  status: string;
}

interface MedicaoInicial {
  id?: string;
  numero?: string;
  /** O atualizadoEm da fatura aberta (lib/ao-mesmo-tempo) */
  versao?: string;
  clienteId: string;
  contratoId?: string | null;
  tipo: string;
  mes?: number | null;
  ano?: number | null;
  descricao?: string | null;
  observacao?: string | null;
  descontoValor: number;
  descontoPercent: number;
  servicos: ItemTabela[];
  produtos: ItemTabela[];
}

interface MedicaoFormProps {
  mode: "novo" | "editar";
  clientes: ClienteOpt[];
  catalogoServicos: CatalogoItem[];
  catalogoProdutos: CatalogoItem[];
  inicial?: MedicaoInicial;
  clienteIdInicial?: string;
  /** O-6 (PR B): as obras que medem, por cliente — escolhido um cliente com obra, a tela aponta para as medições da obra */
  obrasPorCliente?: Record<string, { id: string; numero: string; titulo: string; href: string }[]>;
}

function novoId() {
  return Math.random().toString(36).slice(2);
}

/** O que a tela explica no ⓘ, nos dois modos. */
const AJUDA_NOVA = "O executado no mês vira um documento para o cliente aprovar; o desconto entra aqui, e as retenções, depois, na ficha. Fatura de OS ou de orçamento nasce no Faturar da própria venda.";
const AJUDA_EDITAR = "Só a medição em rascunho se edita: depois de enviada, o documento já está com o cliente. Para corrigir uma enviada, cancele e faça outra — o histórico fica.";

export function MedicaoForm({
  mode,
  clientes,
  catalogoServicos,
  catalogoProdutos,
  inicial,
  clienteIdInicial,
  obrasPorCliente = {},
}: MedicaoFormProps) {
  const router = useRouter();
  const idForm = useIdDoForm();
  const agora = new Date();

  const [clienteId, setClienteId] = useState(inicial?.clienteId ?? clienteIdInicial ?? "");
  const [contratoId, setContratoId] = useState(inicial?.contratoId ?? "");
  const [tipo, setTipo] = useState(inicial?.tipo ?? "MENSAL_FIXO");
  const [mes, setMes] = useState<number>(inicial?.mes ?? mesBR(agora));
  const [ano, setAno] = useState<number>(inicial?.ano ?? anoBR(agora));
  const [descricao, setDescricao] = useState(inicial?.descricao ?? "");
  const [observacao, setObservacao] = useState(inicial?.observacao ?? "");
  const [descontoValor, setDescontoValor] = useState(Number(inicial?.descontoValor ?? 0));
  const [descontoPercent, setDescontoPercent] = useState(Number(inicial?.descontoPercent ?? 0));
  // valorGravado: o preço já salvo (a tabela do cliente não o troca ao abrir; ver lib/precos/trava-tabela)
  const [servicos, setServicos] = useState<ItemTabela[]>(
    inicial?.servicos.map((s) => ({ ...s, id: s.id || novoId(), valorGravado: Number(s.valorUnitario) })) ?? [],
  );
  const [produtos, setProdutos] = useState<ItemTabela[]>(
    inicial?.produtos.map((p) => ({ ...p, id: p.id || novoId(), valorGravado: Number(p.valorUnitario) })) ?? [],
  );

  const [contratos, setContratos] = useState<ContratoOpt[]>([]);
  // A tabela de preço do cliente (hooks/use-tabela-preco-cliente): o preço dos itens dela e o que a busca oferece
  // (Anotações 03/12: sem tabela, só o catálogo geral; com tabela, os dela primeiro; exclusivo de outra, nunca)
  const { tabela: tabelaPreco, inativa: tabelaInativa, tabelaId: tabelaDoClienteId } = useTabelaPrecoCliente(clienteId, contratoId || null);
  // Preço da tabela do cliente: travado, como no orçamento; "Alterar preço de tabela" libera (lib/precos/trava-tabela)
  const podeAlterarPrecoTabela = usePermissoes().pode("orcamentos", "alterarPrecoTabela");
  const [erro, setErro] = useState("");
  const { salvando, comecar, terminar, vaiSair } = useSalvarUmaVez();
  // Como no orçamento: ao abrir uma medição salva (ou trocar de cliente), os itens da tabela do cliente ficam
  // marcados (o item novo recebe o preço da tabela; o já gravado mantém o seu); sem tabela, destravam
  const [motivoPrecoTabela, setMotivoPrecoTabela] = useState("");
  const [servidorPediuMotivo, setServidorPediuMotivo] = useState(false);
  useEffect(() => {
    setServicos((prev) => marcarItensDaTabela(prev, tabelaPreco?.itens, podeAlterarPrecoTabela));
    setProdutos((prev) => marcarItensDaTabela(prev, tabelaPreco?.itens, podeAlterarPrecoTabela));
  }, [tabelaPreco, podeAlterarPrecoTabela]);
  const precosDeTabelaAlterados = itensComPrecoDeTabelaAlterado([...servicos, ...produtos]);
  const pedirMotivo = precosDeTabelaAlterados.length > 0 || servidorPediuMotivo;

  useEffect(() => {
    if (!clienteId) { setContratos([]); return; }
    fetch(`/api/contratos?clienteId=${clienteId}`)
      .then((r) => r.json())
      .then((data) => setContratos(Array.isArray(data) ? data : []))
      .catch(() => setContratos([]));
  }, [clienteId]);

  // QA-40: Mensal fixo com contrato vinculado já traz a mensalidade do contrato na competência (a linha some ou
  // muda junto com o contrato, o tipo e o mês) e avisa se a competência já tem medição
  const mensalidadeId = useRef<string | null>(null);
  const [jaCobrada, setJaCobrada] = useState<{ tipo: "medicao" | "conta"; id: string; numero: string } | null>(null);
  useEffect(() => {
    // O id da linha é lido agora: o setServicos roda depois, quando a ref já pode ter mudado
    const anterior = mensalidadeId.current;
    const tirar = (prev: ItemTabela[]) => prev.filter((s) => s.id !== anterior);
    if (mode !== "novo" || tipo !== "MENSAL_FIXO" || !contratoId) {
      if (anterior) { setServicos(tirar); mensalidadeId.current = null; }
      setJaCobrada(null);
      return;
    }
    let vivo = true;
    fetch(`/api/medicoes/mensalidade?contratoId=${encodeURIComponent(contratoId)}&ano=${ano}&mes=${mes}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!vivo || !d) return;
        setJaCobrada(d.jaCobrado ?? null);
        setServicos((prev) => {
          const sem = tirar(prev);
          if (!d.linha) { mensalidadeId.current = null; return sem; }
          const id = mensalidadeId.current ?? novoId();
          mensalidadeId.current = id;
          return [{ id, catalogoId: d.linha.servicoId ?? null, descricao: d.linha.descricao, quantidade: 1, valorUnitario: d.linha.valor }, ...sem];
        });
      })
      .catch(() => {});
    return () => { vivo = false; };
  }, [mode, tipo, contratoId, mes, ano]);

  // A mesma conta do servidor: cada linha em centavos, e a soma das linhas é o total
  const { valorTotal, desconto, valorLiquido } = useMemo(
    () => calcularTotaisMedicao([...servicos, ...produtos], Number(descontoValor) || 0, Number(descontoPercent) || 0),
    [servicos, produtos, descontoValor, descontoPercent],
  );

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro("");
    if (!clienteId) return setErro("Selecione um cliente.");
    if (servicos.length === 0 && produtos.length === 0) {
      return setErro("Adicione ao menos um serviço ou produto.");
    }
    // A linha sem descrição não ia para o servidor, e o valor dela sumia do total sem aviso
    if ([...servicos, ...produtos].some((l) => !l.descricao.trim() && Number(l.valorUnitario) > 0)) {
      return setErro("Item com valor e sem descrição: informe a descrição ou exclua a linha.");
    }
    if (pedirMotivo && motivoPrecoTabela.trim().length < MOTIVO_MIN) {
      return setErro("Informe o motivo da alteração do preço de tabela.");
    }

    const idsGravados = new Set([...(inicial?.servicos ?? []), ...(inicial?.produtos ?? [])].map((i) => i.id));
    const mapItem = (it: ItemTabela, t: "SERVICO" | "PRODUTO") => ({
      // O id do item da fatura (na edição): o servidor guarda o vínculo com a OS e o material de campo (caçada FA-1).
      // A linha nova não manda id: assim o servidor sabe qual item outra pessoa removeu
      id: idsGravados.has(it.id) ? it.id : undefined,
      tipo: t,
      servicoId: t === "SERVICO" ? it.catalogoId ?? null : null,
      produtoId: t === "PRODUTO" ? it.catalogoId ?? null : null,
      descricao: it.descricao.trim(),
      quantidade: Number(it.quantidade) || 0,
      valorUnitario: Number(it.valorUnitario) || 0,
      observacao: it.observacao ?? null,
    });

    const itens = [
      ...servicos.filter((s) => s.descricao.trim()).map((s) => mapItem(s, "SERVICO")),
      ...produtos.filter((p) => p.descricao.trim()).map((p) => mapItem(p, "PRODUTO")),
    ];

    const payload = {
      clienteId,
      contratoId: contratoId || null,
      tipo,
      mes,
      ano,
      descricao: descricao?.trim() || null,
      observacao: observacao?.trim() || null,
      descontoValor: Number(descontoValor) || 0,
      descontoPercent: Number(descontoPercent) || 0,
      itens,
      motivoPrecoTabela: pedirMotivo ? motivoPrecoTabela.trim() : null,
      ...(inicial?.versao && { versao: inicial.versao }),
    };

    if (!comecar()) return;
    try {
      const url = mode === "novo" ? "/api/medicoes" : `/api/medicoes/${inicial!.id}`;
      const method = mode === "novo" ? "POST" : "PUT";
      const res = await gravarConferindoMudanca(url, payload, method);
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setErro(fraseDoErro(err, "Não foi possível salvar. Tente de novo.", (_, i) => itens[i]?.descricao));
        if (err.precoTabela && res.status === 400) setServidorPediuMotivo(true);
        return;
      }
      const saved = await res.json();
      vaiSair();
      router.push(`/financeiro/faturas/${saved.id}`);
      router.refresh();
    } catch {
      setErro("Sem conexão. Tente de novo.");
    } finally {
      terminar();
    }
  }

  // Em tela cheia, como no Conta Azul (components/ui/tela-cheia.tsx): o X, o Voltar e o Esc voltam para onde a pessoa
  // estava (sem origem, para a lista ou para a ficha da fatura); o rodapé fixo leva o Voltar e o Criar fatura
  return (
    <TelaCheia
      titulo={mode === "novo" ? "Nova fatura" : `Editar fatura ${inicial?.numero ? numeroFatura(inicial.numero) : ""}`.trim()}
      dica={mode === "novo" ? AJUDA_NOVA : AJUDA_EDITAR}
      lista={mode === "novo" ? "/financeiro/faturas" : `/financeiro/faturas/${inicial?.id}`}>
    <form id={idForm} onSubmit={salvar} className="space-y-6">

      {erro && (
        <div ref={aVista} className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-4 py-3 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          {erro}
        </div>
      )}

      {tabelaPreco && <SeloTabelaCliente nome={tabelaPreco.nome} podeAlterar={podeAlterarPrecoTabela} />}
      {tabelaInativa && (
        <p className="text-xs text-atencao-texto" data-aviso-tabela-inativa>{tabelaInativa.aviso ?? `A tabela do cliente (“${tabelaInativa.nome}”) está inativa: valem os preços padrão do catálogo.`}</p>
      )}

      <div className="card-padded space-y-6">
        <FormSection title="Identificação">
          <FormGrid cols={3}>
            <FormField label="Cliente" required>
              <BuscaSelect value={clienteId} onChange={(v) => { setClienteId(v); setContratoId(""); }} rotulo="Cliente"
                options={clientes.map((c) => ({ value: c.id, label: nomeExibido(c) }))} />
              {(obrasPorCliente[clienteId] ?? []).map((o) => (
                <a key={o.id} href={o.href} className="mt-1 block text-xs text-acento hover:underline font-medium" data-obra-do-cliente={o.numero}>Medir na obra {o.numero} — {o.titulo}</a>
              ))}
            </FormField>
            <FormField label="Tipo">
              <Select value={tipo} onChange={(e) => setTipo(e.target.value)}>
                {Object.entries(LABELS_TIPO_MEDICAO).map(([v, l]) => (
                  <option key={v} value={v}>{l}</option>
                ))}
              </Select>
            </FormField>
            <FormField label="Contrato vinculado" hint="Opcional — contratos do cliente selecionado">
              <BuscaSelect value={contratoId} onChange={setContratoId} rotulo="Contrato vinculado" placeholder="Nenhum"
                options={contratos.map((c) => ({ value: c.id, label: c.numero }))} />
              {jaCobrada && (
                <p className="mt-1 text-xs text-atencao-texto" data-competencia-ja-cobrada>
                  {jaCobrada.tipo === "conta" ? "Este mês do contrato já foi cobrado na conta" : "Este mês do contrato já está na medição"}{" "}
                  <a href={jaCobrada.tipo === "conta" ? hrefContaReceber(jaCobrada.id) : `/financeiro/faturas/${jaCobrada.id}`} className="font-semibold hover:underline">{jaCobrada.numero}</a>.
                  {" "}Para cobrar um serviço a mais neste mês, use o tipo Adicional.
                </p>
              )}
            </FormField>
            <FormField label="Mês de referência">
              <Select value={String(mes)} onChange={(e) => setMes(Number(e.target.value))}>
                {MESES_PT.map((m, i) => (
                  <option key={i} value={i + 1}>{m}</option>
                ))}
              </Select>
            </FormField>
            <FormField label="Ano de referência">
              <Input type="number" min={2000} max={2100} value={ano} onChange={(e) => setAno(Number(e.target.value) || anoBR(agora))} />
            </FormField>
          </FormGrid>
          <FormField label="Descrição">
            <Textarea value={descricao ?? ""} onChange={(e) => setDescricao(e.target.value)} rows={2} placeholder="Ex.: Medição mensal — contrato de manutenção" />
          </FormField>
          <FormField label="Observações internas">
            <Textarea value={observacao ?? ""} onChange={(e) => setObservacao(e.target.value)} rows={2} />
          </FormField>
        </FormSection>
      </div>

      <div className="card-padded">
        <ItensTabela titulo="Serviços" labelAdicionar="Pesquisar serviço por nome ou código..." catalogo={catalogoServicos} itens={servicos} onChange={setServicos} tabela={tabelaPreco} tabelaDoClienteId={tabelaDoClienteId} podeAlterarPrecoTabela={podeAlterarPrecoTabela} />
      </div>

      <div className="card-padded">
        <ItensTabela titulo="Produtos" labelAdicionar="Pesquisar produto por nome ou código..." catalogo={catalogoProdutos} itens={produtos} onChange={setProdutos} tabela={tabelaPreco} tabelaDoClienteId={tabelaDoClienteId} podeAlterarPrecoTabela={podeAlterarPrecoTabela} />
      </div>

      {pedirMotivo && <MotivoPrecoTabela alterados={precosDeTabelaAlterados} valor={motivoPrecoTabela} onChange={setMotivoPrecoTabela} />}

      <div className="card-padded">
        <FormSection title="Totais">
          <FormGrid cols={2}>
            <FormField label="Desconto (R$)">
              <InputNumero valor={descontoValor || null} onChange={(v) => setDescontoValor(v ?? 0)} placeholder="0,00" aria-label="Desconto em reais" data-desconto-valor />
            </FormField>
            <FormField label="Desconto (%)">
              <InputNumero valor={descontoPercent || null} onChange={(v) => setDescontoPercent(v ?? 0)} placeholder="0" aria-label="Desconto em percentual" data-desconto-percentual />
            </FormField>
          </FormGrid>
          <div className="border-t border-surface-border pt-4 space-y-2 max-w-sm ml-auto">
            <div className="flex justify-between text-sm">
              <span className="text-ink-muted">Valor bruto</span>
              <span className="tabular-nums text-ink">{formatarMoeda(valorTotal)}</span>
            </div>
            {desconto > 0 && (
              <div className="flex justify-between text-sm">
                <span className="text-ink-muted">Desconto</span>
                <span className="tabular-nums text-atrasado">- {formatarMoeda(desconto)}</span>
              </div>
            )}
            <div className="flex justify-between pt-2 border-t-2 border-success-500/40">
              <span className="text-sm font-bold uppercase tracking-wider text-ink-muted">Valor líquido</span>
              <span className="text-xl font-bold tabular-nums text-success-700">{formatarMoeda(valorLiquido)}</span>
            </div>
          </div>
        </FormSection>
      </div>

      <RodapeTelaCheia>
        <RodapeFatura idForm={idForm} salvando={salvando} jaCobrada={!!jaCobrada} novo={mode === "novo"} />
      </RodapeTelaCheia>
    </form>
    </TelaCheia>
  );
}

/** O rodapé fixo da tela cheia: Voltar à esquerda e Criar fatura à direita (fora do <form>: o envio vai pelo id dele) */
function RodapeFatura({ idForm, salvando, jaCobrada, novo }: { idForm: string | undefined; salvando: boolean; jaCobrada: boolean; novo: boolean }) {
  const telaCheia = useTelaCheia();
  return (
    <div className="flex items-center justify-between gap-3" data-rodape-fatura>
      <Button type="button" variant="secondary" onClick={() => telaCheia?.voltar()} data-voltar>Voltar</Button>
      <Button type="submit" form={idForm} loading={salvando} disabled={jaCobrada} title={jaCobrada ? "Este mês do contrato já está cobrado" : undefined}>
        {novo ? "Criar fatura" : "Salvar alterações"}
      </Button>
    </div>
  );
}
