# Caçada do financeiro, 8ª volta (23/12)

Importações, notas de compra, retenções, relatórios montados e Frivo IA no financeiro. Base: a volta "financeiro 7".
Prints em `docs/varredura/prints/cacada-financeiro8/` (base de QA, dados fictícios, 1440 e 390).
Cada teste abaixo falha com o código de antes e passa com a correção. Sem SQL.

| # | O que acontecia | Correção |
|---|---|---|
| F8-1 | Em Importações, marcar vários documentos e clicar em Criar lançava também os que já tinham conta, sem avisar | Os parecidos ficam em Pendentes, e a tela pergunta "Criar mesmo assim?" |
| F8-2 | Consulta por valor não achava a conta em parte dos valores (R$ 512,07, R$ 8.192,03…) | O valor vai exato para o banco, em todo o sistema |

## F8-1: Criar em lote e a conta em dobro

**Como reproduzir:** tenha uma conta a pagar da Energia Clara de R$ 510,00, com vencimento em 20/01. Em Importações, envie o PDF dessa mesma conta e outro documento, marque os dois na lista e clique em Criar. Nasciam duas contas, e a de energia ficava em dobro. Com o documento aberto, o "Encontramos" já avisava.

**Agora:** o que não tem parecido é criado. Para os outros, a tela pergunta. O aviso vale também entre os escolhidos, como a foto e o PDF da mesma conta. Os lançamentos de um mesmo arquivo não contam entre si, porque uma fatura pode ter duas linhas iguais.

**Teste:** `importacoes-lancamentos-pg` e `importacoes-fila-ui` › F8-1.

## F8-2: valor exato nas consultas

**Como reproduzir:** tenha uma conta a pagar de R$ 512,07. Em Contas a pagar, Mais filtros, use Valor de 512,07 a 512,07. A lista vinha vazia.

**Por quê:** a biblioteca do banco recebia 512,07 e enviava 512,0700000000001. Gravar não sofria, porque a coluna arredonda no centavo. Comparar, sim.

**Quantos valores:** nenhum entre R$ 1.000,00 e R$ 2.000,00, 9% dos valores até R$ 1.000,00 e 11% dos valores de R$ 2.000,00 a R$ 10.000,00.

**Onde aparecia:**
- filtro "Valor da parcela" em Contas a pagar e a receber;
- aviso de despesa repetida ao ler um documento;
- nota recebida: a rotina que lança a NFS-e sozinha não via a conta que já existia e criava outra;
- "Encontramos" e Pesquisar lançamento, em Importações;
- Frivo IA procurando a linha do banco pelo valor.

**Correção:** um ponto só, no cliente do banco (`lib/valores-exatos.ts`, usado por `lib/prisma.ts`). Troca apenas número com centavos em campo de valor. Campo Json, data e coordenada ficam como estão. As consultas continuam agrupadas, e o custo medido foi de 0,2 ms por consulta.

**Teste:** `valores-exatos-pg`.

## Conferido sem defeito

- Notas de compra e Gerar compra: chave única, nota já importada à mão, mês fechado, empresa.
- Retenções na fonte: fatura com várias contas entra uma vez; parcela cancelada leva a parte dela.
- Relatórios montados: somas em centavos, recorte por permissão, arquivo igual à tela.
- Relatórios de Veículos e Despesas somados no banco: mesmos números da leitura anterior do código.
- Alertas da Frivo IA: mesmas consultas das telas e mesmas permissões.
- Frivo IA em banco e extrato: grava pelas rotas da tela, com a regra de Contas a receber e Contas a pagar.
