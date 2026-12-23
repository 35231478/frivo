"""
Prova dos relatórios: gera a planilha prova-marco-2027.xlsx (dados fictícios).

Os lançamentos são os da empresa de tests/unit/helpers/empresa-prova-mes.ts, digitados aqui à mão. Cada número das abas
de resultado é uma FÓRMULA sobre a aba Lançamentos: nada é copiado do Frivo. O teste
tests/unit/prova-mes-pg.test.ts lê os valores calculados e compara linha a linha com os relatórios.

Para gerar de novo (precisa do LibreOffice, que recalcula e grava os valores):
    python3 docs/financeiro/prova-mes/gerar_planilha.py
"""
import datetime as dt
import os
import shutil
import subprocess
import sys
import tempfile

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

AQUI = os.path.dirname(os.path.abspath(__file__))
SAIDA = os.path.join(AQUI, "prova-marco-2027.xlsx")
D = lambda s: dt.datetime.strptime(s, "%Y-%m-%d")
INICIO, FIM, HOJE = D("2027-03-01"), D("2027-03-31"), D("2027-03-20")
NEGRITO = Font(bold=True)
CINZA = PatternFill("solid", fgColor="EEEEEE")
MOEDA = '#,##0.00;-#,##0.00'

# ───────────────────────── os lançamentos (o que aconteceu) ─────────────────────────
# baixa: (data, principal, juros, multa, desconto) | estornada | perda | iss, ir (retidos pelo cliente)
L = [
    dict(cod="R1", tipo="Receita", desc="R1 com ISS e IR retidos", quem="Clínica Fictícia", cat="Manutenção", centro="Campo", conta="Banco Fictício", valor=9350, comp="2027-03-05", venc="2027-03-15", baixa=("2027-03-15", 9350, 0, 0, 0), iss=500, ir=150),
    dict(cod="R2", tipo="Receita", desc="R2 recebida com desconto", quem="Condomínio Fictício", cat="Instalação", centro="Campo", conta="Banco Fictício", valor=2000, comp="2027-03-03", venc="2027-03-10", baixa=("2027-03-10", 2000, 0, 0, 100)),
    dict(cod="R3", tipo="Receita", desc="R3 recebida com juros e multa", quem="Condomínio Fictício", cat="Manutenção", centro="Campo", conta="Banco Fictício", valor=1500, comp="2027-03-01", venc="2027-03-05", baixa=("2027-03-12", 1500, 15, 30, 0)),
    dict(cod="R4", tipo="Receita", desc="R4 dada como perda", quem="Condomínio Fictício", cat="Manutenção", centro="Campo", conta="Banco Fictício", valor=800, comp="2027-03-02", venc="2027-03-04", perda=True),
    dict(cod="R5", tipo="Receita", desc="R5 com a baixa estornada", quem="Condomínio Fictício", cat="Manutenção", centro="Campo", conta="Banco Fictício", valor=600, comp="2027-03-06", venc="2027-03-08", baixa=("2027-03-08", 600, 0, 0, 0), estornada=True),
    dict(cod="R6", tipo="Receita", desc="R6 recebida em parte", quem="Clínica Fictícia", cat="Instalação", centro="Campo", conta="Caixa da loja", valor=3000, comp="2027-03-10", venc="2027-03-15", baixa=("2027-03-16", 1200, 0, 0, 0)),
    dict(cod="R7", tipo="Receita", desc="R7 a vencer", quem="Condomínio Fictício", cat="Manutenção", centro="Campo", conta="Banco Fictício", valor=2500, comp="2027-03-20", venc="2027-03-30"),
    dict(cod="R8", tipo="Receita", desc="R8 vence hoje", quem="Condomínio Fictício", cat="Instalação", centro="Campo", conta="Banco Fictício", valor=700, comp="2027-03-18", venc="2027-03-20"),
    dict(cod="R9", tipo="Receita", desc="R9 de fevereiro, recebida em março", quem="Condomínio Fictício", cat="Manutenção", centro="Campo", conta="Banco Fictício", valor=1100, comp="2027-02-25", venc="2027-03-05", baixa=("2027-03-05", 1100, 0, 0, 0)),
    dict(cod="R10", tipo="Receita", desc="R10 de março, vence em abril", quem="Condomínio Fictício", cat="Instalação", centro="Campo", conta="Banco Fictício", valor=1800, comp="2027-03-19", venc="2027-04-10"),
    dict(cod="P1", tipo="Despesa", desc="P1 aluguel", quem="Fornecedor Fictício", cat="Aluguel", centro="Sede", conta="Banco Fictício", valor=3000, comp="2027-03-01", venc="2027-03-05", baixa=("2027-03-05", 3000, 0, 0, 0)),
    dict(cod="P2", tipo="Despesa", desc="P2 paga com juros e multa", quem="Fornecedor Fictício", cat="Escritório", centro="Sede", conta="Banco Fictício", valor=1000, comp="2027-03-01", venc="2027-03-10", baixa=("2027-03-15", 1000, 20, 20, 0)),
    dict(cod="P3", tipo="Despesa", desc="P3 paga antes, com desconto", quem="Fornecedor Fictício", cat="Material", centro="Campo", conta="Banco Fictício", valor=2000, comp="2027-03-04", venc="2027-03-20", baixa=("2027-03-12", 2000, 0, 0, 60)),
    dict(cod="P4", tipo="Despesa", desc="P4 paga em parte", quem="Fornecedor Fictício", cat="Material", centro="Campo", conta="Banco Fictício", valor=1500, comp="2027-03-08", venc="2027-03-18", baixa=("2027-03-18", 500, 0, 0, 0)),
    dict(cod="P5", tipo="Despesa", desc="P5 com o pagamento estornado", quem="Fornecedor Fictício", cat="Escritório", centro="Sede", conta="Banco Fictício", valor=400, comp="2027-03-10", venc="2027-03-11", baixa=("2027-03-11", 400, 0, 0, 0), estornada=True),
    dict(cod="P6a", tipo="Despesa", desc="P6a no cartão em fevereiro", quem="Fornecedor Fictício", cat="Material", centro="Campo", conta="Cartão Fictício", valor=300, comp="2027-02-20", venc="2027-02-20", baixa=("2027-02-20", 300, 0, 0, 0)),
    dict(cod="P6b", tipo="Despesa", desc="P6b no cartão em março", quem="Fornecedor Fictício", cat="Material", centro="Campo", conta="Cartão Fictício", valor=450, comp="2027-03-10", venc="2027-03-10", baixa=("2027-03-10", 450, 0, 0, 0)),
    dict(cod="P7", tipo="Despesa", desc="P7 a vencer", quem="Fornecedor Fictício", cat="Escritório", centro="Sede", conta="Banco Fictício", valor=900, comp="2027-03-15", venc="2027-03-25"),
    dict(cod="P8", tipo="Despesa", desc="P8 de fevereiro, paga em março", quem="Fornecedor Fictício", cat="Escritório", centro="Sede", conta="Banco Fictício", valor=700, comp="2027-02-20", venc="2027-03-03", baixa=("2027-03-03", 700, 0, 0, 0)),
    dict(cod="P9", tipo="Despesa", desc="P9 paga pelo Caixa", quem="Fornecedor Fictício", cat="Material", centro="Campo", conta="Caixa da loja", valor=150, comp="2027-03-14", venc="2027-03-14", baixa=("2027-03-14", 150, 0, 0, 0)),
    dict(cod="P10", tipo="Despesa", desc="P10 vence hoje", quem="Fornecedor Fictício", cat="Escritório", centro="Sede", conta="Banco Fictício", valor=250, comp="2027-03-20", venc="2027-03-20"),
]
TRANSF = [("2027-03-02", "Troco da loja", "Banco Fictício", "Caixa da loja", 2000), ("2027-03-05", "Pagamento da fatura mar/2027 do cartão", "Banco Fictício", "Cartão Fictício", 300)]
CONTAS = [("Banco Fictício", 20000), ("Caixa da loja", 1000), ("Cartão Fictício", 0)]
LINHA_DRE = {"Manutenção": "Receita bruta", "Instalação": "Receita bruta", "Material": "Custos", "Aluguel": "Despesas operacionais", "Escritório": "Despesas operacionais"}

