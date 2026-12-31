"use client";

import { useState, type ReactNode } from "react";
import { toast } from "@/components/ui/avisos";
import { gravarConferindoMudanca } from "@/lib/ao-mesmo-tempo/gravar";
import { Input } from "@/components/ui/input";
import { SeletorCadastro, useCadastro } from "@/components/cadastros/seletor-cadastro";
import { SeletorCategoria } from "@/components/financeiro/seletor-categoria";
import { Bloco, Campo, Recolhivel, ValorGrande } from "@/components/financeiro/detalhe/painel-detalhe";
import { EditorInline } from "@/components/financeiro/detalhe/editor-inline";
import { TabelaCategorias } from "@/components/financeiro/detalhe/tabela-categorias";
import { formatarData } from "@/lib/utils";
import type { ItemCadastro } from "@/lib/cadastros/opcoes";
import { temRateio, type LinhaRateioView } from "@/lib/financeiro/rateio";
import type { TipoLancamento } from "@/lib/financeiro/detalhe-lancamento";

/**
 * Os blocos do "Informar recebimento" e do "Informar pagamento" que mostram o lançamento, como no Conta Azul
 * (docs/financeiro/diferencas-conta-azul.csv, linhas 44, 45, 46 e 49): "Informações do lançamento" e "Informações da
 * parcela" antes do dinheiro, e o rateio recolhido no fim. Categoria, centro de custo e descrição têm o lápis dos
 * detalhes, com as mesmas travas; a gravação é na hora e não mexe no que já foi digitado no recebimento.
 */
export interface DadosDoLancamento {
  tipo: TipoLancamento; id: string;
  pessoa: string; codigoReferencia: string | null; competencia: string | null;
  categoriaId: string | null; categoria: string;
  centroCustoId: string | null; centroCusto: string | null;
  recorrente: boolean; vencimento: string | null;
  /** "2/3", o mesmo número da lista (parcela, repetição ou competência do contrato); nulo na conta avulsa */
  parcela: string | null;
  descricao: string; valor: number;
  rateio: LinhaRateioView[] | null;
  /** O lápis: as mesmas regras do Editar */
  podeLapis: boolean;
  /** Conciliado com o extrato do banco: só a descrição tem o lápis (lib/financeiro/lancamento-conciliado) */
  soDescricao?: boolean;
}

const LADO = {
  receita: { rota: "/api/contas-receber", pessoa: "Cliente", categoria: "RECEITA" },
  despesa: { rota: "/api/contas-pagar", pessoa: "Fornecedor", categoria: "DESPESA" },
} as const;
const data = (d: string | null) => (d ? formatarData(d) : "—");

/** "Padaria Trigo Novo · Limpeza de três splits": no celular, em cima do dinheiro */
export const resumoDoLancamento = (d: Pick<DadosDoLancamento, "pessoa" | "descricao">) => [d.pessoa, d.descricao].filter((x) => x && x !== "—").join(" · ");

