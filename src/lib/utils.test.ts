import { describe, expect, it } from "vitest";
import { PROTOCOLO_RE, dataHora, formatarTelefone, percentual } from "./utils";

describe("utils", () => {
  it("valida formato de protocolo", () => {
    expect(PROTOCOLO_RE.test("MTP-2026-000001")).toBe(true);
    expect(PROTOCOLO_RE.test("abc")).toBe(false);
  });
  it("formata percentual e nulo", () => {
    expect(percentual(null)).toBe("—");
    expect(percentual(0.5)).toMatch(/50/);
  });
  it("aplica máscara a telefones fixos, celulares e números colados com código do país", () => {
    expect(formatarTelefone("6533334444")).toBe("(65) 3333-4444");
    expect(formatarTelefone("65999990000")).toBe("(65) 99999-0000");
    expect(formatarTelefone("+55 (65) 99999-0000")).toBe("+55 (65) 99999-0000");
  });
});

describe("horário das consultas no fuso de Cuiabá", () => {
  it("converte o instante UTC para o mesmo horário local do relógio em Cuiabá", () => {
    expect(dataHora("2026-12-11T12:12:00+00:00")).toBe("11/12/2026, 08:12");
  });
  it("preserva o instante com offset e respeita a virada do dia", () => {
    expect(dataHora("2026-12-11T08:12:00-04:00")).toBe("11/12/2026, 08:12");
    expect(dataHora("2026-12-11T02:30:00Z")).toBe("10/12/2026, 22:30");
  });
});
