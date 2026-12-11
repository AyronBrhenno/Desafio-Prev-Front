import type { NextRequest } from "next/server";

const headersDeConexao = [
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "proxy-connection",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
];

function headersEncaminhaveis(originais: Headers) {
  const headers = new Headers(originais);
  const adicionais = (originais.get("connection") ?? "").match(/[^,\s]+/g) ?? [];
  for (const nome of [...headersDeConexao, ...adicionais]) headers.delete(nome);
  return headers;
}

async function encaminhar(requisicao: NextRequest) {
  const origem = process.env.API_UPSTREAM || process.env.VITE_PROXY_API || "http://127.0.0.1:8000";
  const destino = new URL(origem);
  destino.pathname = requisicao.nextUrl.pathname;
  destino.search = requisicao.nextUrl.search;

  const headers = headersEncaminhaveis(requisicao.headers);
  headers.delete("host");
  headers.set("accept-encoding", "identity");
  const opcoes: RequestInit & { duplex: "half" } = {
    method: requisicao.method,
    headers,
    body: requisicao.body,
    duplex: "half",
    cache: "no-store",
    redirect: "manual",
    signal: requisicao.signal,
  };

  let resposta: Response;
  try {
    resposta = await fetch(destino, opcoes);
  } catch {
    return Response.json({ erro: { mensagem: "A API está indisponível." } }, { status: 502 });
  }

  const respostaHeaders = headersEncaminhaveis(resposta.headers);
  if (respostaHeaders.has("content-encoding")) {
    // O fetch do Node descompacta a resposta antes de entregar o stream.
    respostaHeaders.delete("content-encoding");
    respostaHeaders.delete("content-length");
  }
  if (respostaHeaders.get("content-type")?.startsWith("text/event-stream")) {
    respostaHeaders.set("cache-control", "no-store, no-transform");
  }
  const local = respostaHeaders.get("location");
  if (local) {
    const redirecionamento = URL.parse(local, destino);
    if (redirecionamento?.origin === destino.origin && redirecionamento.pathname.startsWith("/api/")) {
      respostaHeaders.set("location", redirecionamento.pathname + redirecionamento.search + redirecionamento.hash);
    }
  }
  return new Response(resposta.body, { status: resposta.status, headers: respostaHeaders });
}

export {
  encaminhar as GET,
  encaminhar as HEAD,
  encaminhar as POST,
  encaminhar as PUT,
  encaminhar as PATCH,
  encaminhar as DELETE,
  encaminhar as OPTIONS,
};