export function InformacoesDoLancamento({ d, categorias, onGravado }: { d: DadosDoLancamento; categorias?: ItemCadastro[]; onGravado: () => void }) {
  const L = LADO[d.tipo];
  const cad = useCadastro("categorias-financeiras", categorias);
  const [categoria, setCategoria] = useState("");
  const [centro, setCentro] = useState("");
  const [descricao, setDescricao] = useState("");
  const comRateio = temRateio(d.rateio);
  const centros = comRateio ? [...new Set(d.rateio!.flatMap((l) => l.centros.map((c) => c.nome ?? c.centroCustoId)))] : [];

  /** O PUT só com o campo mudado; as travas são do servidor */
  async function gravar(campos: Record<string, unknown>, aviso: string): Promise<string | null> {
    try {
      const res = await gravarConferindoMudanca(`${L.rota}/${d.id}`, campos);
      const j = await res.json().catch(() => ({}));
      if (!res.ok) return j.erro ?? "Não foi possível salvar. Tente de novo.";
      toast(aviso, "sucesso");
      onGravado();
      return null;
    } catch { return "Sem conexão. Tente de novo."; }
  }
  const comLapis = d.podeLapis && !comRateio;

  return (
    // O lápis grava na hora: não conta como alteração do recebimento ou do pagamento
    <div className="space-y-4" data-sem-aviso data-informacoes-informar>
      <Bloco titulo="Informações do lançamento" dados={{ "data-bloco": "lancamento-informar" }}>
        <dl className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-x-6 gap-y-4">
          <Campo rotulo={L.pessoa}>{d.pessoa}</Campo>
          <Campo rotulo="Código de referência">{d.codigoReferencia || "—"}</Campo>
          <Campo rotulo="Data de competência">{data(d.competencia)}</Campo>
          <Campo rotulo="Categoria">
            <EditorInline rotulo="Categoria" dados={{ "data-informar-categoria": "" }}
              valor={comRateio ? `${d.rateio!.length} informadas` : d.categoria}
              aoAbrir={() => setCategoria(d.categoriaId ?? "")}
              onSalvar={comLapis ? () => gravar({ categoriaId: categoria || null }, "Categoria alterada.") : undefined}
              campo={<SeletorCategoria tipo={L.categoria} itens={cad.itens as unknown as ItemCadastro[]} valor={categoria} vazio="Sem categoria" onChange={setCategoria} />} />
          </Campo>
          <Campo rotulo="Centro de custo">
            <EditorInline rotulo="Centro de custo" dados={{ "data-informar-centro": "" }}
              valor={comRateio ? (centros.length === 0 ? "—" : centros.length === 1 ? centros[0] : `${centros.length} informados`) : d.centroCusto ?? "—"}
              aoAbrir={() => setCentro(d.centroCustoId ?? "")}
              onSalvar={comLapis ? () => gravar({ centroCustoId: centro || null }, "Centro de custo alterado.") : undefined}
              campo={<SeletorCadastro entidade="centros-custo" valor={centro} vazio="Sem centro de custo" onChange={setCentro} nome="centroCustoId" />} />
          </Campo>
          <Campo rotulo="Recorrente">{d.recorrente ? "Sim" : "Não"}</Campo>
        </dl>
      </Bloco>
      <Bloco titulo={d.parcela ? `Informações da parcela ${d.parcela}` : "Informações da parcela"} dados={{ "data-bloco": "parcela-informar" }}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <dl className="grid grid-cols-1 sm:grid-cols-3 gap-x-6 gap-y-4 flex-1 min-w-0">
            <Campo rotulo="Vencimento">{data(d.vencimento)}</Campo>
            <Campo rotulo="Parcela">{d.parcela ?? "1/1"}</Campo>
            <Campo rotulo="Descrição">
              <EditorInline rotulo="Descrição" dados={{ "data-informar-descricao": "" }} valor={d.descricao}
                aoAbrir={() => setDescricao(d.descricao)} podeSalvar={!!descricao.trim()}
                onSalvar={d.podeLapis || d.soDescricao ? () => gravar({ descricao: descricao.trim(), ...(d.soDescricao && { antes: { descricao: d.descricao } }) }, "Descrição alterada.") : undefined}
                campo={<Input value={descricao} onChange={(e) => setDescricao(e.target.value)} maxLength={500} aria-label="Descrição" autoFocus />} />
            </Campo>
          </dl>
          <ValorGrande rotulo="Valor total" valor={d.valor} />
        </div>
      </Bloco>
    </div>
  );
}

/** O rateio, recolhido, no fim do painel */
export function RateioDoLancamento({ d }: { d: DadosDoLancamento }): ReactNode {
  const [aberto, setAberto] = useState(false);
  return (
    <Recolhivel titulo="Informações de categoria e centro de custo" aberto={aberto} onAlternar={() => setAberto((x) => !x)} dados={{ "data-secao": "categorias-informar" }}>
      <TabelaCategorias rateio={d.rateio} nomeCategoria={d.categoria} nomeCentro={d.centroCusto} valor={d.valor} />
    </Recolhivel>
  );
}