wb = Workbook()

def aba(nome, titulos, larguras=None):
    ws = wb.create_sheet(nome)
    ws.append(titulos)
    for c in ws[1]:
        c.font = NEGRITO
        c.fill = CINZA
        c.alignment = Alignment(wrap_text=True, vertical="top")
    for i, w in enumerate(larguras or []):
        ws.column_dimensions[get_column_letter(i + 1)].width = w
    ws.freeze_panes = "A2"
    return ws

def moeda(ws, col_ini=2):
    for linha in ws.iter_rows(min_row=2, min_col=col_ini):
        for c in linha:
            if c.data_type in ("n", "f"):
                c.number_format = MOEDA

# ───────────────────────── Parâmetros ─────────────────────────
P = wb.active
P.title = "Parâmetros"
for i, (k, v) in enumerate([("Início do mês", INICIO), ("Fim do mês", FIM), ("Hoje", HOJE)], start=1):
    P.cell(i, 1, k).font = NEGRITO
    P.cell(i, 2, v).number_format = "DD/MM/YYYY"
P.column_dimensions["A"].width = 18
P.column_dimensions["B"].width = 14
INI, FI, HJ = "'Parâmetros'!$B$1", "'Parâmetros'!$B$2", "'Parâmetros'!$B$3"

# ───────────────────────── Lançamentos ─────────────────────────
COLS = ["Código", "Tipo", "Descrição", "Cliente ou fornecedor", "Categoria", "Linha da DRE", "Centro de custo", "Conta financeira",
        "Valor da conta", "Competência", "Vencimento", "Data da baixa", "Parcela baixada", "Juros", "Multa", "Desconto", "Estornada",
        "Perda", "ISS retido", "IR retido",
        # calculadas
        "Sinal", "Dinheiro da baixa", "Caixa de março", "Valor na competência", "Competência de março", "Em aberto hoje", "Situação hoje",
        "Valor da perda", "Vence em março", "Previsto no fluxo de março", "Valor da conta hoje", "Encargos de março"]
