import { summarizeMovements } from "./cash-summary.util";

describe("summarizeMovements", () => {
  it("el efectivo esperado suma apertura + efectivo que entró − efectivo que salió", () => {
    const summary = summarizeMovements(50_000, [
      { type: "INCOME", amount: 20_000, paymentMethod: "CASH" },
      { type: "EXPENSE", amount: 5_000, paymentMethod: "CASH" },
    ]);
    expect(summary.expectedCash).toBe(65_000);
  });

  it("un ingreso digital (Nequi, Bancolombia...) no mueve el efectivo esperado", () => {
    // Este es justo el caso que daba un arqueo de caja mal cuadrado: el
    // esperado sumaba pagos que nunca entraron de verdad al cajón.
    const summary = summarizeMovements(50_000, [
      { type: "INCOME", amount: 200_000, paymentMethod: "NEQUI" },
    ]);
    expect(summary.expectedCash).toBe(50_000);
    expect(summary.otherIncome).toBe(200_000);
    expect(summary.cashIncome).toBe(0);
  });

  it("un movimiento sin método registrado (anterior a este cambio) cuenta como efectivo", () => {
    const summary = summarizeMovements(0, [{ type: "INCOME", amount: 10_000, paymentMethod: null }]);
    expect(summary.cashIncome).toBe(10_000);
    expect(summary.expectedCash).toBe(10_000);
  });

  it("agrupa byMethod en el orden CASH, NEQUI, BANCOLOMBIA, TRANSFER, CARD, OTHER", () => {
    const summary = summarizeMovements(0, [
      { type: "INCOME", amount: 1, paymentMethod: "TRANSFER" },
      { type: "INCOME", amount: 1, paymentMethod: "CASH" },
      { type: "INCOME", amount: 1, paymentMethod: "NEQUI" },
    ]);
    expect(summary.byMethod.map((m) => m.method)).toEqual(["CASH", "NEQUI", "TRANSFER"]);
  });

  it("un gasto digital tampoco resta del efectivo esperado", () => {
    const summary = summarizeMovements(50_000, [
      { type: "EXPENSE", amount: 30_000, paymentMethod: "CARD" },
    ]);
    expect(summary.expectedCash).toBe(50_000);
    expect(summary.otherExpense).toBe(30_000);
  });
});
