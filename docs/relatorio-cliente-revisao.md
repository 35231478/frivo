# Relatório ao cliente: revisão do primeiro envio real (REL-4453)

O primeiro relatório de atividade enviado a um cliente pelo link público (`/relatorio/atividade/[id]?t=...`) e pelo
"Baixar PDF" foi o REL-4453 (OS-4477): higienização química de 32 equipamentos numa escola, com 1 equipamento parado.
A revisão saiu em três PRs:

- **PR A** (este documento, itens R1 a R11): erros e excesso;
- **PR B** (R13, R15, R16, R18): o que falta, menos o produto aplicado;
- **PR C** (R12): o bloco "Produto aplicado", feito depois do PR do Escritório que cria `produtos.fabricante/registro`.

O aceite do cliente pelo link continua de fora (aguarda a decisão do dono).

A página e o PDF mostram o mesmo conteúdo, montado uma vez em `lib/relatorio-os/conteudo-atividade.ts`. A versão do
gerador do PDF guardado subiu (`rel-cliente-1`), então os PDFs antigos são refeitos na próxima vez que alguém pede.

## Erros

| Item | Antes | Agora | Onde |
|---|---|---|---|
| R1 | "32 equipamentos higienizados · 1 com defeito · 1 parado" (o mesmo parado contado duas vezes) | contagem por situação: "32 equipamentos higienizados · 1 parado"; com atenção, "· N em atenção" | `lib/relatorio-os/situacao.ts › textoContagem` (a mesma linha do Concluir no app) |
| R2 | "Duração 5 h 43 min" entre 08:10 e 15:31 | "Tempo em serviço 5 h 43 min (pausas 1 h 38 min)" | `lib/relatorio-os/horas.ts › textoTempoEmServico` |
| R3 | 15:31 na assinatura e "Conclusão: 15:33" no rodapé | só o horário da assinatura ("Executado por"); o rodapé fica com o código de verificação | `components/relatorio/atividade-documento.tsx` |
| R4 | "QR QR-1525" | "QR-1525" | `lib/relatorio-os/resumo-equipamentos.ts › textoQr` |
| R5 | "Execução técnica" repetia o tipo (título e etiqueta) e o técnico | Serviço (uma vez), Equipe (nomes vindos de Equipes) e Acompanhou no local (`acompanhante_nome/funcao`); questionário e fotos da atividade seguem embaixo | `ExecucaoTecnica` na página; campos da seção no PDF |

## Excesso

- **R6. A tabela do resumo é o índice.** Ela ganhou a coluna "Nº", e cada linha leva ao cartão do equipamento, que tem
  o mesmo número. O cartão (`components/relatorio/cartao-equipamento.tsx`) traz o número, a miniatura, a sala e o
  setor, as exceções do checklist, as fotos e o link "Resumo" de volta (que não sai na impressão). A identificação, a
  situação, o "Precisa" e as observações ficam só na tabela.
- **R7. Checklist igual em todos.** Quando todos os equipamentos (dois ou mais) têm o mesmo item com o mesmo resultado,
  sem observação e sem medição, ele sai uma vez no topo: "Em todos os 32: Produto aplicado na evaporadora e bandeja OK ·
  Dreno livre OK". O cartão fica só com as exceções (`lib/relatorio-os/checklist-comum.ts`).
- **R8. Fotos: todas continuam.** Só o layout mudou (`components/relatorio/fotos-relatorio.tsx`, o mesmo componente em
  todos os relatórios):
  - célula em retrato 3:4 preenchida (`object-cover`), sem faixas cinzas, encostada embaixo, onde fica a marca d'água
    de data, hora e GPS; a foto deitada fica inteira;
  - 3 por linha no celular e 4 a partir do tablet; na impressão, linhas de 4 que não se partem entre páginas;
  - grupos "Antes do serviço (3)" e "Depois do serviço (3)";
  - o toque abre a galeria em tela cheia (`components/ui/lightbox.tsx`, a mesma do escritório), com setas, teclado e
    deslizar o dedo;
  - no PDF, 4 por linha, a foto em pé recortada na célula 3:4 (encostada embaixo) e sem o fundo cinza.

  O limite por equipamento é configurado por tipo de OS (Configurações › Impressão da OS › Relatório da atividade por
  tipo de OS › "Fotos por equipamento") e vem desligado: o padrão é "Todas as fotos". Com um limite, cada equipamento
  leva primeiro uma foto de antes e uma de depois, e o resto entra em rodízio. A coluna é
  `tipos_os.relatorio_fotos_por_equipamento`.
- **R9.** A observação do técnico que só repete a situação ("Em funcionamento" num equipamento Normal) não entra em
  "Encontrado e o que precisa" (`soRepeteSituacao`).
- **R10.** O tipo do equipamento sai sem o complemento entre parênteses: "Split Hi-Wall (parede)" vira "Split Hi-Wall"
  (`semComplementoDoTipo`).
- **R11. Fotos gerais só marcadas.** A regra de fábrica é esta: a foto de um equipamento entra; a foto geral da OS
  (estacionamento, veículo, fachada) só entra se for marcada. Na aba Relatórios & Anexos da OS, cada foto tem a chave
  "No relatório", e o escritório tira ou põe a foto antes de mandar o link. A mudança fica no histórico da OS. A foto
  tirada também não abre pelo endereço da foto no link. As colunas são `no_relatorio` em `fotos_atendimento`,
  `servicos_adicionais_fotos` e `os_anexos` (null quer dizer que vale a regra de fábrica).

## Banco

`prisma/sql/2027-04-21_relatorio_cliente_fotos.sql`: quatro `ADD COLUMN IF NOT EXISTS`, aditivo e idempotente, sem
UPDATE de dado.

## Multiempresa

1. **O que varia entre empresas:** o limite de fotos por equipamento (por tipo de OS) e quais fotos saem no relatório
   (por foto). O resto é regra do documento, igual para todas.
2. **Onde se configura:** Configurações › Impressão da OS (por tipo de OS) e a aba Relatórios & Anexos da OS (por foto).
3. **Padrão de fábrica para empresa nova:** todas as fotos dos equipamentos; fotos gerais só marcadas.
4. **Termofrio:** nada fixo. Ela fica com o padrão; as fotos gerais que já existem deixam de sair até alguém marcar.
5. **Desligar e não ver:** o limite vem desligado; a chave "No relatório" só aparece na galeria da OS e não muda nada
   se ninguém mexer.