C = {n: get_column_letter(i + 1) for i, n in enumerate(COLS)}
LA = aba("Lançamentos", COLS, [7, 9, 34, 20, 12, 20, 10, 15] + [12] * 24)
N = len(L)
FAIXA = lambda col: f"'Lançamentos'!${C[col]}$2:${C[col]}${N + 1}"
for r, x in enumerate(L, start=2):
    b = x.get("baixa")
    LA.append([x["cod"], x["tipo"], x["desc"], x["quem"], x["cat"], LINHA_DRE[x["cat"]], x["centro"], x["conta"], x["valor"], D(x["comp"]), D(x["venc"]),
               D(b[0]) if b else None, b[1] if b else 0, b[2] if b else 0, b[3] if b else 0, b[4] if b else 0,
               "Sim" if x.get("estornada") else "Não", "Sim" if x.get("perda") else "Não", x.get("iss", 0), x.get("ir", 0)])
    c = lambda n: f"{C[n]}{r}"
    f = {
        "Sinal": f'=IF({c("Tipo")}="Receita",1,-1)',
        # O dinheiro que entrou ou saiu: a parcela + juros + multa - desconto; estornada não deixa nada
        "Dinheiro da baixa": f'=IF({c("Estornada")}="Sim",0,{c("Parcela baixada")}+{c("Juros")}+{c("Multa")}-{c("Desconto")})',
        "Caixa de março": f'=IF(AND({c("Data da baixa")}>={INI},{c("Data da baixa")}<={FI}),{c("Sinal")}*{c("Dinheiro da baixa")},0)',
        # A conta entra pelo valor dela, na data dela; juros, multa e desconto são linhas à parte, na data da baixa
        "Valor na competência": f'={c("Sinal")}*{c("Valor da conta")}',
        "Encargos de março": f'=IF(AND({c("Estornada")}="Não",{c("Data da baixa")}>={INI},{c("Data da baixa")}<={FI}),{c("Sinal")}*({c("Juros")}+{c("Multa")}-{c("Desconto")}),0)',
        # A despesa paga passa a valer o que saiu (com juros, multa e desconto); a receita continua com o valor dela
        "Valor da conta hoje": f'={c("Valor da conta")}+IF(AND({c("Tipo")}="Despesa",{c("Estornada")}="Não"),{c("Juros")}+{c("Multa")}-{c("Desconto")},0)',
        "Competência de março": f'=IF(AND({c("Competência")}>={INI},{c("Competência")}<={FI}),{c("Valor na competência")},0)',
        "Em aberto hoje": f'=IF({c("Perda")}="Sim",0,{c("Valor da conta")}-IF({c("Estornada")}="Sim",0,{c("Parcela baixada")}))',
        "Situação hoje": f'=IF({c("Perda")}="Sim","Perda",IF({c("Em aberto hoje")}=0,"Baixada",IF({c("Vencimento")}<{HJ},"Vencida",IF({c("Vencimento")}={HJ},"Vence hoje","A vencer"))))',
        "Valor da perda": f'=IF({c("Perda")}="Sim",{c("Valor da conta")}-{c("Parcela baixada")},0)',
        "Vence em março": f'=IF(AND({c("Vencimento")}>={INI},{c("Vencimento")}<={FI}),1,0)',
        # O previsto do mês: a conta pelo valor dela (a despesa já com os encargos do pagamento); a perda não entra
        "Previsto no fluxo de março": f'=IF(AND({c("Vence em março")}=1,{c("Perda")}<>"Sim"),{c("Valor da conta hoje")},0)',
    }
    for n, form in f.items():
        LA[c(n)] = form
    for n in ("Competência", "Vencimento", "Data da baixa"):
        LA[c(n)].number_format = "DD/MM/YYYY"
for linha in LA.iter_rows(min_row=2):
    for cel in linha:
        if cel.column_letter in [C[n] for n in ("Valor da conta", "Parcela baixada", "Juros", "Multa", "Desconto", "ISS retido", "IR retido", "Dinheiro da baixa", "Caixa de março", "Valor na competência", "Competência de março", "Em aberto hoje", "Valor da perda", "Previsto no fluxo de março", "Valor da conta hoje", "Encargos de março")]:
            cel.number_format = MOEDA
SOMA = lambda col, *crit: f"SUMIFS({FAIXA(col)}," + ",".join(f'{FAIXA(k)},{v}' for k, v in zip(crit[::2], crit[1::2])) + ")" if crit else f"SUM({FAIXA(col)})"
Q = lambda s: f'"{s}"'

# ───────────────────────── Transferências ─────────────────────────
TR = aba("Transferências", ["Data", "Descrição", "De", "Para", "Valor"], [12, 40, 16, 16, 12])
for t in TRANSF:
    TR.append([D(t[0]), t[1], t[2], t[3], t[4]])
    TR.cell(TR.max_row, 1).number_format = "DD/MM/YYYY"
moeda(TR, 5)
NT = len(TRANSF)
TF = lambda col: f"'Transferências'!${col}$2:${col}${NT + 1}"

# ───────────────────────── Contas (saldo) ─────────────────────────
CT = aba("Contas", ["Conta", "Saldo no fim de fevereiro", "Saldo inicial em 01/03", "Entradas", "Saídas", "Transferências recebidas", "Transferências enviadas", "Saldo hoje (20/03)"], [18, 16, 16, 14, 14, 16, 16, 16])
for i, (nome, ini) in enumerate(CONTAS, start=2):
    q = Q(nome)
    CT.append([
        nome,
        f'=-SUMIFS({FAIXA("Dinheiro da baixa")},{FAIXA("Conta financeira")},{q},{FAIXA("Tipo")},"Despesa",{FAIXA("Data da baixa")},"<"&{INI})+SUMIFS({FAIXA("Dinheiro da baixa")},{FAIXA("Conta financeira")},{q},{FAIXA("Tipo")},"Receita",{FAIXA("Data da baixa")},"<"&{INI})',
        ini,
        f'=SUMIFS({FAIXA("Caixa de março")},{FAIXA("Conta financeira")},{q},{FAIXA("Tipo")},"Receita",{FAIXA("Data da baixa")},"<="&{HJ})',
        f'=SUMIFS({FAIXA("Caixa de março")},{FAIXA("Conta financeira")},{q},{FAIXA("Tipo")},"Despesa",{FAIXA("Data da baixa")},"<="&{HJ})',
        f'=SUMIFS({TF("E")},{TF("D")},{q})',
        f'=-SUMIFS({TF("E")},{TF("C")},{q})',
        f"=SUM(B{i}:G{i})",
    ])
