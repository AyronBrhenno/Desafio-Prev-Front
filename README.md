# MTPrev Digital — Frontend

Portal em Next.js com App Router e Material UI. O tema acompanha a paleta do MTPrev e as classes do Tailwind cuidam dos layouts e dos estilos específicos das telas.

## Desenvolvimento local

Com Node.js 24:

```bash
npm ci
npm run dev
```

Abra `http://localhost:5173`. O Next.js encaminha `/api` para `http://127.0.0.1:8000`. Para usar outra API, copie `.env.example` para `.env` e configure `API_UPSTREAM` com a origem da API, por exemplo `https://api.exemplo.edu.br`.

## Docker

```bash
docker compose up --build -d
```

Abra `http://localhost:8080`. O Next.js encaminha `/api` para a API publicada na porta 8000 do host. Para usar outra origem acessível pelo contêiner, defina `API_UPSTREAM` no `.env` e execute `docker compose up -d` para aplicar a alteração.

## Testes

```bash
npm test
npm run typecheck
npm run build
```

`npm run build` produz o build de produção. Execute `npm start` para servi-lo em `http://localhost:3000`. As chamadas de dados e os cookies de sessão passam pela mesma origem do portal, usando `/api/v1`.

## Narração das respostas

O botão **Ouvir**, disponível na apresentação inicial e nas respostas do TchapIA,
solicita `POST /api/v1/chat/narracao` ao `Desafio-Prev-Back` e reproduz o WAV gerado
pela OpenAI. Configure `OPENAI_API_KEY` no `.env` do backend;
nenhuma chave da OpenAI deve ser colocada no frontend. Modelo e voz são definidos por
`NARRACAO_MODELO` e `NARRACAO_VOZ` no backend.

Durante a geração, o botão **Cancelar** interrompe a espera; durante a reprodução,
**Parar** interrompe o áudio. A última narração fica em memória enquanto o chat estiver
montado para permitir ouvi-la novamente sem outra chamada de geração.

Se a API falhar, a conexão cair ou a geração não responder em 30 segundos, o chat
tenta automaticamente a [síntese de voz do navegador](https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesis),
sem chamar um serviço pago adicional. A seleção prioriza uma voz local em português
brasileiro. A disponibilidade das vozes depende do navegador e do sistema operacional;
vozes remotas podem precisar de conexão. **Parar**, trocar de mensagem ou fechar o
chat também interrompe essa leitura alternativa. Se nenhum motor conseguir narrar,
o chat informa o erro e permite tentar novamente.
