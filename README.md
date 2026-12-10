# Chatbot WhatsApp — NN Corretora

Bot de qualificação de leads de consórcio para o WhatsApp, feito só com
serviços **oficiais e gratuitos**:

- **WhatsApp Business Cloud API (Meta)** — API oficial, sem QR Code nem apps
  não oficiais. As primeiras **1.000 conversas por mês são gratuitas**.
- **Google Gemini (plano gratuito)** — interpreta as respostas em texto
  livre. Se a IA falhar, o bot continua com menus numerados e
  palavras-chave.

## O que o bot faz

1. Cumprimenta o lead e pergunta o objetivo: aquisição de imóvel,
   levantamento de capital ou investimento.
2. Pergunta a faixa de crédito, a renda mensal e o valor do aporte.
3. Pede o nome.
4. Mostra um resumo e diz que o consultor **Lucas** vai entrar em
   contacto pessoalmente.

## Ficheiros

| Ficheiro | Para quê |
|---|---|
| `index.js` | O bot todo (webhook + conversa + envio) |
| `package.json` | Dependências e comando de arranque |
| `.env.example` | Modelo das variáveis — copiar para `.env` e preencher |
| `SETUP.md` | Guia passo a passo (chaves, Meta, Render, webhook) |

## Correr localmente (teste)

```bash
cd whatsapp-bot
npm install
cp .env.example .env   # preencher as chaves no .env
npm start
```

Depois abre http://localhost:3000 — deve dizer "Bot NN Corretora a funcionar".

Para testar o webhook localmente precisas de expor a porta (ex.: `ngrok http 3000`)
e usar essa URL no painel da Meta. Em produção, usa o Render (ver SETUP.md).

## Comandos úteis

- `npm start` — arranca o bot
- `npm run dev` — arranca com reinício automático ao editar o código

## Avisos

- **Nunca** publiques o ficheiro `.env` nem as chaves (token do WhatsApp,
  chave do Gemini). O `.env` não vai para o Git nem para o Render em
  ficheiro — no Render as chaves põem-se no painel, em "Environment".
- O token temporário da Meta dura **24 horas**. Para o bot ficar sempre
  ligado, cria um token permanente (ver SETUP.md, passo 5).
- As conversas ficam guardadas só em memória: se o servidor reiniciar,
  as conversas a meio recomeçam do início. É suficiente para começar;
  mais tarde dá para guardar num ficheiro ou base de dados.
- Este bot usa **apenas a API oficial** do WhatsApp. Não uses UAZAPI,
  Evolution API ou qualquer ligação por QR Code — o número pode ser
  banido permanentemente.