CT.append(["Total"] + [f"=SUM({get_column_letter(k)}2:{get_column_letter(k)}{len(CONTAS) + 1})" for k in range(2, 9)])
CT[f"A{CT.max_row}"].font = NEGRITO
moeda(CT)

# ───────────────────────── Caixa: as baixas de março, linha a linha ─────────────────────────
CX = aba("Caixa", ["Código", "Descrição", "Conta financeira", "Data da baixa", "Valor no caixa de março"], [7, 34, 16, 12, 16])
for r in range(2, N + 2):
    CX.append([f"='Lançamentos'!A{r}", f"='Lançamentos'!C{r}", f"='Lançamentos'!H{r}", f"='Lançamentos'!{C['Data da baixa']}{r}", f"='Lançamentos'!{C['Caixa de março']}{r}"])
    CX.cell(CX.max_row, 4).number_format = "DD/MM/YYYY"
CX.append(["Total", "", "", "", f"=SUM(E2:E{N + 1})"])
moeda(CX, 5)

# ───────────────────────── Competência: o mês, linha a linha ─────────────────────────
CP = aba("Competência", ["Código", "Descrição", "Competência", "Valor na competência de março"], [7, 34, 12, 18])
for r in range(2, N + 2):
    CP.append([f"='Lançamentos'!A{r}", f"='Lançamentos'!C{r}", f"='Lançamentos'!{C['Competência']}{r}", f"='Lançamentos'!{C['Competência de março']}{r}"])
    CP.cell(CP.max_row, 3).number_format = "DD/MM/YYYY"
# Os encargos de cada baixa de março, um a um, na data da baixa: o que se ganha soma, o que se perde subtrai
ENCARGO = {("Receita", "Juros"): ("Juros recebidos", 1), ("Receita", "Multa"): ("Multas recebidas", 1), ("Receita", "Desconto"): ("Descontos financeiros concedidos", -1),
           ("Despesa", "Juros"): ("Juros pagos", -1), ("Despesa", "Multa"): ("Multas pagas", -1), ("Despesa", "Desconto"): ("Descontos financeiros obtidos", 1)}
for r, x in enumerate(L, start=2):
    for k, campo in enumerate(("Juros", "Multa", "Desconto"), start=2):
        if x.get("baixa") and x["baixa"][k]:
            rotulo, sinal = ENCARGO[(x["tipo"], campo)]
            lr = lambda n: f"'Lançamentos'!{C[n]}{r}"
            CP.append([f'{x["cod"]} {rotulo}', f'{rotulo}: {x["desc"]}', f"={lr('Data da baixa')}",
                       f'=IF(AND({lr("Estornada")}="Não",{lr("Data da baixa")}>={INI},{lr("Data da baixa")}<={FI}),{sinal}*{lr(campo)},0)'])
            CP.cell(CP.max_row, 3).number_format = "DD/MM/YYYY"
UC = CP.max_row
CP.append(["Receitas", "", "", f'=SUMIF(D2:D{UC},">0")'])
CP.append(["Despesas", "", "", f'=SUMIF(D2:D{UC},"<0")'])
CP.append(["Total", "", "", f"=SUM(D2:D{UC})"])
moeda(CP, 4)

