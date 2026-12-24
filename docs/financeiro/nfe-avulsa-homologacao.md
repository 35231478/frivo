# NF-e de compra e de remessa avulsas: como testar

Diferença 435 do Conta Azul (Notas fiscais de produto › Nova › Compra e Remessa). **Apagada para as empresas** e só no
ambiente de teste do PlugNotas (sandbox): a nota sai sem valor fiscal.

## Como ligar para uma empresa

1. Aplicar `prisma/sql/2027-07-14_nfe_avulsa.sql` no banco (antes do merge; sozinho, não muda nada na tela).
2. Na Vercel, criar `NFE_AVULSA_EMPRESAS` com o CNPJ do emitente da empresa que vai testar. Mais de uma: separar por vírgula.
3. Publicar de novo. O menu Nova passa a mostrar Compra e Remessa só para essa empresa.

Para desligar, apagar a variável e publicar. Sem ela o menu não mostra e as rotas recusam. No dia em que a NF-e de
produto for para a produção, a avulsa continua apagada no código (`nfeAvulsaLiberada`) até ser revista.

## O que a pessoa escolhe, sempre

Natureza da operação, consumidor final e, item a item, CFOP, CSOSN, CST do PIS e CST da COFINS. A tela começa vazia, não
usa as regras fiscais da venda e não sugere valor. O Frivo só confere o formato: o começo do CFOP (1 ou 5 dentro do
estado, 2 ou 6 fora) e se o CST é do sentido da nota (entrada ou saída).

Do cadastro do produto saem NCM, CEST, EAN, unidade e origem da mercadoria. Sem NCM ou sem origem, a nota não sai.

## O que não muda

Contas a pagar, contas a receber e estoque. A nota usa a mesma série e a mesma numeração de homologação da venda.

## Antes de pensar em produção

- [ ] Emitir compra e remessa, dentro e fora do estado, no sandbox do PlugNotas, com os códigos do contador.
- [ ] O contador confirma quais operações a empresa faz por aqui e se falta a nota referenciada (retorno de conserto).
- [ ] Decidir se a compra deve gerar conta a pagar ou entrada no estoque.
