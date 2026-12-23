# Anotados do dia de escritório do Pacote F: correções

Os cinco anotados de `pacote-f-juncao.md` (PR #1439) que ficaram para um PR próprio. Prints antes/depois em 1440 e 390
na pasta `prints/` (`anotados-f-*`), tirados no banco local de demonstração (Climafrio).

| Anotado | Antes | Depois | Teste |
|---|---|---|---|
| N2. NFS-e e o código IBGE do cliente | Ignorava o código gravado no cliente e buscava de novo pelo CEP; sem a busca, pendência "Não achamos o código IBGE" | Ordem: código gravado no cliente (se for da mesma UF), cidade do emitente, lista oficial do IBGE (no próprio sistema), busca pelo CEP só para nome fora da lista | `anotados-pacote-f`, `nfse-emissao-pg` |
| O9. Gerar contrato pela licitação | Abria o contrato só com o cliente | Leva cliente, vigência da ata, descrição (número, objeto e ata) e os itens da planilha com o preço final; quantidades por mês quando dividem pelos meses da ata. Ao salvar, a licitação fica ligada ao contrato | `anotados-pacote-f`, `licitacoes-ficha-ui` |
| O10. Vencimento da fatura do contrato | Contrato sem dia próprio e sem dias vencia no 1º dia da competência (01/01/2027) | Regra: dias do contrato; sem dias, o dia do contrato ou o do cliente, como sempre; faturamento no dia 1 (o de fábrica) e sem dias, 30 dias depois. O contrato novo já abre com 30 no campo | `anotados-pacote-f`, `contrato-previsao-regras`, `contrato-recorrente-pr3a-regras`, `*-pg` |
| O11. Encerrar como Ganha | Sugeria o valor da planilha (81.806,40) | Pela lista de Licitações, sugere o nosso menor lance (75.000,00). Pela aba Disputa da ficha, o #1429 já faz o mesmo | `anotados-pacote-f` |
| O3. Técnico sem ficha | Perfil Técnico sem ficha de técnico entrava na Agenda do escritório | Entra no app e o Meu dia mostra "não está ligado a um técnico ativo", com o porquê na ⓘ. O guia do primeiro acesso, que cobria o aviso, só abre com a ficha ligada. Perfil só de consulta segue no escritório | `anotados-pacote-f`, `tela-inicial` |

## O que não muda

- Contratos com dias informados ou com dia de faturamento diferente de 1 vencem no mesmo dia de antes.
  As previsões já gravadas não mudam; só as geradas daqui em diante (ou ao editar o contrato) seguem a regra.
- Nenhum SQL. Nenhum dado gravado muda.
- O preço do contrato vem do preço final da planilha (o repartido do lance); sem repartir, o preço da proposta, com
  aviso na tela para conferir.

## Conferido na tela

Licitação PE 45/2027 com ata de 04/01/2027 a 03/01/2028, 1.440 unidades a 52,08: o contrato abre com 12 meses e 120
por mês, total de 6.249,60. Salvo, a licitação fica ligada a ele e as parcelas vencem em 31/01, 03/03 e 31/03/2027.
Sem as datas da ata, a vigência fica em branco e as quantidades vão totais, com o aviso para ajustar.