# ───────────────────────── DRE: competência e caixa ─────────────────────────
DR = aba("DRE", ["Linha", "Competência", "Caixa"], [44, 16, 16])
comp = lambda cat: f'SUMIFS({FAIXA("Competência de março")},{FAIXA("Categoria")},{Q(cat)})'
caixa = lambda cat: f'SUMIFS({FAIXA("Caixa de março")},{FAIXA("Categoria")},{Q(cat)})'
ret = lambda col: f'SUMIFS({FAIXA(col)},{FAIXA("Competência")},">="&{INI},{FAIXA("Competência")},"<="&{FI})'
retcat = lambda cat: f'SUMIFS({FAIXA("ISS retido")},{FAIXA("Categoria")},{Q(cat)},{FAIXA("Competência")},">="&{INI},{FAIXA("Competência")},"<="&{FI})+SUMIFS({FAIXA("IR retido")},{FAIXA("Categoria")},{Q(cat)},{FAIXA("Competência")},">="&{INI},{FAIXA("Competência")},"<="&{FI})'
perda = f'SUMIFS({FAIXA("Valor da perda")},{FAIXA("Perda")},"Sim")'  # dadas como perda hoje, em março
enc = lambda tipo, campo: f'SUMIFS({FAIXA(campo)},{FAIXA("Tipo")},{Q(tipo)},{FAIXA("Estornada")},"Não",{FAIXA("Data da baixa")},">="&{INI},{FAIXA("Data da baixa")},"<="&{FI})'
linhas = [
    ("01 (+) Receita bruta", "=B3", "=C3"),
    ("01.1 Receitas de serviços", "=B4+B5", "=C4+C5"),
    ("Instalação", f"={comp('Instalação')}+{retcat('Instalação')}", f"={caixa('Instalação')}"),
    ("Manutenção", f"={comp('Manutenção')}+{retcat('Manutenção')}", f"={caixa('Manutenção')}"),
    ("02 (−) Deduções da receita bruta", "=B7", "=C7"),
    ("02.1 Retenções na fonte (pelo cliente)", "=B8+B9", "=C8+C9"),
    ("IR", f"=-{ret('IR retido')}", 0),
    ("ISS retido", f"=-{ret('ISS retido')}", 0),
    ("02T (=) Receita líquida", "=B2+B6", "=C2+C6"),
    ("03 (−) Custos dos serviços e das vendas", "=B12", "=C12"),
    ("03.1 Custos dos serviços", "=B13", "=C13"),
    ("Material", f"={comp('Material')}", f"={caixa('Material')}"),
    ("03T (=) Lucro bruto", "=B10+B11", "=C10+C11"),
    ("04 (−) Despesas operacionais", "=B16+B19", "=C16+C19"),
    ("04.1 Despesas administrativas", "=B17+B18", "=C17+C18"),
    ("Aluguel", f"={comp('Aluguel')}", f"={caixa('Aluguel')}"),
    ("Escritório", f"={comp('Escritório')}", f"={caixa('Escritório')}"),
    # D-13: a perda entra só na competência, no mês em que foi dada; a Visão de caixa não muda (perda não é dinheiro)
    ("04.2 Perdas com contas a receber", "=B20", "=C20"),
    ("Contas dadas como perda", f"=-{perda}", 0),
    ("04T (=) Resultado operacional", "=B14+B15", "=C14+C15"),
    # Os encargos das baixas do mês, só na competência: na Visão de caixa eles ficam na categoria da própria conta
    ("05 (+) Receitas financeiras", "=B23", "=C23"),
    ("05.1 Juros, multas e descontos recebidos", "=B24+B25+B26", "=C24+C25+C26"),
    ("Descontos financeiros obtidos", f"={enc('Despesa', 'Desconto')}", 0),
    ("Juros recebidos", f"={enc('Receita', 'Juros')}", 0),
    ("Multas recebidas", f"={enc('Receita', 'Multa')}", 0),
    ("06 (−) Despesas financeiras", "=B28", "=C28"),
    ("06.1 Juros, multas, descontos e tarifas", "=B29+B30+B31", "=C29+C30+C31"),
    ("Descontos financeiros concedidos", f"=-{enc('Receita', 'Desconto')}", 0),
    ("Juros pagos", f"=-{enc('Despesa', 'Juros')}", 0),
    ("Multas pagas", f"=-{enc('Despesa', 'Multa')}", 0),
    ("07 (+) Outras receitas", 0, 0),
    ("08 (−) Outras despesas", 0, 0),
    ("08T (=) Resultado líquido", "=B21+B22+B27+B32+B33", "=C21+C22+C27+C32+C33"),
]
for l in linhas:
    DR.append(list(l))
    if l[0][:2].isdigit():
        DR.cell(DR.max_row, 1).font = NEGRITO
moeda(DR)

# ───────────────────────── DRE por centro (resumo) ─────────────────────────
DC = aba("DRE por centro", ["Centro de custo", "Receita líquida", "Custos", "Lucro bruto", "Despesas operacionais", "Receitas e despesas financeiras", "Resultado líquido"], [16, 16, 14, 14, 20, 20, 16])
for i, centro in enumerate(["Campo", "Sede"], start=2):
    q = Q(centro)
    rec = f'SUMIFS({FAIXA("Competência de março")},{FAIXA("Centro de custo")},{q},{FAIXA("Linha da DRE")},"Receita bruta")'
    cus = f'SUMIFS({FAIXA("Competência de março")},{FAIXA("Centro de custo")},{q},{FAIXA("Linha da DRE")},"Custos")'
    des = f'SUMIFS({FAIXA("Competência de março")},{FAIXA("Centro de custo")},{q},{FAIXA("Linha da DRE")},"Despesas operacionais")-SUMIFS({FAIXA("Valor da perda")},{FAIXA("Centro de custo")},{q})'
    DC.append([centro, f"={rec}", f"={cus}", f"=B{i}+C{i}", f"={des}",
               f'=SUMIFS({FAIXA("Encargos de março")},{FAIXA("Centro de custo")},{q})', f"=D{i}+E{i}+F{i}"])
DC.append(["Total"] + [f"=SUM({k}2:{k}3)" for k in "BCDEFG"])
moeda(DC)

# ───────────────────────── Fluxo de caixa diário ─────────────────────────
FD = aba("Fluxo diário", ["Data", "Dia", "Recebimentos", "Pagamentos", "Transferências (entrada)", "Transferências (saída)", "Saldo final"], [12, 12, 14, 14, 16, 16, 14])
FD.append(["Saldo do mês anterior", None, None, None, None, None, "=Contas!B5"])
for k in range(31):
    d = INICIO + dt.timedelta(days=k)
    r = FD.max_row + 1
    rec = f'SUMIFS({FAIXA("Dinheiro da baixa")},{FAIXA("Tipo")},"Receita",{FAIXA("Data da baixa")},B{r})+IF(B{r}>={HJ},SUMIFS({FAIXA("Em aberto hoje")},{FAIXA("Tipo")},"Receita",{FAIXA("Vencimento")},B{r}),0)'
    pag = f'-SUMIFS({FAIXA("Dinheiro da baixa")},{FAIXA("Tipo")},"Despesa",{FAIXA("Data da baixa")},B{r})-IF(B{r}>={HJ},SUMIFS({FAIXA("Em aberto hoje")},{FAIXA("Tipo")},"Despesa",{FAIXA("Vencimento")},B{r}),0)'
    # O saldo inicial das contas entra no dia 1º, sem ser recebimento
    inicial = "+Contas!C5" if k == 0 else ""
    FD.append([d.strftime("%d/%m/%Y"), d, f"={rec}", f"={pag}", f'=SUMIFS({TF("E")},{TF("A")},B{r})', f'=-SUMIFS({TF("E")},{TF("A")},B{r})', f"=G{r - 1}{inicial}+C{r}+D{r}+E{r}+F{r}"])
    FD.cell(r, 2).number_format = "DD/MM/YYYY"
