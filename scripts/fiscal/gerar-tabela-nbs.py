"""
Gera lib/nfse/tabela-nbs.ts a partir das duas planilhas oficiais do portal da NFS-e (gov.br/nfse).

  python3 -I scripts/fiscal/gerar-tabela-nbs.py <anexo-b.xlsx> <anexo-viii.xlsx> lib/nfse/tabela-nbs.ts

  - Anexo B: a tabela NBS que a regra E0316 confere (aba LISTA.NBS_v2.0). Só entram os códigos completos
    (1.2001.60.00); os títulos dos grupos ficam de fora, porque não valem na nota. A linha 9.9999.99.99 vem sem descrição
    (não identifica serviço nenhum) e também fica de fora.
  - Anexo VIII: a correlação entre o item da LC 116 e a NBS (aba "tabela geral"). Só entram os itens da lista de
    serviços (NN.NN); os itens 99.xx não são serviços da LC 116.
Ao sair versão nova: baixar, rodar, trocar as versões abaixo e conferir o diff.
"""
import collections
import hashlib
import json
import re
import sys

import openpyxl

ANEXO_B = ("1.01", "2026-01-22", "https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/documentacao-atual/anexo-b-nbs2-lista-servico-nacional-snnfse-v1.01-20260122.xlsx")
ANEXO_VIII = ("1.02.00", "2026-10-26", "https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/rtc/anexo_viii-tabela-correlacao-v01-02-00-20261026.xlsx")


def sha(caminho):
    with open(caminho, "rb") as f:
        return hashlib.sha256(f.read()).hexdigest()


def linhas(caminho, aba):
    return list(openpyxl.load_workbook(caminho, read_only=True)[aba].iter_rows(values_only=True))[1:]


def main(anexo_b, anexo_viii, saida):
    tabela = {}
    for codigo, descricao, *_ in linhas(anexo_b, "LISTA.NBS_v2.0"):
        codigo = str(codigo or "").strip()
        if re.fullmatch(r"\d\.\d{4}\.\d\d\.\d\d", codigo) and str(descricao or "").strip():
            assert codigo not in tabela, f"NBS repetida: {codigo}"
            tabela[codigo] = re.sub(r"\s+", " ", str(descricao or "")).strip()
    correlacao, item = collections.OrderedDict(), None
    for linha in linhas(anexo_viii, "tabela geral"):
        if linha[0]:
            item = str(linha[0]).strip()
        nbs = str(linha[2] or "").strip()
        if not nbs or not re.fullmatch(r"\d\d\.\d\d", item):
            continue
        assert nbs in tabela, f"NBS da correlação fora do Anexo B: {nbs} (item {item})"
        if nbs not in correlacao.setdefault(item, []):
            correlacao[item].append(nbs)

    def fonte(nome, versao, data, url, arquivo):
        return f" *  - {nome} v{versao}, de {'/'.join(reversed(data.split('-')))}\n *    {url}\n *    sha256 {sha(arquivo)}\n"

    txt = lambda v: json.dumps(v, ensure_ascii=False)
    so_digitos = lambda v: re.sub(r"\D", "", v)
    with open(saida, "w", encoding="utf-8") as f:
        f.write("/**\n * NBS (Nomenclatura Brasileira de Serviços) da NFS-e Nacional: tabela e correlação OFICIAIS. Não editar à mão: gerada por\n"
                " * scripts/fiscal/gerar-tabela-nbs.py a partir das planilhas do portal da NFS-e.\n *\n")
        f.write(fonte("Anexo B (NBS 2.0, a tabela que a regra E0316 confere)", *ANEXO_B, anexo_b))
        f.write(fonte("Anexo VIII (correlação item da LC 116 x NBS)", *ANEXO_VIII, anexo_viii))
        f.write(" *\n * O portal diz que não há regra de negócio baseada no Anexo VIII: ele só serve de sugestão, nunca de preenchimento.\n"
                " * Só no servidor (são 100 KB): a tela busca em GET /api/fiscal/nbs.\n */\n")
        f.write(f'export const VERSAO_NBS = {{ versao: "{ANEXO_B[0]}", data: "{ANEXO_B[1]}" }} as const;\n')
        f.write(f'export const VERSAO_CORRELACAO_NBS = {{ versao: "{ANEXO_VIII[0]}", data: "{ANEXO_VIII[1]}" }} as const;\n\n')
        f.write("/** Código (9 dígitos, como vai na nota) e descrição */\nexport const TABELA_NBS: readonly (readonly [codigo: string, descricao: string])[] = [\n")
        f.writelines(f"  [{txt(so_digitos(c))}, {txt(d)}],\n" for c, d in tabela.items())
        f.write("];\n\n/** Item da LC 116 (NN.NN) e os códigos NBS que a correlação oficial lista, na ordem dela */\n"
                "export const CORRELACAO_NBS: Readonly<Record<string, readonly string[]>> = {\n")
        f.writelines(f"  {txt(i)}: [{', '.join(txt(so_digitos(c)) for c in cs)}],\n" for i, cs in correlacao.items())
        f.write("};\n")
    print(len(tabela), "códigos;", len(correlacao), "itens;", sum(map(len, correlacao.values())), "pares")


if __name__ == "__main__":
    main(*sys.argv[1:])
