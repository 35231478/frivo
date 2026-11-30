"use client";

import { usePermissoes } from "@/components/providers/permissoes-provider";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { BuscaSelect } from "@/components/ui/busca-select";
import { Textarea } from "@/components/ui/textarea";
import { FormField, FormGrid, FormSection } from "@/components/ui/form-field";
import { PageHeader } from "@/components/ui/page-header";
import { ItensTabela, type ItemTabela, type CatalogoItem, type TabelaPrecoCliente } from "@/components/orcamento/itens-tabela";
import { LABELS_TIPO_MEDICAO, MESES_PT, formatarMoeda } from "@/lib/utils";
import { AlertCircle } from "lucide-react";
import { itensComPrecoDeTabelaAlterado, marcarItensDaTabela, MOTIVO_MIN } from "@/lib/precos/trava-tabela";
import { MotivoPrecoTabela, SeloTabelaCliente } from "@/components/orcamento/preco-tabela-tela";
import { anoBR, mesBR } from "@/lib/fuso";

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
const AJUDA_NOVA = "Medição de contrato: o que foi executado no mês vira um documento para o cliente aprovar. O desconto e as retenções entram depois, na ficha. Fatura de OS ou de orçamento nasce no botão Faturar da própria venda.";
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
  const [tabelaPreco, setTabelaPreco] = useState<TabelaPrecoCliente | null>(null);
  // Preço da tabela do cliente: travado, como no orçamento; "Alterar preço de tabela" libera (lib/precos/trava-tabela)
  const podeAlterarPrecoTabela = usePermissoes().pode("orcamentos", "alterarPrecoTabela");
  /** O cliente está ligado a uma tabela inativa: valem os preços padrão do catálogo, e a tela avisa */
  const [tabelaInativa, setTabelaInativa] = useState<{ id: string; nome: string } | null>(null);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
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
    if (!clienteId) {
      setContratos([]);
      setTabelaPreco(null);
      setTabelaInativa(null);
      return;
    }
    fetch(`/api/contratos?clienteId=${clienteId}`)
      .then((r) => r.json())
      .then((data) => setContratos(Array.isArray(data) ? data : []))
      .catch(() => setContratos([]));
    fetch(`/api/clientes/${clienteId}/tabela-preco`)
      .then((r) => r.json())
      .then((d) => { setTabelaPreco(d && d.itens ? d : null); setTabelaInativa(d?.vinculadaInativa ?? null); })
      .catch(() => { setTabelaPreco(null); setTabelaInativa(null); });
  }, [clienteId]);

  const valorTotal = useMemo(() => {
    const all = [...servicos, ...produtos];
    return all.reduce((acc, it) => acc + (Number(it.quantidade) || 0) * (Number(it.valorUnitario) || 0), 0);
  }, [servicos, produtos]);

  const desconto = useMemo(() => {
    const d = (Number(descontoValor) || 0) + valorTotal * ((Number(descontoPercent) || 0) / 100);
    return Math.min(valorTotal, d);
  }, [descontoValor, descontoPercent, valorTotal]);

  const valorLiquido = Math.max(0, valorTotal - desconto);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro("");
    if (!clienteId) return setErro("Selecione um cliente.");
    if (servicos.length === 0 && produtos.length === 0) {
      return setErro("Adicione ao menos um serviço ou produto.");
    }
    if (pedirMotivo && motivoPrecoTabela.trim().length < MOTIVO_MIN) {
      return setErro("Informe o motivo da alteração do preço de tabela.");
    }

    const mapItem = (it: ItemTabela, t: "SERVICO" | "PRODUTO") => ({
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
    };

    setSalvando(true);
    try {
      const url = mode === "novo" ? "/api/medicoes" : `/api/medicoes/${inicial!.id}`;
      const method = mode === "novo" ? "POST" : "PUT";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setErro(err.erro ?? "Erro ao salvar.");
        if (err.precoTabela && res.status === 400) setServidorPediuMotivo(true);
        return;
      }
      const saved = await res.json();
      router.push(`/financeiro/medicoes/${saved.id}`);
      router.refresh();
    } catch {
      setErro("Erro de conexão.");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <form onSubmit={salvar} className="space-y-6">
      <PageHeader
        title={mode === "novo" ? "Nova medição" : `Editar ${inicial?.numero ?? "medição"}`}
        description={mode === "novo" ? "Crie uma medição para faturamento" : "Edite os dados desta medição"}
        dica={mode === "novo" ? AJUDA_NOVA : AJUDA_EDITAR}
        backHref={mode === "novo" ? "/financeiro/medicoes" : `/financeiro/medicoes/${inicial?.id}`}
        actions={
          <>
            <Button type="button" variant="secondary" onClick={() => router.back()}>Cancelar</Button>
            <Button type="submit" loading={salvando} variant="primary">
              {mode === "novo" ? "Criar medição" : "Salvar alterações"}
            </Button>
          </>
        }
      />

      {erro && (
        <div className="bg-atrasado-claro border border-atrasado/20 text-atrasado-texto text-sm rounded-lg px-4 py-3 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          {erro}
        </div>
      )}

      {tabelaPreco && <SeloTabelaCliente nome={tabelaPreco.nome} podeAlterar={podeAlterarPrecoTabela} />}
      {tabelaInativa && (
        <p className="text-xs text-atencao-texto" data-aviso-tabela-inativa>A tabela do cliente (“{tabelaInativa.nome}”) está inativa: valem os preços padrão do catálogo.</p>
      )}

      <div className="card-padded space-y-6">
        <FormSection title="Identificação">
          <FormGrid cols={2}>
            <FormField label="Cliente" required>
              <BuscaSelect value={clienteId} onChange={(v) => { setClienteId(v); setContratoId(""); }} rotulo="Cliente"
                options={clientes.map((c) => ({ value: c.id, label: c.nomeFantasia ?? c.nome }))} />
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
            </FormField>
          </FormGrid>
          <FormGrid cols={2}>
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
        <ItensTabela titulo="Serviços" labelAdicionar="Pesquisar serviço por nome ou código..." catalogo={catalogoServicos} itens={servicos} onChange={setServicos} tabela={tabelaPreco} podeAlterarPrecoTabela={podeAlterarPrecoTabela} />
      </div>

      <div className="card-padded">
        <ItensTabela titulo="Produtos" labelAdicionar="Pesquisar produto por nome ou código..." catalogo={catalogoProdutos} itens={produtos} onChange={setProdutos} tabela={tabelaPreco} podeAlterarPrecoTabela={podeAlterarPrecoTabela} />
      </div>

      {pedirMotivo && <MotivoPrecoTabela alterados={precosDeTabelaAlterados} valor={motivoPrecoTabela} onChange={setMotivoPrecoTabela} />}

      <div className="card-padded">
        <FormSection title="Totais">
          <FormGrid cols={2}>
            <FormField label="Desconto (R$)">
              <Input type="number" step="0.01" min="0" value={descontoValor} onChange={(e) => setDescontoValor(Number(e.target.value) || 0)} />
            </FormField>
            <FormField label="Desconto (%)">
              <Input type="number" step="0.01" min="0" max="100" value={descontoPercent} onChange={(e) => setDescontoPercent(Number(e.target.value) || 0)} />
            </FormField>
          </FormGrid>
          <div className="border-t border-surface-border pt-4 space-y-2 max-w-sm ml-auto">
            <div className="flex justify-between text-sm">
              <span className="text-ink-muted">Valor bruto</span>
              <span className="font-mono text-ink">{formatarMoeda(valorTotal)}</span>
            </div>
            {desconto > 0 && (
              <div className="flex justify-between text-sm">
                <span className="text-ink-muted">Desconto</span>
                <span className="font-mono text-atrasado">- {formatarMoeda(desconto)}</span>
              </div>
            )}
            <div className="flex justify-between pt-2 border-t-2 border-success-500/40">
              <span className="text-sm font-bold uppercase tracking-wider text-ink-muted">Valor líquido</span>
              <span className="text-xl font-bold text-success-700">{formatarMoeda(valorLiquido)}</span>
            </div>
          </div>
        </FormSection>
      </div>

      <div className="flex justify-end gap-2 pb-4">
        <Button type="button" variant="secondary" onClick={() => router.back()}>Cancelar</Button>
        <Button type="submit" loading={salvando}>{mode === "novo" ? "Criar medição" : "Salvar alterações"}</Button>
      </div>
    </form>
  );
}
