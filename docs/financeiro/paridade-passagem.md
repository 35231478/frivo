# Passagem: paridade das demais telas do financeiro (11/12)

O plano, as tabelas "o que cada clique faz" e as decisões estão em `docs/financeiro/paridade-demais-telas.md`. Esta
passagem diz onde o trabalho parou e o que falta. Aqui o contexto da sessão chegou a 85%, como pedido.

## Situação dos PRs
| PR | O quê | Situação |
|---|---|---|
| #728 | Histórico | No master |
| #729 | Contas financeiras (página da conta, Editar, saldo) | No master |
| #730 | Categorias e Centros de custo | No master |
| #738 | Extrato: menu Ações da linha igual ao CA e a regra da linha conciliada | Aberto, base master |
| #739 | Extrato e Competência: o clique na receita abre o painel comum do #731 | Aberto. A base é a branch do #738: depois do #738, mudar a base para master |

As quatro perguntas foram respondidas pelo Edione (11/12), e as quatro sugestões valem. Estão registradas no fim do
documento da paridade.

## O que falta
1. **Despesa no painel comum.** Quando o painel do pagar entrar (o PR C da sessão "Detalhe do lançamento"), faça a
   despesa usar o painel também. No Extrato e na Competência, a função `receitaDaLinha` só aceita a lista
   `"receber"`: passe a aceitar `"pagar"` e use o componente do pagar. Faça o mesmo nos itens Ver detalhes e Editar
   (`abrir` em `components/financeiro/extrato-view.tsx`). Na Competência, o ponto é `abrirLinha` em
   `components/financeiro/competencia-view.tsx`.
2. **Varredura (b): Fluxo de caixa e Extrato de movimentações** (filtros, colunas, relatórios, importar, imprimir e
   lote). Ainda não está feita. O que o CA tem no Fluxo de caixa está em `docs/fluxo-extrato/proposta.md`, Parte 4
   (4.1 Diário, 4.2 Mensal, 4.3 Análise por categorias). O inventário do Frivo, olhando o código:
   - **Diário** (`components/financeiro/fluxo-diario-view.tsx`):
     - Diário | Mensal, ‹ mês ›, Filtrar por conta.
     - Acessar relatório avançado ▾ › Análise por categorias.
     - Exportar ▾ › PDF e Planilha.
     - Gráfico e tabela por dia, cartões no celular, dias sem movimento recolhidos.
     - O clique no dia abre o extrato do dia.
     - Falta clicar em cada um e comparar com o CA.
   - **Mensal** (`components/financeiro/fluxo-mensal-view.tsx`): ano, conta, Mostrar (Previsto e Realizado), Exportar e
     Expandir/Recolher.
   - **Análise por categorias**: `app/(dashboard)/financeiro/fluxo-caixa/categorias`.
   - **Extrato**, diferenças já vistas:
     - **Importar ▾**: não existe no Extrato. A importação fica na conta
       (`/financeiro/contas-financeiras/{id}?aba=pendentes&importar=1`). Sugestão: no Extrato, um Importar ▾ com
       "Importar extrato (.OFX)" que leva a essa janela. Com uma conta filtrada, vai direto; com várias, pede a conta.
     - **Relatórios ▾**: só tem "Fluxo de caixa mensal". Conferir no CA se lá também estão o diário e a análise por
       categorias; esses dois já existem no Frivo, é só ligar.
     - **Lote**: `components/financeiro/extrato-lote.tsx`. Conferir as ações e a ordem com as do CA.
     - **Colunas**: o menu Colunas da TabelaPro. Conferir as colunas que o CA deixa escolher.
3. **Achado:** erro de hidratação do React no cartão do celular (`ResumoLancamento`) ao abrir a Competência e o
   Extrato. Já acontece no master. Não é da paridade: vale um PR à parte.

## Como conferir (servidor local)
- Banco `frivo_qa` (usuário frivo/frivo). Login da demonstração: marina@polarclima.exemplo / demo-prints-polar.
- Servidor: `NODE_OPTIONS=--max-old-space-size=3072 npx next dev -p 3300`. Pare o servidor antes do typecheck e da
  suíte inteira de testes, porque juntos estouram a memória.
- Prints: `NODE_PATH=/opt/node22/lib/node_modules node docs/financeiro/paridade-prints.mjs <antes|depois> <telas>`.
  As telas novas são `extrato-acoes`, `extrato-conciliado`, `extrato-painel` e `competencia-painel` (as duas últimas
  estão no #739). O selo de desenvolvimento do Next fica escondido nos prints.
- Para ter uma linha conciliada na demonstração, só no banco local, criei:
  - uma importação `demo-imp-dez`;
  - os itens `demo-ei-1` e `demo-ei-2`;
  - as conciliações `demo-k-1` (pagamento do "Hotel da viagem de PMOC", com um comprovante PDF fictício) e
    `demo-k-2` (recebimento CR-948, Clínica Vitta).
- Os testes com PostgreSQL rodam um arquivo por vez: `PG_TESTE_URL=postgresql://frivo:frivo@localhost:5432/frivo_qa`.
  Vários em paralelo disputam o `db push`.
