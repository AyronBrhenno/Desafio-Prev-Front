const CHAVE = "tchapia-encaminhamento-pendente";

export function lerEncaminhamentoPendente(): string | null {
  try {
    return sessionStorage.getItem(CHAVE);
  } catch {
    return null;
  }
}

export function salvarEncaminhamentoPendente(token: string | null): boolean {
  try {
    if (token) sessionStorage.setItem(CHAVE, token);
    else sessionStorage.removeItem(CHAVE);
    return true;
  } catch {
    return false;
  }
}
