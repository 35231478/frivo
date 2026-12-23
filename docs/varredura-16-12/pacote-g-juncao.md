# Pacote G: um dia de escritório na master (23/12)

Testado: `master` em `c683d8df1` (Pacote G), build de produção, banco local com o SQL do pacote.
Empresa de teste Climafrio, a mesma do Pacote F. Perfis: Ana (Administrador), Fábio (Financeiro), Carla (Conferência bancária),
Marcos (técnico novo, com ficha) e o dono do Frivo. Telas em 1440 e 390. Prints em `prints/pacote-g-*`.

## O dia, em ordem

| Passo | Quem | Resultado |
|---|---|---|
| Orçamento ORC-1 com desconto, link público, aprovação pelo celular | Ana, cliente | ok: gera OS-1 e Fatura 2 de 2.420,00 em 3 parcelas |
| Recebimento da parcela com tarifa, extrato, análise de pagamentos | Fábio | ok: 500,00 menos 1,50 |
| Técnico novo, primeiro acesso, Cheguei, material usado, Concluir | Ana, Marcos no 390 | ok |
| Conferir o que foi lançado em campo | Ana | defeito G2 |
| Consumo do material na OS | Ana | ok: 12 − 2 = 10 un × 530,00 = 5.300,00 |
| Faturar o mês | Ana | ok: a OS já faturada não aparece de novo |
| OFX, conciliação com a parcela líquida (498,50) | Fábio | ok: achou sozinho; saldo 14.236,00 |
| Despesa em 2 parcelas, Contas a pagar, DRE | Fábio | ok: resultado de dezembro −2.714,00 (ver A1) |
| Pacote do contador, dezembro | Ana | ok: extrato, relação de contas e DRE batem com as telas |
| Exportar dados em segundo plano | Ana | ok: 187 linhas, pronto em menos de 1 s |
| Planilhas de centros de custo e de categorias (#1356) | Ana | centros ok; categorias, defeito G4 |
| Rascunho da NFS-e da Fatura 2 | Ana | ver A2 |
| Licitações (resumo, planilha, disputa, execução) | Ana | ok |
| Assinaturas, Empresas e Rotinas | Dono | ok |
| Varredura de 172 rotas | Ana 1440 e 390, Fábio e Carla 1440 | mapa em branco (G1); o resto é o PlugNotas do ambiente e A5 |

## Corrigidos neste PR

**G1. Mapa em branco.** Anterior ao pacote: vem de 20/12, quando a política de conteúdo passou a valer.
O service worker buscava de novo os quadros do OpenStreetMap, e a política dele recusa outros sites.
Afeta quem já tem o service worker instalado, em /mapa, no mapa de clientes e no mapa do endereço.
Agora ele só guarda imagem e arquivo do próprio Frivo; os de fora vão direto pelo navegador.
Medido no build: antes, 0 de 15 quadros no 1440 e 0 de 9 no 390; depois, 15 de 15 e 9 de 9.
Teste em `seg-cache-service-worker.test.ts`.

**G2. Conferir somava pelo preço de lista.** Da junção do painel com a fatura gerada na aprovação (#1391).
A OS-1 mostrava "A cobrar R$ 2.530,00" e "Aprovar e faturar", com 2.420,00 aprovados e já faturados.
Não havia cobrança em dobro: o servidor devolvia a fatura existente.
Agora usa o preço aprovado, desconta o já faturado e mostra "Já faturado". Sem saldo, o botão é "Conferir materiais".
O material de campo a conferir segue pelo preço lançado. Testes em `os-painel-conferir.test.ts`.

**G3. Fatura avulsa sem nota aparecia como "Pedido recebido"** na aba Cobrança da OS e no detalhe da venda.
Agora "A emitir", como na lista de Faturas.

**G4. Categorias financeiras sem os botões de planilha.** O #1356 cita os botões na lista; a tela de Categorias é própria e ficou sem.
A importação só abria pela Implantação. Ganha Baixar planilha e Importar planilha.

## Anotados, sem correção aqui

- **A1.** Vendas avulsas de dezembro fora da DRE de dezembro: contavam no mês do vencimento. Corrigido no #1451.
- **A2. Desconto da NFS-e da fatura feita direto do orçamento.** A fatura guarda só o desconto total (110,00), repartido em proporção.
  A nota sai com 32,61 de desconto no serviço (717,39), e o aprovado foi 75,00 (675,00): 42,39 a mais na base do ISS.
  Pela OS a conta sai certa. Anterior ao pacote. Precisa de decisão.
- **A3.** O código IBGE do cliente ainda é pedido no editor da NFS-e: corrigido no #1451.
- **A4.** O LEIA-ME do pacote do contador diz que a NF-e de produto ainda não é feita pelo Frivo. O #1396 mexe nesse arquivo.
- **A5.** Erro de hidratação do React em 2 aberturas da varredura (`/colaboradores/novo` e App do colaborador).
  A tela abre certa e o erro não se repetiu.
- **A6.** Parcela de fatura já emitida fica "Previsto" até sair a nota, mesmo recebida em parte. O vocabulário reserva "Previsto" ao orçamento sem fatura.
- **A7.** "OS OS-1 gerada" na linha do tempo do orçamento: corrigido no #1482.
- **A8.** O documento do cliente não mostra as 3 parcelas: tratado no #1402.

## Comparação

Financeiro, com o Conta Azul como referência: a conciliação acha a parcela pelo valor líquido da tarifa, sem digitar.
O que falta em relação a ele é o mês da venda no resultado, que o #1451 corrige.

Operacional, com o Field como referência: do orçamento aprovado até a OS concluída, nada é digitado duas vezes.
A diferença era o valor da conferência não bater com a fatura (G2).