FD.append(["Total", None, "=SUM(C3:C33)", "=SUM(D3:D33)", "=SUM(E3:E33)", "=SUM(F3:F33)", "=G33"])
moeda(FD, 3)

# ───────────────────────── Fluxo de caixa mensal (março) ─────────────────────────
FM = aba("Fluxo mensal", ["Linha", "Previsto", "Realizado"], [30, 14, 14])
prev = lambda *crit: SOMA("Previsto no fluxo de março", "Tipo", *crit)
real = lambda tipo, *crit: f'SUMIFS({FAIXA("Caixa de março")},{FAIXA("Tipo")},{Q(tipo)}' + "".join(f",{FAIXA(k)},{v}" for k, v in zip(crit[::2], crit[1::2])) + ")"
FM.append(["Saldo do mês anterior", "=Contas!B5", "=Contas!B5"])
FM.append(["Total de recebimentos", f'=SUMIFS({FAIXA("Previsto no fluxo de março")},{FAIXA("Tipo")},"Receita")', f'={real("Receita")}'])
for cat in ["Instalação", "Manutenção"]:
    FM.append([cat, f'=SUMIFS({FAIXA("Previsto no fluxo de março")},{FAIXA("Tipo")},"Receita",{FAIXA("Categoria")},{Q(cat)})', f'={real("Receita", "Categoria", Q(cat))}'])
FM.append(["Saldo inicial", "=Contas!C5", "=Contas!C5"])
FM.append(["Total de pagamentos", f'=-SUMIFS({FAIXA("Previsto no fluxo de março")},{FAIXA("Tipo")},"Despesa")', f'={real("Despesa")}'])
for cat in ["Material", "Aluguel", "Escritório"]:
    FM.append([cat, f'=-SUMIFS({FAIXA("Previsto no fluxo de março")},{FAIXA("Tipo")},"Despesa",{FAIXA("Categoria")},{Q(cat)})', f'={real("Despesa", "Categoria", Q(cat))}'])
FM.append(["Transferências de entrada", f'=SUM({TF("E")})', f'=SUM({TF("E")})'])
FM.append(["Transferências de saída", f'=-SUM({TF("E")})', f'=-SUM({TF("E")})'])
FM.append(["Saldo final do mês", "=B2+B3+B6+B7+B11+B12", "=C2+C3+C6+C7+C11+C12"])
moeda(FM)

# ───────────────────────── Contas por vencimento (relação de contas) ─────────────────────────
VE = aba("Por vencimento", ["Código", "Descrição", "Vence em março", "Valor em aberto", "Valor a vencer", "Valor vencendo hoje", "Valor vencido", "Valor baixado (líquido)", "Valor da perda"], [7, 34, 10, 14, 14, 14, 14, 16, 14])
for r in range(2, N + 2):
    lr = lambda n: f"'Lançamentos'!{C[n]}{r}"
    v, s, sit = lr("Vence em março"), lr("Sinal"), lr("Situação hoje")
    VE.append([f"='Lançamentos'!A{r}", f"='Lançamentos'!C{r}", f"={v}",
               f"={v}*{s}*{lr('Em aberto hoje')}",
               f'=IF({sit}="A vencer",{v}*{s}*{lr("Em aberto hoje")},0)',
               f'=IF({sit}="Vence hoje",{v}*{s}*{lr("Em aberto hoje")},0)',
               f'=IF({sit}="Vencida",{v}*{s}*{lr("Em aberto hoje")},0)',
               f"={v}*{s}*{lr('Dinheiro da baixa')}",
               f"={v}*{lr('Valor da perda')}"])
VE.append(["Total geral", "", f"=SUM(C2:C{N + 1})"] + [f"=SUM({k}2:{k}{N + 1})" for k in "DEFGHI"])
moeda(VE, 4)

