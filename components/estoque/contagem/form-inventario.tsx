"use client";

/**
 * NOVO INVENTÁRIO em tela cheia, no padrão do Conta Azul: os Dados (descrição, data, local e quem conta), depois os
 * Produtos, escolhidos um a um com os filtros ou todos de uma vez. Continuar cria o inventário e abre as quantidades.
 * Via planilha, a segunda etapa é a planilha preenchida, e o próximo passo é o resumo.
 */
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { EscolherProdutos, type ProdutoEscolhido } from "@/components/estoque/contagem/escolher-produtos";
import { PlanilhaInventario, type PreviaPlanilha } from "@/components/estoque/contagem/planilha-inventario";
import { toast } from "@/components/ui/avisos";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { Input } from "@/components/ui/input";
import { InputData } from "@/components/ui/input-data";
import { Select } from "@/components/ui/select";
import { Stepper } from "@/components/ui/stepper";
import { RodapeTelaCheia, useTelaCheia } from "@/components/ui/tela-cheia";
import { Textarea } from "@/components/ui/textarea";
import { DIAS_INVENTARIO, lerDataInventario, PASSOS_INVENTARIO, PASSOS_PLANILHA, type LocalContagem } from "@/lib/estoque/contagem";
import { chaveHojeBR } from "@/lib/fuso";
import { useSalvarUmaVez } from "@/components/ui/use-salvar-uma-vez";

interface Opcao { id: string; nome: string }
export interface LocalInventario { id: string; tipo: LocalContagem; nome: string }
const CARD = "bg-white rounded-card shadow-card border border-surface-border p-5 sm:p-6 space-y-5";
const LISTA = "/estoque/contagens";
const chaveLocal = (l: LocalInventario) => `${l.tipo}:${l.id}`;

