"use client";

import { CadastroPadrao, GrupoDuasColunas } from "@/components/cadastros/cadastro-padrao";
import { SecaoFiscalServico } from "@/components/servicos/secao-fiscal-servico";
import { SecaoMateriaisServico } from "@/components/servicos/secao-materiais-servico";
import { SecaoMaterialEquipamento } from "@/components/servicos/secao-material-equipamento";
import { HistoricoPreco } from "@/components/historico/historico-preco";
import { GRUPO_MATERIAIS, GRUPO_MATERIAL_EQUIPAMENTO, GRUPO_NFSE, SECAO_SERVICO } from "@/lib/cadastros/registro";

const GRUPOS = {
  [SECAO_SERVICO]: GrupoDuasColunas,
  [GRUPO_MATERIAIS]: SecaoMateriaisServico, [GRUPO_MATERIAL_EQUIPAMENTO]: SecaoMaterialEquipamento,
  [GRUPO_NFSE]: SecaoFiscalServico, "Outros tributos": GrupoDuasColunas,
};

/** Cadastro padronizado: campos, colunas, validação e permissões em lib/cadastros/registro.ts. */
export function TelaServicos() {
  return (
    <div data-tela-cadastro-lista>
        <CadastroPadrao
          entidade="servicos" titulo="Serviços" grupos={GRUPOS}
          secaoRegistro={(s) => <HistoricoPreco entidade="servicos" id={s.id} />}
          // E3.2: quantas linhas de materiais padrão (a composição inteira só no formulário)
          celula={(col, s) => { if (col !== "materiais") return undefined; const n = Number(s._count?.materiais ?? 0); return n ? <span data-materiais={n}>{n} {n === 1 ? "linha" : "linhas"}</span> : "—"; }}
        />
    </div>
  );
}