# ───────────────────────── Cards, baixas, posição e inadimplentes ─────────────────────────
TO = aba("Cards e totais", ["Onde", "Item", "Valor"], [30, 22, 14])
vm = lambda tipo, *extra: f'{FAIXA("Tipo")},{Q(tipo)},{FAIXA("Vence em março")},1' + "".join(f",{FAIXA(k)},{v}" for k, v in zip(extra[::2], extra[1::2]))
caixa_tipo = lambda tipo: f'{FAIXA("Tipo")},{Q(tipo)},{FAIXA("Data da baixa")},">="&{INI},{FAIXA("Data da baixa")},"<="&{FI},{FAIXA("Estornada")},"Não"'
itens = [
    ("Contas a receber de março", "Vencidos", f'=SUMIFS({FAIXA("Em aberto hoje")},{vm("Receita", "Situação hoje", Q("Vencida"))})'),
    ("Contas a receber de março", "Vencem hoje", f'=SUMIFS({FAIXA("Em aberto hoje")},{vm("Receita", "Situação hoje", Q("Vence hoje"))})'),
    ("Contas a receber de março", "A vencer", f'=SUMIFS({FAIXA("Em aberto hoje")},{vm("Receita", "Situação hoje", Q("A vencer"))})'),
    # O card Recebidos soma a parcela (sem juros nem desconto), para os cards somarem o Total (Conta Azul)
    ("Contas a receber de março", "Recebidos", f'=SUMIFS({FAIXA("Parcela baixada")},{vm("Receita", "Estornada", Q("Não"))})'),
    ("Contas a receber de março", "Perda", f'=SUMIFS({FAIXA("Valor da perda")},{vm("Receita")})'),
    ("Contas a receber de março", "Total do período", f'=SUMIFS({FAIXA("Valor da conta")},{vm("Receita")})'),
    ("Contas a pagar de março", "Vencidos", f'=SUMIFS({FAIXA("Em aberto hoje")},{vm("Despesa", "Situação hoje", Q("Vencida"))})'),
    ("Contas a pagar de março", "Vencem hoje", f'=SUMIFS({FAIXA("Em aberto hoje")},{vm("Despesa", "Situação hoje", Q("Vence hoje"))})'),
    ("Contas a pagar de março", "A vencer", f'=SUMIFS({FAIXA("Em aberto hoje")},{vm("Despesa", "Situação hoje", Q("A vencer"))})'),
    # A despesa paga já vale o que saiu: o card Pagos é o dinheiro
    ("Contas a pagar de março", "Pagos", f'=SUMIFS({FAIXA("Dinheiro da baixa")},{vm("Despesa")})'),
    ("Contas a pagar de março", "Total do período", f'=SUMIFS({FAIXA("Valor da conta hoje")},{vm("Despesa")})'),
    ("Recebimentos de março", "Valor da parcela", f'=SUMIFS({FAIXA("Parcela baixada")},{caixa_tipo("Receita")})'),
    ("Recebimentos de março", "Juros", f'=SUMIFS({FAIXA("Juros")},{caixa_tipo("Receita")})'),
    ("Recebimentos de março", "Multa", f'=SUMIFS({FAIXA("Multa")},{caixa_tipo("Receita")})'),
    ("Recebimentos de março", "Desconto", f'=SUMIFS({FAIXA("Desconto")},{caixa_tipo("Receita")})'),
    ("Recebimentos de março", "Recebido", f'=SUMIFS({FAIXA("Dinheiro da baixa")},{caixa_tipo("Receita")})'),
    ("Pagamentos de março", "Valor da parcela", f'=SUMIFS({FAIXA("Parcela baixada")},{caixa_tipo("Despesa")})'),
    ("Pagamentos de março", "Juros", f'=SUMIFS({FAIXA("Juros")},{caixa_tipo("Despesa")})'),
    ("Pagamentos de março", "Multa", f'=SUMIFS({FAIXA("Multa")},{caixa_tipo("Despesa")})'),
    ("Pagamentos de março", "Desconto", f'=SUMIFS({FAIXA("Desconto")},{caixa_tipo("Despesa")})'),
    ("Pagamentos de março", "Pago", f'=SUMIFS({FAIXA("Dinheiro da baixa")},{caixa_tipo("Despesa")})'),
    ("Retenções de março", "ISS retido", f'={ret("ISS retido")}'),
    ("Retenções de março", "IR retido", f'={ret("IR retido")}'),
    ("Inadimplentes hoje", "Total vencido a receber", f'=SUMIFS({FAIXA("Em aberto hoje")},{FAIXA("Tipo")},"Receita",{FAIXA("Situação hoje")},"Vencida")'),
]
for cliente in ["Condomínio Fictício", "Clínica Fictícia"]:
    q = Q(cliente)
    itens += [
        (f"Posição de março: {cliente}", "Vencido", f'=SUMIFS({FAIXA("Em aberto hoje")},{vm("Receita", "Cliente ou fornecedor", q, "Situação hoje", Q("Vencida"))})'),
        (f"Posição de março: {cliente}", "A vencer", f'=SUMIFS({FAIXA("Em aberto hoje")},{vm("Receita", "Cliente ou fornecedor", q)})-C{len(itens) + 2}'),
        (f"Posição de março: {cliente}", "Em aberto", f'=SUMIFS({FAIXA("Em aberto hoje")},{vm("Receita", "Cliente ou fornecedor", q)})'),
        (f"Posição de março: {cliente}", "Recebido", f'=SUMIFS({FAIXA("Dinheiro da baixa")},{vm("Receita", "Cliente ou fornecedor", q)})'),
        (f"Posição de março: {cliente}", "Perda", f'=SUMIFS({FAIXA("Valor da perda")},{vm("Receita", "Cliente ou fornecedor", q)})'),
    ]
for it in itens:
    TO.append(list(it))
moeda(TO, 3)

