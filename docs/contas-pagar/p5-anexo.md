# P5. Anexo

Sexto PR da fase 2 (`proposta.md`, P5). Liga a despesa na peça que o PR 5 do contas a receber entregou (#704): a aba
"Anexo" do formulário comum e o bloco `components/financeiro/lancamento/bloco-anexos.tsx`. Mesmo desenho, mesmas regras.

Depende do #704 (o merge dele está dentro desta branch) e do P4 (#705).

## O que muda na tela

| Onde | Agora |
|---|---|
| Nova despesa | Observações e Anexo em duas abas, como na receita. Os arquivos vão depois que a conta nasce; na repetição, para a 1ª ocorrência; no parcelado, para o lançamento |
| Editar | "Anexos" abaixo da Observação: escolher ou arrastar, baixar e remover. Cada arquivo grava na hora |
| Detalhe | "Anexos" abaixo do rateio, com baixar. Na parcela, aparecem também os do lançamento |

## Regras

- PDF e imagem (JPG, PNG, WEBP, HEIC, GIF), até 5 MB cada, o tipo decidido pelos bytes (HTML disfarçado não entra).
- Um arquivo recusado recusa o envio, com o nome dele no campo; nada é gravado.
- O arquivo vai para o armazenamento fora do banco (chave `conta-pagar-anexo`); sem armazenamento, fica no banco e
  pendente, como na receita.
- Ver e baixar: permissão de ver o financeiro. Enviar e remover: a de lançar no fluxo de caixa. Outra empresa: 404.
- Remover tira a linha; o arquivo no armazenamento fica (Fase 1, como os anexos da OS e da receita).

## Comum aos dois lados

- `bloco-anexos.tsx` e `lib/financeiro/anexos-receber.ts` recebem a rota do lado (`/api/contas-receber` ou
  `/api/contas-pagar`); a receita segue no padrão.
- `CONFIG_LANCAMENTO.despesa.temAnexo` ligado.

## Banco

`prisma/sql/2027-05-23_conta_pagar_anexos.sql`, só aditivo: a tabela nova `conta_pagar_anexos` (o desenho de
`conta_receber_anexos`), índices e FKs. Nenhum INSERT, nenhum UPDATE. Rodar antes do merge, depois do SQL do P4.

## Testes

- `anexos-conta-pagar-pg` (PostgreSQL real): enviar ao armazenamento, sem armazenamento (pendente), tipo e tamanho
  recusados, outra empresa 404, apagar, parcelado com o anexo do lançamento.
- `sql-conta-pagar-anexos`: o SQL rodando três vezes, comparado com o Prisma.
- `anexos-conta-receber-ui`: a aba na despesa e o envio para `/api/contas-pagar/[id]/anexos`.

## Prints

| Arquivo | O quê |
|---|---|
| `prints/p5-depois-nova-{1366,390}.png` | Nova despesa, aba Anexo com um PDF escolhido |
| `prints/p5-depois-editar-{1366,390}.png` | Editar com o anexo gravado |
| `prints/p5-depois-detalhe-{1366,390}.png` | Detalhe com o anexo |
