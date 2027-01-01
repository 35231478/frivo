"use client";

import { useState } from "react";
import { ReceiptText } from "lucide-react";
import { ItemMenu } from "@/components/ui/menu-acoes";
import { ReplicarImpostos } from "@/components/servicos/replicar-impostos";
import { useBibliotecaClimatizacao } from "@/components/climatizacao/biblioteca";
import { CadastroPadrao, GrupoDuasColunas } from "@/components/cadastros/cadastro-padrao";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { SecaoFiscalServico } from "@/components/servicos/secao-fiscal-servico";
import { SecaoMateriaisServico } from "@/components/servicos/secao-materiais-servico";
import { MateriaisDoServico, SecaoFormacaoPreco } from "@/components/servicos/formacao-preco";
import { SecaoMaterialEquipamento } from "@/components/servicos/secao-material-equipamento";
import { HistoricoPreco } from "@/components/historico/historico-preco";
import { podeVerCustoDeCompra } from "@/lib/estoque/custo-acesso";
import { GRUPO_MATERIAIS, GRUPO_MATERIAL_EQUIPAMENTO, GRUPO_NFSE, GRUPO_PRECO, SECAO_SERVICO } from "@/lib/cadastros/registro";

const GRUPOS = {
  [SECAO_SERVICO]: GrupoDuasColunas,
  [GRUPO_MATERIAIS]: SecaoMateriaisServico, [GRUPO_MATERIAL_EQUIPAMENTO]: SecaoMaterialEquipamento,
  [GRUPO_PRECO]: SecaoFormacaoPreco, [GRUPO_NFSE]: SecaoFiscalServico, "Outros tributos": GrupoDuasColunas,
};

/**
 * Serviços, no padrão do Conta Azul: Ações na linha, Ações em lote à vista e cadastro em tela cheia com Tipo (prestado,
 * tomado ou os dois), valor de custo e centro de custo. Campos, colunas e permissões em lib/cadastros/registro.ts.
 */
export function TelaServicos() {
  const { pode } = usePermissoes();
  const veCusto = podeVerCustoDeCompra(pode);
  const replica = pode("configuracoes", "gerenciar") && pode("financeiro", "fiscal");
  const [replicando, setReplicando] = useState<{ id: string; nome: string } | null>(null);
  const [versao, setVersao] = useState(0);
  const biblioteca = useBibliotecaClimatizacao("servicos", () => setVersao((v) => v + 1));
  return (
    <div data-tela-cadastro-lista>
      <MateriaisDoServico>
      <CadastroPadrao
        entidade="servicos" titulo="Serviços" grupos={GRUPOS} recarregarQuando={versao}
        opcoesDoNovo={() => [biblioteca.noNovo]} acaoNoVazio={biblioteca.noVazio}
        // O custo só aparece para quem pode ver custo (o servidor também não manda)
        esconder={(parte) => parte.campo === "valorCusto" && !veCusto}
        secaoRegistro={(s) => <HistoricoPreco entidade="servicos" id={s.id} />}
        // E3.2: quantas linhas de materiais padrão (a composição inteira só no formulário)
        celula={(col, s) => { if (col !== "materiais") return undefined; const n = Number(s._count?.materiais ?? 0); return n ? <span data-materiais={n}>{n} {n === 1 ? "linha" : "linhas"}</span> : "—"; }}
        menuLinha={(s, fechar) => ({
          depois: replica && <ItemMenu id="replicar-impostos" icone={ReceiptText} onClick={() => { fechar(); setReplicando({ id: s.id, nome: s.nome }); }}>Replicar impostos</ItemMenu>,
        })}
      />
      </MateriaisDoServico>
      {biblioteca.gaveta}
      {replicando && <ReplicarImpostos servico={replicando} onFechar={() => setReplicando(null)} aoReplicar={() => setVersao((v) => v + 1)} />}
    </div>
  );
}