# ───────────────────────── Ponte: competência × caixa ─────────────────────────
PO = aba("Ponte", ["Código", "Descrição", "Competência de março", "Perda dada em março", "Encargos de março", "Caixa de março", "Diferença (caixa − competência)", "Por quê"], [7, 34, 16, 16, 14, 14, 18, 60])
MOTIVO = {
    "R1": "O caixa recebe o líquido; a retenção sai da receita bruta nas deduções (resultado igual).",
    "R2": "O desconto entra nos dois: despesa financeira na competência, dinheiro a menos no caixa.",
    "R3": "Juros e multa entram nos dois: receita financeira na competência, dinheiro a mais no caixa.",
    "R4": "Receita e perda no mesmo mês: na competência, uma anula a outra; no caixa não houve dinheiro.",
    "R5": "Estornada: ainda não entrou.",
    "R6": "Entrou só uma parte.",
    "R7": "Ainda não venceu.",
    "R8": "Vence hoje e não foi recebida.",
    "R9": "Competência de fevereiro, dinheiro em março.",
    "R10": "Competência de março, vence em abril.",
    "P1": "Paga no mês da competência.",
    "P2": "Juros e multa entram nos dois: despesa financeira na competência, dinheiro a mais no caixa.",
    "P3": "O desconto entra nos dois: receita financeira na competência, dinheiro a menos no caixa.",
    "P4": "Saiu só uma parte.",
    "P5": "Estornado: ainda não saiu.",
    "P6a": "Compra de fevereiro: fora de março nos dois.",
    "P6b": "Compra no cartão: sai da conta do cartão no dia da compra; pagar a fatura é transferência.",
    "P7": "Ainda não venceu.",
    "P8": "Competência de fevereiro, dinheiro em março.",
    "P9": "Paga no mês da competência, pelo Caixa.",
    "P10": "Vence hoje e não foi paga.",
}
for r in range(2, N + 2):
    i = PO.max_row + 1
    PO.append([f"='Lançamentos'!A{r}", f"='Lançamentos'!C{r}",
               f"='Lançamentos'!{C['Competência de março']}{r}",
               f"=-'Lançamentos'!{C['Valor da perda']}{r}",
               f"='Lançamentos'!{C['Encargos de março']}{r}",
               f"='Lançamentos'!{C['Caixa de março']}{r}",
               f"=F{i}-(C{i}+D{i}+E{i})", MOTIVO[L[r - 2]["cod"]]])
PO.append(["Total", ""] + [f"=SUM({k}2:{k}{N + 1})" for k in "CDEFG"] + [""])
PO.append(["Confere", "Resultado da DRE por competência", "=DRE!B34", "", "", "", "", ""])
PO.append(["Confere", "Mais a diferença das linhas", f"=G{N + 2}", "", "", "", "", ""])
PO.append(["Confere", "Dá o resultado da Visão de caixa", f"=C{N + 3}+C{N + 4}", "", "", "=DRE!C34", f"=F{N + 5}-C{N + 5}", "Tem de ser zero."])
moeda(PO, 3)

# ───────────────────────── Regras ─────────────────────────
RG = aba("Regras", ["Regra usada na conta", "Onde está decidida"], [110, 40])
for r in [
    ("Caixa: o dinheiro no dia da baixa, na conta em que entrou ou saiu. Juros e multa somam, desconto subtrai.", "Fluxo de caixa realizado e Visão de caixa"),
    ("Baixa estornada não conta em lugar nenhum do caixa: a conta volta a ficar em aberto.", "Estorno"),
    ("Cartão: a compra sai da conta do cartão no dia da compra; pagar a fatura é transferência do banco para o cartão.", "Fatura do cartão"),
    ("Transferência mexe no saldo de cada conta, mas não é receita nem despesa.", "Fluxo de caixa e DRE"),
    ("Competência: a conta pelo valor dela, na data de competência. Juros, multa e desconto entram à parte, na data da baixa, em Receitas ou Despesas financeiras.", "Encargos da baixa (22/12)"),
    ("Visão de caixa: juros, multa e desconto ficam na categoria da própria conta, porque ela mostra o dinheiro de cada baixa.", "Visão de caixa"),
    ("Retenção na fonte: a receita bruta é o valor da nota; o ISS e o IR retidos saem em Deduções. Só na competência.", "Retenções (17/12)"),
    ("Perda: a receita fica onde estava e a perda entra como despesa operacional no mês em que a conta foi dada como perda. O caixa não muda.", "D-13"),
    ("Contas por vencimento: a conta entra pelo vencimento; a despesa aparece negativa; baixado é o dinheiro, perda é o que ficou perdido.", "Relação de contas"),
    ("Fluxo diário: até hoje, o que entrou e saiu; de hoje em diante, o que vence e está em aberto. O que já venceu e não foi pago não entra.", "Fluxo de caixa diário"),
    ("Fluxo mensal, previsto: cada conta do mês pelo valor dela (a despesa paga já com os encargos); a perda não entra.", "Fluxo de caixa mensal"),
    ("Cards das listas: Vencidos + Vencem hoje + A vencer + Recebidos (ou Pagos) + Perda somam o Total do período.", "Conta Azul"),
]:
    RG.append(list(r))
    RG.cell(RG.max_row, 1).alignment = Alignment(wrap_text=True)

# Salva e recalcula no LibreOffice (grava os valores calculados no arquivo)
with tempfile.TemporaryDirectory() as tmp:
    bruto = os.path.join(tmp, "prova-marco-2027.xlsx")
    wb.save(bruto)
    soffice = shutil.which("soffice") or shutil.which("libreoffice")
    if not soffice:
        sys.exit("Precisa do LibreOffice (soffice) para recalcular a planilha.")
    saida = os.path.join(tmp, "saida")
    subprocess.run([soffice, "--headless", "--calc", "--convert-to", "xlsx:Calc MS Excel 2007 XML", "--outdir", saida, bruto], check=True, capture_output=True)
    shutil.copy(os.path.join(saida, "prova-marco-2027.xlsx"), SAIDA)
print("ok:", SAIDA)