export function FormInventario({ planilha, locais, categorias, pessoas, usuarioId, veiculoInicial, veiculosDesligados }: { planilha: boolean; veiculoInicial?: string; /** Há veículo, e "Controlar estoque do veículo" está desligado */ veiculosDesligados?: boolean; locais: LocalInventario[]; categorias: Opcao[]; pessoas: Opcao[]; usuarioId: string }) {
  const router = useRouter();
  const tela = useTelaCheia();
  const erros = useErrosDoFormulario();
  const [passo, setPasso] = useState(0);
  const [descricao, setDescricao] = useState("");
  const [data, setData] = useState(chaveHojeBR());
  const [localChave, setLocal] = useState(chaveLocal(locais.find((l) => l.tipo === "VEICULO" && l.id === veiculoInicial) ?? locais[0]));
  const [responsavelId, setResponsavel] = useState(pessoas.some((p) => p.id === usuarioId) ? usuarioId : "");
  const [observacao, setObservacao] = useState("");
  const [produtos, setProdutos] = useState<Map<string, ProdutoEscolhido>>(new Map());
  const [categoriaId, setCategoria] = useState("");
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [previa, setPrevia] = useState<PreviaPlanilha | null>(null);
  const { salvando, comecar, terminar, vaiSair } = useSalvarUmaVez();
  const local = locais.find((l) => chaveLocal(l) === localChave) ?? locais[0];
  const souEu = responsavelId === usuarioId;

  function errosDosDados() {
    const e: Record<string, string> = {};
    if (!descricao.trim()) e.descricao = "Informe a descrição.";
    const { erro } = data ? lerDataInventario(data) : { erro: "Informe a data." };
    if (erro) e.dataInventario = erro;
    if (!planilha && !responsavelId) e.responsavelId = "Escolha quem vai contar.";
    return e;
  }
  const seguir = () => { if (erros.validar(errosDosDados())) setPasso(1); };
  /** A recusa de um campo dos Dados leva de volta para a etapa dele */
  function recusar(d: { campos?: Record<string, string> }, geral: string) {
    if (Object.keys(d.campos ?? {}).some((c) => ["descricao", "dataInventario", "veiculoId", "responsavelId", "observacao"].includes(c))) setPasso(0);
    setTimeout(() => erros.erroDaApi(d, geral), 0);
  }

  async function criar() {
    erros.limparTudo();
    if (planilha ? !previa?.contadas.length || previa.erros.length > 0 : !produtos.size) {
      erros.definirGeral(!planilha ? "Adicione ao menos um produto." : previa?.erros.length ? "Corrija as linhas com erro e envie a planilha de novo." : "Envie a planilha com as quantidades.");
      return;
    }
    if (!comecar()) return;
    try {
      const comum = { descricao: descricao.trim(), dataInventario: data, observacao: observacao.trim() };
      let r: Response;
      if (planilha) {
        const corpo = new FormData();
        const campos = { ...comum, etapa: "confirmar", local: local.tipo, veiculoId: local.id, categoriaProdutoId: categoriaId };
        corpo.set("arquivo", arquivo!);
        for (const [k, v] of Object.entries(campos)) corpo.set(k, v);
        r = await fetch("/api/estoque/contagens/planilha", { method: "POST", body: corpo });
      } else {
        r = await fetch("/api/estoque/contagens", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...comum, observacao: comum.observacao || null, localTipo: local.tipo, veiculoId: local.id || null, responsavelId, produtoIds: [...produtos.keys()] }),
        });
      }
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { recusar(d, "Não foi possível criar o inventário. Tente de novo."); return; }
      vaiSair();
      if (planilha) { router.replace(`${LISTA}/${d.id}`); return; }
      if (souEu) { router.replace(`${LISTA}/${d.id}/contar`); return; }
      toast(`Inventário criado para ${pessoas.find((p) => p.id === responsavelId)?.nome ?? "quem conta"}.`);
      if (tela) tela.voltar({ salvo: true }); else { router.push(LISTA); router.refresh(); }
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); } finally { terminar(); }
  }

  const dados = (
    <section className={CARD} data-etapa-dados>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <FormField label="Descrição" required name="descricao" valor={descricao} className="sm:col-span-2 lg:col-span-1">
          <Input value={descricao} onChange={(e) => setDescricao(e.target.value)} maxLength={120} data-descricao />
        </FormField>
        <FormField label="Data do inventário" required name="dataInventario" valor={data}
          dica={`Até ${DIAS_INVENTARIO} dias atrás. Em data anterior, as quantidades valem para o fim daquele dia, e o que entrou e saiu depois continua valendo.`}>
          <InputData value={data} onChange={setData} data-data-inventario />
        </FormField>
        <FormField label="Local" name="veiculoId" valor={localChave}
          hint={veiculosDesligados && <span data-veiculos-desligados>Para contar veículo, <Link href="/configuracoes?aba=operacao&secao=materiais-campo" className="font-medium text-brand-700 underline">ligue o estoque do veículo</Link>.</span>}>
          <Select value={localChave} onChange={(e) => { setLocal(e.target.value); setArquivo(null); setPrevia(null); }} data-local-inventario>
            {locais.map((l) => <option key={chaveLocal(l)} value={chaveLocal(l)}>{l.nome}</option>)}
          </Select>
        </FormField>
        {!planilha && (
          <FormField label="Quem vai contar" required name="responsavelId" valor={responsavelId}
            hint={pessoas.length ? undefined : "Ninguém tem Estoque › Contar. Ligue em Configurações › Perfis de acesso."}
            dica="Outra pessoa conta pelo celular, em Estoque › Inventários, sem ver o saldo.">
            <Select value={responsavelId} onChange={(e) => setResponsavel(e.target.value)} placeholder="Escolha" data-quem-conta>
              {pessoas.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
            </Select>
          </FormField>
        )}
      </div>
      <FormField label="Observação" name="observacao"><Textarea rows={2} maxLength={500} value={observacao} onChange={(e) => setObservacao(e.target.value)} /></FormField>
    </section>
  );
  const resumo = <p className="text-sm text-ink-muted" data-resumo-dados>{descricao.trim()} · {data.split("-").reverse().join("/")} · {local.nome}</p>;

  return (
    <ErrosDoFormulario valor={erros}>
      <div ref={erros.ref} className="space-y-5 pb-4" data-form-inventario={planilha ? "planilha" : "produtos"}>
        <Stepper passos={planilha ? PASSOS_PLANILHA : PASSOS_INVENTARIO} atual={passo} rotulo="Etapas do inventário" className="max-w-xl" />
        <ResumoDeErros />
        {passo === 0 ? dados : planilha ? (
          <section className={CARD} data-etapa-planilha>
            {resumo}
            <PlanilhaInventario local={local} categorias={categorias} categoriaId={categoriaId} onCategoria={setCategoria} arquivo={arquivo} onArquivo={setArquivo} previa={previa} onPrevia={setPrevia} />
          </section>
        ) : (
          <section className={CARD} data-etapa-produtos>
            {resumo}
            <EscolherProdutos categorias={categorias} escolhidos={produtos} onEscolher={setProdutos} />
          </section>
        )}
        <RodapeTelaCheia>
          <div className="flex items-center justify-between gap-3">
            {passo === 0
              ? <Button type="button" variant="secondary" onClick={() => (tela ? tela.voltar() : router.push(LISTA))}>Cancelar</Button>
              : <Button type="button" variant="secondary" onClick={() => setPasso(0)} disabled={salvando} data-voltar-etapa><ArrowLeft className="w-4 h-4" aria-hidden /> Voltar</Button>}
            {passo === 0
              ? <Button type="button" onClick={seguir} data-continuar>Continuar <ArrowRight className="w-4 h-4" aria-hidden /></Button>
              : <Button type="button" onClick={() => void criar()} loading={salvando} data-criar-inventario>
                  {planilha || souEu ? <>Continuar <ArrowRight className="w-4 h-4" aria-hidden /></> : "Criar inventário"}
                </Button>}
          </div>
        </RodapeTelaCheia>
      </div>
    </ErrosDoFormulario>
  );
}
