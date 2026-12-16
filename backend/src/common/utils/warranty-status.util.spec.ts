import { WarrantyStatus } from "@prisma/client";
import { effectiveWarrantyStatus } from "./warranty-status.util";

describe("effectiveWarrantyStatus", () => {
  it("una garantía ACTIVE cuya fecha ya pasó se muestra como EXPIRED", () => {
    // Este era exactamente el bug reportado: garantías vencidas seguían
    // mostrándose como vigentes hasta que corriera el proceso diario.
    const warranty = {
      status: WarrantyStatus.ACTIVE,
      warrantyEndDate: new Date("2020-01-01"),
    };
    expect(effectiveWarrantyStatus(warranty, new Date("2026-01-01"))).toBe(WarrantyStatus.EXPIRED);
  });

  it("una garantía ACTIVE que todavía no vence se muestra como ACTIVE", () => {
    const warranty = {
      status: WarrantyStatus.ACTIVE,
      warrantyEndDate: new Date("2030-01-01"),
    };
    expect(effectiveWarrantyStatus(warranty, new Date("2026-01-01"))).toBe(WarrantyStatus.ACTIVE);
  });

  it("una garantía CLAIMED se queda como CLAIMED aunque la fecha ya haya pasado", () => {
    const warranty = {
      status: WarrantyStatus.CLAIMED,
      warrantyEndDate: new Date("2020-01-01"),
    };
    expect(effectiveWarrantyStatus(warranty, new Date("2026-01-01"))).toBe(WarrantyStatus.CLAIMED);
  });

  it("usa la fecha actual real cuando no se le pasa una explícita", () => {
    const warranty = { status: WarrantyStatus.ACTIVE, warrantyEndDate: new Date("2000-01-01") };
    expect(effectiveWarrantyStatus(warranty)).toBe(WarrantyStatus.EXPIRED);
  });
});
