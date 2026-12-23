# Configurações pelos olhos de quem nunca viu (22/12)

Quarta rodada. A pergunta em cada item: dá para achar pela busca, entender pelo nome, saber o efeito antes de ligar, ver onde
vale e voltar ao padrão? Dados fictícios. Prints em `docs/varredura/prints/configuracoes-olhar-novo` (1440 e 390).

## O que se achou e o que mudou

| Pergunta | Antes | Agora |
| --- | --- | --- |
| Achar pela busca | Só casava o texto exato, na ordem. De 20 buscas comuns, 15 não achavam nada | Palavras soltas, em qualquer ordem, sem acento, com as palavras do dia a dia. Procura também nas opções de dentro, mostra qual casou e leva até ela |
| Entender o nome | "Preferências" juntava cliente, OS e estoque; "E-mail transacional"; "Configurar cobranças" | "Cadastro de clientes", "Regras da OS", "Conferência e estoque do veículo"; "E-mails automáticos"; "Cobrança" |
| Saber o efeito antes | 15 chaves sem explicação (cadastro de clientes, QR Code, marca d'água) | Toda chave tem a ⓘ ou a linha de baixo; um teste cobra |
| Ver onde vale | Não havia | "Vale em", no topo de cada tela, com o link para quem pode abrir |
| Voltar ao padrão | Seis telas tinham, com três nomes; onze não tinham | O mesmo botão nas 17 telas de preferência. Preenche e só vale depois do Salvar |

## Juntas num cartão

A gaveta mostra a troca entre as telas. Os endereços antigos e as permissões continuam: quem só vê uma delas tem o cartão dela.

| Cartão | Telas |
| --- | --- |
| Relatório da OS | Impressão da OS · Envio do relatório |
| Cobrança | Multa e juros · Régua de cobrança |
| E-mails automáticos | Remetente e avisos · Modelos de e-mail |
| Marcadores e classificações (avançado) | Marcadores · Classificações da atividade |

## Avançado

- Operação › Avançado: Marcadores e classificações, Motivos de pausa, Etapas com prazo, Kits de material, Categorias de produto.
- E-mails automáticos: a chave do Resend e o teste ficam recolhidos quando já há chave.
- WhatsApp: os códigos da Meta ficam recolhidos quando existe o botão "Conectar WhatsApp".

A busca encontra o que está no avançado.

## Opção que não faz nada

A caçada anterior (`efeito-configuracoes.md`) já conferiu o efeito de cada opção na tela onde ela vale. Nesta volta, nenhuma
opção visível ficou sem efeito. As telas de preferência também deixaram de reenviar valores que não mostram.

## O padrão de fábrica

`lib/config/padroes.ts` guarda os valores, e o teste `voltar-ao-padrao` os compara com o `@default` do banco. Ficam como
estão, de propósito: remetente e conexão do e-mail; ISS, Não incluso e Normas do orçamento; clientes fora da régua; conversa e
setores do app.

## Cliente sem CPF/CNPJ

- O cadastro rápido e o completo salvam sem documento. Informado, é validado; repetido, o aviso diz de quem é.
- A NFS-e, a NF-e de produto e o boleto exigem o documento e oferecem "Completar cadastro do cliente" ali mesmo.
- Planilhas: a linha sem documento entra pelo nome; nome repetido sem documento pede o `id_sistema`.
- Banco: `prisma/sql/2027-07-01_cliente_sem_documento.sql` tira a obrigação da coluna. Rodar antes de publicar.
