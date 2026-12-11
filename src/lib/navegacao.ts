import { useSearchParams } from "next/navigation";

export function caminhoInterno(caminho: string | null, origem: string) {
  if (!caminho?.startsWith("/") || caminho.startsWith("//")) return null;
  try {
    const destino = new URL(caminho, origem);
    if (destino.origin !== origem || destino.pathname.startsWith("//")) return null;
    return destino.pathname + destino.search + destino.hash;
  } catch {
    return null;
  }
}

export function useFiltrosDaUrl() {
  const params = useSearchParams();

  function setParams(valores: URLSearchParams | Record<string, string>) {
    const busca = new URLSearchParams(valores).toString();
    const url = new URL(window.location.href);
    url.search = busca;
    if (url.href !== window.location.href) window.history.pushState(null, "", url);
  }

  return [params, setParams] as const;
}
